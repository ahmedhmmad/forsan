// شاشة «النماذج» (#/forms?tab=<النوع>): سجل النماذج الصادرة وإصدارها، وأثر قرارات الفصل على سجل الطالب، وبطاقتها في ملف الطالب.
// الأنواع وطباعتها في js/forms-print.js، والجدول والدالة form_apply في supabase/24_forms.sql.
(function () {
  var F = FG, esc = F.esc, U = F.AFF, KINDS = F.FORMS.KINDS, sb = function () { return F.S.sb; };
  var LOGS = {
    no_transfer: 'سجل متابعة إقرارات وتعهدات أولياء الأمور', return_pledge: 'سجل متابعة إقرارات وتعهدات ما بعد الفصل', suspend_week: 'سجل قرارات فصل الطلاب',
    dismissal: 'سجل قرارات الفصل النهائي', responsibility: 'سجل متابعة نماذج تعهد وإقرار تحمل المسؤولية',
  };
  // الصلاحية التي يحتاجها أثر كل نوع (تفرضها القاعدة)، وأين يُعدَّل بعد تنفيذه
  var EFFECT = { suspend_week: ['affairs.leaves', 'الطلاب ← الإجازات'], dismissal: ['students.edit', 'ملف الطالب'], return_pledge: ['students.edit', 'ملف الطالب'] };
  var state = {}, draw = 0;

  function can(what) { return F.has('forms.' + what); }
  function message(e) {
    var m = String((e && e.message) || e) + ' ' + ((e && e.code) || '');
    return /form_records|form_apply|42P01|PGRST20[25]/i.test(m) && /schema cache|does not exist|42P01|PGRST20[25]/i.test(m) ? 'قسم النماذج لم يُجهَّز في قاعدة البيانات بعد: شغّل supabase/24_forms.sql ثم 17_permissions.sql، ثم حدّث الصفحة.' : U.message(e);
  }
  function known(id) { return F.S.data.students.find(function (s) { return s.id === id; }); }
  function pending(r) {
    if (!EFFECT[r.kind] || r.effect_at || r.voided_at) return false;
    return r.kind !== 'return_pledge' || (known(r.student_id) || {}).status === 'موقوف';
  }
  function due(r) { return r.kind !== 'dismissal' || (r.data.from_day || '') <= U.today(); }
  function canApply(r) { return can('issue') && pending(r) && due(r) && F.has(EFFECT[r.kind][0]); }
  function printRec(r) { F.FORMS.print(r.kind, { student_name: U.student(r.student_id).name, issued_on: r.issued_on, data: r.data }); }

  // سؤال التأكيد ثم التنفيذ. يرجع Promise بنص ما جرى ('' إن رُفض).
  // السؤال على السجل وحالة الطالب كما هما الآن في القاعدة، لا كما حُمّلا عند فتح الصفحة.
  function apply(old) {
    var r, s, d;
    return Promise.all([sb().from('form_records').select('*').eq('id', old.id).then(U.ok), U.fresh([old.student_id])]).then(function (got) {
      r = got[0][0];
      if (!r || !pending(r) || !due(r)) return null;
      s = U.student(r.student_id); d = r.data;
      return r.kind === 'suspend_week' ? U.leaves(d.from_day, d.to_day).then(function (l) { return l.filter(function (x) { return x.student_id === r.student_id; }); }) : [];
    }).then(function (same) {
      if (!same) return 'تغيّر السجل أو حالة الطالب، فلم يُنفَّذ شيء.';
      var q = r.kind === 'suspend_week' ? 'تسجيل «فصل مؤقت» للطالب «' + s.name + '» من ' + F.fmtDate(d.from_day) + ' إلى ' + F.fmtDate(d.to_day) + '؟'
        : r.kind === 'dismissal' ? 'إيقاف الطالب «' + s.name + '» اعتبارًا من ' + F.fmtDate(d.from_day) + '؟'
          : 'إعادة تفعيل الطالب «' + s.name + '» (' + F.fmtDate(d.return_date || r.issued_on) + ')؟';
      if (same.length) q += '\n\nتنبيه: في هذه المدة إجازة أو فصل مسجَّل من قبل: ' + same.map(function (x) { return U.LEAVES[x.kind] + ' ' + F.fmtDate(x.from_day) + ' – ' + F.fmtDate(x.to_day); }).join('، ');
      if (!confirm(q)) return '';
      return sb().rpc('form_apply', { p_id: r.id }).then(U.ok).then(function (res) {
        var st = known(r.student_id);
        if (st && res === 'stopped') st.status = 'موقوف';
        if (st && res === 'activated') st.status = 'نشط';
        return { leave: 'وسُجّل الفصل المؤقت.', stopped: 'وأُوقف الطالب.', activated: 'وأُعيد تفعيل الطالب.', done: 'وكان أثره منفَّذًا من قبل.', none: 'وحالة الطالب كما يقتضيها أصلًا.' }[res] || '';
      });
    });
  }

  // ---------- الإصدار والتعديل ----------
  // o: { kind, rec (للتعديل)، forId (من ملف الطالب) }
  function form(o) {
    var kind = o.kind, K = KINDS[kind], rec = o.rec, pick = null, auto = {};
    var load = F.STU.canView() ? F.STU.load().catch(function () {}) : Promise.resolve();
    load.then(function () {
      var today = U.today(), values = { issued_on: today, notes: '' };
      K.fields.forEach(function (f) { values[f.k] = f.type === 'select' ? f.options[0][0] : f.type === 'date' ? today : ''; });
      if (values.to_day) values.to_day = U.addDays(today, 6);
      if (values.dismissal_date) values.dismissal_date = '';
      if (rec) values = Object.assign({ issued_on: rec.issued_on, notes: rec.notes, status: rec.status, status_date: rec.status_date || '' }, rec.data);
      var fields = [{ k: 'issued_on', label: K.dateLabel, type: 'date', required: true }].concat(K.fields);
      if (rec) fields = fields.concat([{ k: 'status', label: K.statusLabel, type: 'select', options: K.statuses.map(function (x) { return [x, x]; }) }], K.statusDateLabel ? [{ k: 'status_date', label: K.statusDateLabel, type: 'date' }] : []);
      fields.push({ k: 'notes', label: 'ملاحظات', type: 'textarea', full: true });
      var back = o.forId ? '#/students?tab=student&id=' + encodeURIComponent(o.forId) : '';
      var note = rec && rec.effect_at && EFFECT[kind] ? ' · نُفّذ أثره: التعديل هنا لا يغيّر سجل الطالب، عدّله من ' + EFFECT[kind][1] : '';

      F.openEditor({
        title: (rec ? 'تعديل: ' : 'إصدار: ') + K.title, sub: rec ? U.student(rec.student_id).name + note : 'اختر الطالب ثم أكمل البيانات',
        groups: [{ fields: fields }], values: values,
        onSave: function (v) {
          var sid = rec ? rec.student_id : pick.ids()[0];
          if (!sid) return { error: 'اختر الطالب' };
          var long = K.fields.find(function (f) { return f.max && v[f.k].length > f.max; });
          if (long) return { error: long.label + ': ' + long.max + ' حرف على الأكثر' };
          var missing = K.fields.find(function (f) { return f.required && !v[f.k]; });
          if (missing) return { error: missing.label + ' مطلوب' };
          if (v.from_day && v.to_day && v.to_day < v.from_day) return { error: 'تاريخ النهاية قبل البداية' };
          var s = U.student(sid), data = Object.assign({}, rec ? rec.data : { section_name: s.section });
          K.fields.forEach(function (f) { data[f.k] = v[f.k] || ''; });
          var row = { issued_on: v.issued_on, data: data, notes: v.notes, status: rec ? v.status : K.statuses[0] };
          if (rec && K.statusDateLabel) row.status_date = v.status_date || null;
          var t = sb().from('form_records');
          return (rec ? t.update(row).eq('id', rec.id) : t.insert(Object.assign({ kind: kind, student_id: sid, section_id: s.sectionId || null }, row))).select('*').then(U.ok).then(function (got) {
            var r = got[0];
            if (!r) return { error: 'هذا السجل محذوف من قبل. حدّث الصفحة.' };
            if (rec) return U.after('حُفظ التعديل.');
            // تعهد لطالب غير موقوف لا أثر له: يُختم الآن كي لا يظهر «لم يُنفَّذ» إن أُوقف لاحقًا
            var then = U.fresh([sid]).then(function () {
              if (kind === 'return_pledge' && U.student(sid).status !== 'موقوف') return sb().rpc('form_apply', { p_id: r.id, p_stamp: true }).then(U.ok).then(function () { return ''; });
              return canApply(r) ? apply(r) : '';
            });
            function saved(extra, bad) {   // النموذج محفوظ حتى لو تعذّر أثره
              U.after('حُفظ النموذج. ' + extra, ['طباعة', function () { printRec(r); }], back);
              if (bad && U.next) U.next[1] = true;
            }
            return then.then(function (x) { saved(x); }, function (e) { saved('لكن تعذّر تنفيذ أثره: ' + message(e), true); });
          }).catch(function (e) { return { error: message(e) }; });
        },
      });
      var dlg = document.body.lastElementChild;
      if (rec) return;
      function field(k) { return dlg.querySelector('#ed-' + k); }
      // لا يُستبدل إلا الفارغ أو ما عُبّئ آليًا، فلا يضيع ما كتبه المستخدم
      function suggest(k, v) { var x = field(k); if (x && (!x.value || x.value === auto[k])) { x.value = v; auto[k] = x.value; } }
      if (field('to_day')) {
        auto.to_day = field('to_day').value;
        field('from_day').addEventListener('input', function () { var a = field('from_day').value; if (U.isDay(a)) suggest('to_day', U.addDays(a, 6)); });
      }
      var holder = document.createElement('div'); holder.className = 'full'; dlg.querySelector('.ed-body').prepend(holder);
      var pool = kind === 'return_pledge' ? function () { return F.S.data.students.filter(function (s) { return s.sectionId; }); } : U.active;
      var chosen = '';
      function picked(ids) {
        if (ids.length > 1) return pick.set([ids[ids.length - 1]]);   // طالب واحد لكل نموذج
        var sid = ids[0] || '';
        if (sid === chosen) return;
        chosen = sid;
        var s = known(sid) || {};
        suggest('guardian', (sid && F.STU.canView() && F.STU.of(sid).guardian_name) || '');
        suggest('phone', s.phone || '');
        if (!field('reasons')) return;
        suggest('reasons', '');
        if (!sid || !F.has('affairs.view')) return;
        sb().from('discipline_records').select('day,violation').eq('student_id', sid).gte('day', U.yearStart()).order('day').then(function (res) {
          if (res.error || chosen !== sid) return;
          var max = K.fields.find(function (f) { return f.k === 'reasons'; }).max;
          suggest('reasons', res.data.map(function (d) { return d.violation; }).join('\n').slice(0, max));
        });
      }
      pick = U.picker(holder, [], function (ids) { if (pick) picked(ids); }, pool);
      if (o.forId && pool().some(function (s) { return s.id === o.forId; })) pick.set([o.forId]); else pick.focus();
    });
  }

  // ---------- السجل ----------
  function tab(box, kind, q) {
    var K = KINDS[kind], me = draw;
    var st = state[kind] = state[kind] || { from: U.yearStart(), to: '', status: '', section: '', name: '' };
    return U.all(function () { return sb().from('form_records').select('*').eq('kind', kind).order('issued_on', { ascending: false }).order('created_at', { ascending: false }).order('id'); }).then(function (all) {
      var ids = EFFECT[kind] ? all.map(function (r) { return r.student_id; }) : [];
      return (ids.length ? U.fresh(ids) : Promise.resolve()).then(function () { return all; });   // الحالة كما هي الآن
    }).then(function (all) {
      if (me !== draw) return;
      var issue = can('issue'), rows = [];
      function count(s) { return all.filter(function (r) { return r.status === s; }).length; }
      var stats = kind === 'responsibility' ? [['إجمالي السجلات', all.length], [K.statuses[1], count(K.statuses[1])], [K.statuses[0], count(K.statuses[0])]]
        : kind === 'no_transfer' ? [['إجمالي الإقرارات الموقّعة', count('تم التوقيع')]] : null;
      box.innerHTML = (stats ? U.stats(stats) : '') +
        '<div class="filters"><label class="field"><span>من</span><input type="date" data-f="from" value="' + st.from + '"></label><label class="field"><span>إلى</span><input type="date" data-f="to" value="' + st.to + '"></label>' +
        '<label class="field"><span>الحالة</span><select data-f="status">' + U.opt('', 'الكل', st.status) + K.statuses.map(function (x) { return U.opt(x, x, st.status); }).join('') + '</select></label>' +
        '<label class="field"><span>الشعبة</span><select data-f="section">' + U.opt('', 'كل الشعب', st.section) + F.S.data.sections.map(function (x) { return U.opt(x.id, x.name, st.section); }).join('') + '</select></label>' +
        '<label class="field grow"><span>اسم الطالب</span><input type="search" data-f="name" value="' + esc(st.name) + '" placeholder="بحث بالاسم"></label></div>' +
        '<div class="af-tools"><div class="actions">' + (issue ? '<button type="button" class="btn primary" data-add>+ إصدار نموذج</button>' : '') +
        '<button type="button" class="btn" data-blank>نموذج فارغ</button><button type="button" class="btn" data-print>طباعة السجل</button><button type="button" class="btn" data-xlsx>Excel</button></div><span class="save-state" data-n role="status"></span></div><div data-list></div>';
      var out = box.querySelector('[data-list]');
      function sec(r) { return r.data.section_name || ''; }
      var head = ['اسم الطالب', 'الصف', K.dateLabel].concat(K.cols.map(function (c) { return c.h; }), K.statusLabel, K.statusDateLabel ? [K.statusDateLabel] : [], 'ملاحظات');
      function cells(r) {
        return [U.student(r.student_id).name, sec(r), F.fmtDate(r.issued_on)].concat(K.cols.map(function (c) { return c.v(r) || ''; }), r.status, K.statusDateLabel ? [F.fmtDate(r.status_date)] : [], r.notes || '');
      }
      function effect(r) {
        if (r.voided_at) return ' <span class="tag gray">لم يُنفَّذ: تغيّرت حالة الطالب بعده</span>';
        if (pending(r)) return ' <span class="tag amber">الأثر لم يُنفَّذ</span>' + (due(r) ? '' : ' <small>يُنفَّذ من ' + F.fmtDate(r.data.from_day) + '</small>');
        return r.effect_at && EFFECT[r.kind] ? ' <span class="tag green">نُفّذ</span>' : '';
      }
      function list() {
        var words = F.norm(st.name).split(' ').filter(Boolean);
        rows = all.filter(function (r) {
          var nm = F.norm(U.student(r.student_id).name);
          return (!st.from || r.issued_on >= st.from) && (!st.to || r.issued_on <= st.to) && (!st.status || r.status === st.status) && (!st.section || r.section_id === st.section) && words.every(function (w) { return nm.indexOf(w) > -1; });
        });
        box.querySelector('[data-n]').textContent = 'عدد السجلات: ' + rows.length + (rows.length < all.length ? ' من ' + all.length : '');
        box.querySelector('[data-print]').disabled = box.querySelector('[data-xlsx]').disabled = !rows.length;
        out.innerHTML = rows.length ? U.table(head.concat('سجّله', ''), rows.map(function (r) {
          var c = cells(r).map(esc), si = 3 + K.cols.length;
          c[0] = U.link(r.student_id); c[si] += effect(r);
          return c.concat('<small>' + esc(r.created_by) + '</small>', '<div class="af-acts"><button type="button" class="btn sm" data-print-one="' + r.id + '">طباعة</button>' +
            (canApply(r) ? '<button type="button" class="btn sm primary" data-apply="' + r.id + '">تنفيذ</button>' : '') +
            (issue ? '<button type="button" class="btn sm" data-edit="' + r.id + '">تعديل</button><button type="button" class="btn sm danger" data-del="' + r.id + '">حذف</button>' : '') + '</div>');
        })) : '<div class="card empty">' + (all.length ? 'لا سجلات بهذه الفلاتر.' : 'لم يصدر نموذج من هذا النوع بعد.') + '</div>';
      }
      function find(id) { return all.find(function (r) { return r.id === id; }); }
      box.querySelectorAll('[data-f]').forEach(function (c) { c.oninput = function () { st[c.dataset.f] = c.value; list(); }; });
      box.querySelector('[data-blank]').onclick = function () { F.FORMS.print(kind, null); };
      box.querySelector('[data-print]').onclick = function () { U.printTable(LOGS[kind], ['م'].concat(head), rows.map(function (r, i) { return [i + 1].concat(cells(r)); }), { land: true }); };
      box.querySelector('[data-xlsx]').onclick = function (e) { var b = e.target; b.disabled = true; F.exportXlsx(LOGS[kind].replace(/ /g, '-'), LOGS[kind], [head].concat(rows.map(cells))).then(function () { b.disabled = false; }); };
      if (issue) box.querySelector('[data-add]').onclick = function () { form({ kind: kind }); };
      out.onclick = function (e) {
        var b = e.target.closest('button'); if (!b) return; var d = b.dataset;
        if (d.printOne) printRec(find(d.printOne));
        if (d.edit) form({ kind: kind, rec: find(d.edit) });
        if (d.apply) {
          b.disabled = true;
          apply(find(d.apply)).then(function (x) { if (x) U.after('نُفّذ الأثر. ' + x); else b.disabled = false; }, function (er) { b.disabled = false; alert('تعذّر التنفيذ: ' + message(er)); });
        }
        if (d.del) {
          var r = find(d.del), after = r.effect_at && EFFECT[kind] ? '\n\nأثره على سجل الطالب لا يُلغى بالحذف: عدّله من ' + EFFECT[kind][1] + '.' : '';
          if (!confirm('سيُحذف نموذج «' + K.title + '» للطالب ' + U.student(r.student_id).name + ' نهائيًا. هل تريد المتابعة؟' + after)) return;
          b.disabled = true;
          sb().from('form_records').delete().eq('id', r.id).select('id').then(U.ok).then(function (g) { U.after(g.length ? 'حُذف النموذج.' : 'هذا السجل محذوف من قبل.'); }).catch(function (er) { b.disabled = false; alert('لم يُحذف: ' + message(er)); });
        }
      };
      list();
      if (issue && q.student) { history.replaceState(null, '', '#/forms?tab=' + kind); form({ kind: kind, forId: q.student }); }
    });
  }

  F.register('forms', function (app, q) {
    var kinds = Object.keys(KINDS), kind = KINDS[q.tab] ? q.tab : kinds[0];
    draw++;
    app.innerHTML = '<div class="page-head no-print"><div><h2>النماذج</h2><p>إقرارات وتعهدات وقرارات أولياء الأمور والطلاب، وسجل متابعة كل منها</p></div></div>' +
      '<div class="tabs af-tabs no-print" role="tablist">' + kinds.map(function (k) { return '<a class="tab" role="tab" href="#/forms?tab=' + k + '" aria-selected="' + (k === kind) + '">' + KINDS[k].tab + '</a>'; }).join('') + '</div>' +
      '<div class="af-say" id="af-say" role="status" hidden></div><div id="forms-box" class="af"><div class="loading">جارٍ التحميل…</div></div>';
    var box = app.querySelector('#forms-box'), me = draw;
    if (F.S.local) { box.innerHTML = '<div class="card empty">قسم النماذج يحتاج قاعدة البيانات (Supabase).</div>'; return; }
    if (U.next) { U.say.apply(null, U.next); U.next = null; }
    tab(box, kind, q).catch(function (e) { if (me === draw) box.innerHTML = '<div class="card empty">' + esc(message(e)) + '</div>'; });
  });

  // ---------- في ملف الطالب ----------
  F.FORMS.studentCard = function (box, s) {
    box.innerHTML = '<div class="card"><div class="loading">جارٍ تحميل النماذج…</div></div>';
    U.all(function () { return sb().from('form_records').select('*').eq('student_id', s.id).order('issued_on', { ascending: false }).order('id'); }).then(function (all) {
      // الموقوف لا يصدر له إلا تعهد العودة
      var kinds = Object.keys(KINDS).filter(function (k) { return s.status === 'نشط' || k === 'return_pledge'; });
      box.innerHTML = '<div class="card"><h3>النماذج الصادرة (' + all.length + ')</h3>' +
        (can('issue') && s.sectionId ? '<p><select aria-label="إصدار نموذج"><option value="">+ إصدار نموذج…</option>' + kinds.map(function (k) { return U.opt(k, KINDS[k].title); }).join('') + '</select></p>' : '') +
        (all.length ? U.table(['النموذج', 'التاريخ', 'الحالة', ''], all.map(function (r) { return [esc(KINDS[r.kind].tab), F.fmtDate(r.issued_on), esc(r.status), '<button type="button" class="btn sm" data-print-one="' + r.id + '">طباعة</button>']; })) : '<p class="save-state">لم يصدر له نموذج.</p>') + '</div>';
      var sel = box.querySelector('select');
      if (sel) sel.onchange = function () { if (sel.value) F.go('forms', { tab: sel.value, student: s.id }); };
      box.onclick = function (e) { var b = e.target.closest('[data-print-one]'); if (b) printRec(all.find(function (r) { return r.id === b.dataset.printOne; })); };
    }).catch(function (e) { box.innerHTML = '<div class="card empty">' + esc(message(e)) + '</div>'; });
  };
})();
