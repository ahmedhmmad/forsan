-- 14: النسخ الاحتياطي والاستعادة من شاشة «الإعدادات» (المدير العام فقط). شغّله بعد 13. يمكن إعادة تشغيله بأمان.
-- تشغيل هذا الملف يضيف دوال فقط ولا يغيّر أي بيانات. الجداول الجديدة في public تدخل النسخة تلقائيًا.
-- الاستعادة: تعيد المحذوف والمعدَّل إلى حاله وقت النسخة، وتُبقي ما أُضيف بعدها، ولا تحذف أي سجل.
begin;

-- جداول public مرتبة: الجدول المرجعي قبل ما يعتمد عليه (الشعب ثم الطلاب ثم الدرجات).
create or replace function public.backup_tables() returns text[]
language plpgsql stable set search_path = '' as $$
declare done text[] := '{}'; rest text[]; nxt text[];
begin
  select coalesce(array_agg(c.relname::text order by c.relname), '{}') into rest
  from pg_catalog.pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r';
  while cardinality(rest) > 0 loop
    select array_agg(t order by t) into nxt from unnest(rest) t
    where not exists (
      select 1 from pg_catalog.pg_constraint k join pg_catalog.pg_class p on p.oid = k.confrelid
      where k.contype = 'f' and k.conrelid = format('public.%I', t)::regclass and k.confrelid <> k.conrelid
        and p.relnamespace = 'public'::regnamespace and p.relname::text = any (rest));
    if nxt is null then nxt := rest; end if;   -- مراجع دائرية: تُؤخذ كما هي
    done := done || nxt;
    select coalesce(array_agg(t), '{}') into rest from unnest(rest) t where t <> all (nxt);
  end loop;
  return done;
end $$;
revoke all on function public.backup_tables() from public, anon, authenticated;

-- النسخة كاملة بلقطة واحدة. لا تشمل كلمات المرور (محفوظة في auth خارج public).
create or replace function public.backup_dump() returns jsonb
language plpgsql stable security definer set search_path = '' set statement_timeout = '120s' as $$
declare t text; r jsonb; tables jsonb := '{}';
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  foreach t in array public.backup_tables() loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', t) into r;
    tables := tables || jsonb_build_object(t, r);
  end loop;
  return jsonb_build_object('app', 'fursan-backup', 'version', 1, 'created_at', now(), 'tables', tables);
end $$;
revoke all on function public.backup_dump() from public, anon;
grant execute on function public.backup_dump() to authenticated;

-- p_apply = false: معاينة (تُنفَّذ الاستعادة فعليًا ثم تُلغى، فالأعداد دقيقة). true: تنفيذ.
-- p_max_skipped: عدد ما وافق المدير على تعذّر إرجاعه في المعاينة؛ إن زاد عند التنفيذ أُلغيت الاستعادة كلها.
create or replace function public.backup_restore(p_backup jsonb, p_apply boolean default false, p_max_skipped int default 0) returns jsonb
language plpgsql security definer set search_path = '' set statement_timeout = '120s' as $$
declare
  t text; src jsonb; part jsonb; one jsonb; cols text[]; gone text[]; keys text[]; upd text[]; q text;
  a int; c int; added int; changed int; skipped int; total_skipped int := 0; why text[]; report jsonb := '[]';
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  if p_backup ->> 'app' is distinct from 'fursan-backup' or p_backup ->> 'version' is distinct from '1'
     or jsonb_typeof(p_backup -> 'tables') is distinct from 'object' then
    raise exception 'هذا الملف ليس نسخة احتياطية من هذا الموقع';
  end if;

  begin
    foreach t in array public.backup_tables() loop
      src := p_backup -> 'tables' -> t;
      if src is null then continue; end if;
      if jsonb_typeof(src) <> 'array' then raise exception 'بيانات الجدول % في الملف تالفة', t; end if;
      if jsonb_array_length(src) = 0 then continue; end if;
      added := 0; changed := 0; skipped := 0; why := '{}';

      -- الأعمدة المشتركة بين الملف والقاعدة، وما لم يعد موجودًا
      with f as (select distinct k from jsonb_array_elements(src) e, jsonb_object_keys(e) k),
      d as (select attname::text n, attnum from pg_catalog.pg_attribute
            where attrelid = format('public.%I', t)::regclass and attnum > 0 and not attisdropped and attgenerated = '')
      select coalesce((select array_agg(d.n order by d.attnum) from d join f on f.k = d.n), '{}'),
             (select array_agg(f.k order by f.k) from f where f.k not in (select n from d)) into cols, gone;
      if gone is not null then why := why || ('أعمدة لم تعد موجودة ولن تُستعاد: ' || array_to_string(gone, '، ')); end if;

      select coalesce(array_agg(x.attname::text), '{}') into keys from pg_catalog.pg_index i
      join pg_catalog.pg_attribute x on x.attrelid = i.indrelid and x.attnum = any (i.indkey)
      where i.indrelid = format('public.%I', t)::regclass and i.indisprimary;
      -- التكليف قد يُحذف ويُعاد بمعرّف جديد، فيُطابَق بمحتواه
      if t = 'teacher_classes' then keys := array['user_id', 'section_id', 'subject']; cols := array_remove(cols, 'id'); end if;

      if cardinality(keys) = 0 or not keys <@ cols then
        skipped := jsonb_array_length(src); why := why || 'لا يمكن مطابقة سجلات هذا الجدول'::text;
      else
        select coalesce(array_agg(x), '{}') into upd from unnest(cols) x where x <> all (keys);
        if t = 'profiles' then upd := '{}'; end if;   -- لا تتغير أدوار الحسابات القائمة
        select format('with w as (insert into public.%1$I as cur (%2$s) overriding system value select %2$s from jsonb_populate_recordset(null::public.%1$I, $1) on conflict (%3$s) ',
          t, (select string_agg(quote_ident(x), ', ') from unnest(cols) x), (select string_agg(quote_ident(x), ', ') from unnest(keys) x))
          || case when cardinality(upd) = 0 then 'do nothing' else
            (select format('do update set %s where (%s) is distinct from (%s)', string_agg(format('%1$I = excluded.%1$I', x), ', '),
              string_agg(format('cur.%I', x), ', '), string_agg(format('excluded.%I', x), ', ')) from unnest(upd) x) end
          || ' returning (cur.xmax = 0) as is_new) select count(*) filter (where is_new), count(*) filter (where not is_new) from w' into q;

        -- المشغّلات تكتب فوق updated_by/updated_at؛ تُعطَّل داخل هذه المعاملة فقط (المفاتيح الخارجية تبقى مفعّلة)
        execute format('alter table public.%I disable trigger user', t);
        begin
          execute q into added, changed using src;
        exception when others then
          -- سجل واحد غير صالح لا يمنع البقية: دفعات، والدفعة التي تفشل تُعاد سجلًا سجلًا مع ذكر السبب
          added := 0; changed := 0;
          for part in select jsonb_agg(e) from jsonb_array_elements(src) with ordinality x(e, o) group by (o - 1) / 200 loop
            begin
              execute q into a, c using part;
              added := added + a; changed := changed + c;
            exception when others then
              for one in select e from jsonb_array_elements(part) e loop
                begin
                  execute q into a, c using jsonb_build_array(one);
                  added := added + a; changed := changed + c;
                exception when others then
                  skipped := skipped + 1;
                  if cardinality(why) < 5 then
                    why := array(select distinct x from unnest(why || case sqlstate
                      when '23503' then case when t in ('profiles', 'teacher_classes') then 'حساب المستخدم أو الشعبة لم يعد موجودًا' else 'مرتبط بسجل لم يعد موجودًا' end
                      when '23505' then 'يتعارض مع سجل موجود' else sqlerrm end) x);
                  end if;
                end;
              end loop;
            end;
          end loop;
        end;
        execute format('alter table public.%I enable trigger user', t);
      end if;
      total_skipped := total_skipped + skipped;
      report := report || jsonb_build_object('table', t, 'added', added, 'changed', changed, 'skipped', skipped, 'notes', to_jsonb(why));
    end loop;

    for t, src in select k.key, k.value from jsonb_each(p_backup -> 'tables') k where k.key <> all (public.backup_tables()) loop
      a := case when jsonb_typeof(src) = 'array' then jsonb_array_length(src) else 0 end;
      total_skipped := total_skipped + a;
      report := report || jsonb_build_object('table', t, 'added', 0, 'changed', 0, 'skipped', a, 'notes', jsonb_build_array('الجدول لم يعد موجودًا في القاعدة'));
    end loop;

    if not coalesce(p_apply, false) then raise exception 'معاينة' using errcode = 'RB001'; end if;
  exception when sqlstate 'RB001' then null;   -- يُلغى كل ما كُتب، ويبقى التقرير
  end;
  if coalesce(p_apply, false) and total_skipped > coalesce(p_max_skipped, 0) then
    raise exception 'تغيّرت البيانات بعد المعاينة، فلم يُستعد شيء. أعد اختيار الملف.';
  end if;
  -- المشغّلات معطَّلة أثناء الاستعادة، فيُسجَّل لها سطر واحد في سجل التعديلات (إن شُغِّل 26)
  if coalesce(p_apply, false) and to_regprocedure('audit_private.note(text,jsonb)') is not null then
    perform audit_private.note('restore', report);
  end if;
  return jsonb_build_object('applied', coalesce(p_apply, false), 'skipped', total_skipped, 'tables', report);
end $$;
revoke all on function public.backup_restore(jsonb, boolean, int) from public, anon;
grant execute on function public.backup_restore(jsonb, boolean, int) to authenticated;

commit;
