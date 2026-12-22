// يحوّل files/«كشف بيانات الطلاب_كامل.xlsx» إلى ملف SQL واحد لملفات الطلاب + كشف مراجعة. المخرجات في files/ (خارج git).
//   node tools/import-student-details.mjs    ثم شغّل files/student-details-import.sql في Supabase بعد 13_student_details.sql
// الربط بمعرّف الطالب في data/school.json. لا يستبدل ملفًا موجودًا، ولا يغيّر الاسم أو الشعبة أو الحالة.
// من في الكشف وليس في الموقع يُضاف بحالة «مبدئي». كل ملاحظة تُكتب في review_notes لتراجعها الإدارة من شاشة الطلاب.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import XLSX from 'xlsx';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), at = (...p) => path.join(root, ...p);
const ctx = { FG: {} }; vm.runInNewContext(fs.readFileSync(at('js/student-fields.js'), 'utf8'), ctx);
const FIELDS = ctx.FG.STU.FIELDS, OPT = Object.fromEntries(FIELDS.filter((f) => f.options).map((f) => [f.k, f.options]));
const students = JSON.parse(fs.readFileSync(at('data/school.json'), 'utf8')).students;
const wb = XLSX.read(fs.readFileSync(at('files', 'كشف بيانات الطلاب_كامل.xlsx')));

const digits = (s) => s.replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 1632).replace(/[۰-۹]/g, (c) => c.charCodeAt(0) - 1776);
const clean = (v) => digits(String(v ?? '').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')).replace(/\s+/g, ' ').trim();
const norm = (s) => clean(s).replace(/[ً-ٟـ.]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/عبد ال/g, 'عبدال').replace(/\s+/g, ' ').trim();
const isNo = (v) => /^(0|o|-+|—|_|\.|لا|لا ?يوجد|لالا|-لا|لا الحمد ?لله)$/i.test(v);
const yesNo = (v) => (v === '' ? '' : isNo(v) ? 'لا' : v.replace(/^\.|\.$/g, '').trim());
const text = (v) => (/^(0|o|-+|—|_|\.)$/i.test(v) ? '' : v);
const idNo = (v) => v.replace(/\D/g, '');
function phone(v) {
  let p = v.replace(/[^\d+]/g, '');
  if (!p || /^\+?0+$/.test(p)) return '';
  p = p.replace(/^00/, '+').replace(/^\+?20(?=1\d{9}$)/, '0').replace(/^\+200(?=1\d{9}$)/, '0');
  if (/^1\d{9}$/.test(p)) p = '0' + p;
  if (/^97[02]5\d{8}$/.test(p)) p = '+' + p;
  return /^01\d{9}$/.test(p) || /^\+\d{10,14}$/.test(p) || /^05\d{8}$/.test(p) ? p : null;
}
const REL = [[/^(ال)?(اب|والد)(ه|ها)?$/, 'الأب'], [/^(ال)?(ام|والده)(ه|ها)?$/, 'الأم'], [/^(ال)?اخت/, 'الأخت'], [/^(ال)?اخ$/, 'الأخ'], [/^(ال)?جده$/, 'الجدة'], [/^(ال)?جد$/, 'الجد'], [/^(ال)?خال(ه|ته|تها)$/, 'الخالة']];
function relation(v) { const x = norm(v); if (x === 'جده') return 'الجد'; const r = REL.find((y) => y[0].test(x)); return r ? r[1] : null; }
function hood(v) {
  let x = text(v).replace(/^(ال)?مجاورة السابعة$/, 'مجاورة 7').replace(/المال ?و ?ال[أا]عمال/, 'المال والأعمال');
  if (/^\d+$/.test(x)) return 'مجاورة ' + x;
  let m = x.match(/^(?:مج|مح|(?:ال)?مجاور[ةه])\s*(\d+)$/); if (m) return 'مجاورة ' + m[1];
  m = x.match(/^(?:ال)?حي\s*(\d+)$/); return m ? 'حي ' + m[1] : x;
}
const lev = (a, b) => { let p = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = q; } return p[b.length]; };

// ترتيب الأعمدة: الورقة1 و3 متطابقتان. الورقتان 2 و4 فيهما أعمدة زائدة تزيح ما بعدها.
const LAY = { 'ورقة1': (i) => i, 'ورقة3': (i) => i, 'ورقة2': (i) => (i >= 14 ? i + 1 : i), 'ورقة4': (i) => (i >= 28 ? i + 2 : i + 1) };
// الورقة4: العمود 27 تصنيف (إصابة/مرضى/حالة خاصة) والعمود 28 وصفه، بدل عمودي الإصابة والمرض
const review = [], note = (name, kind, detail) => review.push([name, kind, detail]);
const bySite = new Map(students.map((s) => [norm(s.name), s])), out = new Map(), added = [];
// الشعبة من المرحلة والجنس (نفس توزيع الموقع)
const SEC = { 0: 's01', kg: 's01', 1: 's02', 2: 's03', 3: 's04', 4: 's05', 5: 's06', 6: 's07', 7: ['s08', 's09'], 8: ['s10', 's11'], 9: ['s12', 's13'], 10: ['s14', 's15'],
  '11 علمي': ['s16', 's17'], '11 أدبي': [null, 's18'], 'توجيهي أدبي': ['s19', 's20'], 'توجيهي علمي': ['s21', 's22'] };
const sectionOf = (g, sex) => { const x = SEC[g.toLowerCase()]; return (Array.isArray(x) ? x[sex === 'أنثى' ? 1 : 0] : x) || null; };
const uuid = (t) => crypto.createHash('sha256').update('fursan-student:' + t).digest('hex').replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, '$1-$2-5$3-a$4-$5');

for (const [sheet, col] of Object.entries(LAY)) {
  for (const r of XLSX.utils.sheet_to_json(wb.Sheets[sheet], { header: 1, defval: '', raw: true })) {
    const raw = (i) => r[col(i)], c = (i) => (sheet === 'ورقة4' && (i === 26 || i === 27) ? ((clean(r[27]) === 'إصابة') === (i === 26) ? clean(r[28]) : '') : clean(raw(i))), name = c(2);
    if (idNo(c(3)).length < 8 || norm(name).split(' ').length < 3) continue;
    let s = bySite.get(norm(name));
    if (!s) {
      const near = students.filter((x) => lev(norm(x.name), norm(name)) <= 3 && norm(x.name).split(' ')[0] === norm(name).split(' ')[0]);
      if (near.length === 1) { s = near[0]; if (!out.has(s.id)) note(s.name, 'اختلاف إملائي في الاسم', `في الكشف: ${name}`); }
    }
    if (!s) {   // نفس رقم الهوية باسم مكتوب بصيغة أخرى في ورقة ثانية = نفس الطالب
      const same = [...out.values()].find((d) => d.national_id === idNo(c(3)));
      if (same) { note([...students, ...added].find((x) => x.id === same.student_id).name, 'الاسم مكتوب بصيغتين في الكشف', `${name} (${sheet})`); continue; }
    }
    if (!s) {   // معرّف ثابت من رقم الهوية، فإعادة التوليد لا تكرر الطالب
      s = { id: uuid(idNo(c(3))), name: name.replace(/\.$/, ''), gender: '', phone: '', sectionId: sectionOf(c(7), c(5)), fresh: true };
      added.push(s); bySite.set(norm(name), s);
      const w = norm(name).split(' '), like = students.filter((x) => { const y = norm(x.name).split(' '); return y[0] === w[0] && y.filter((t) => w.includes(t)).length >= 3; });
      note(s.name, 'في الكشف وليس في الموقع: أُضيف مبدئيًا', `${sheet}${like.length ? ' — قد يكون هو نفسه: ' + like.map((x) => x.name).join('، ') : ''}`);
      if (!s.sectionId) note(s.name, 'الشعبة غير محددة', `المرحلة في الكشف: ${c(7)}`);
    }
    if (out.has(s.id)) continue;   // الورقة1 أولًا، والباقي يكمل الناقصين فقط
    const extra = [], keep = (label, v) => { extra.push(`${label}: ${v}`); note(s.name, `قيمة غير قياسية: ${label}`, v); };
    const ph = (i, label) => { const v = c(i); if (!v || isNo(v)) return ''; const p = phone(v); if (p) { if (/[ء-ي]{3}/.test(v)) keep(label, v); return p; } if (p === null || /[ء-ي]/.test(v)) keep(label, v); return ''; };
    const num = (i, label, max) => { const v = c(i); if (v === '' || /^(-+|—|_|o)$/i.test(v)) return null; if (isNo(v)) return 0; const m = v.match(/^\d+(\.\d+)?$/) || v.match(/\d+/); if (!m) { keep(label, v); return null; } if (m[0] !== v.replace(/ ?جنيه$/, '') || Number(m[0]) > max) keep(label, v); return Number(m[0]) > max ? null : Number(m[0]); };
    const date = (i, label, lo, hi) => { const v = raw(i); if (v === '') return null; const y = typeof v === 'number' ? new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10) : ''; if (y < lo || y > hi) { keep(label, y || clean(v)); return null; } return y; };
    const pick = (k, v, label) => { if (!v) return ''; const f = OPT[k].find((x) => norm(x) === norm(v)); if (!f) { keep(label, v); return ''; } return f; };
    const today = new Date().toISOString().slice(0, 10);
    const juz = { 'جزء': 1, 'جزء 1': 1, 'عم': 1, 'جزئين': 2 }[c(11)];
    const rel = relation(c(16)), rentText = c(31), teams = c(38);
    const d = {
      national_id: idNo(c(3)), birth_date: date(4, 'تاريخ الميلاد', '2000-01-01', '2023-12-31'), student_phone: ph(9, 'جوال الطالب'),
      last_grade: pick('last_grade', c(6), 'آخر مرحلة'), prev_school: yesNo(c(8)), quran_parts: juz ?? num(11, 'أجزاء القرآن', 30),
      quran_level: pick('quran_level', c(12), 'مستوى القرآن'), test_level: pick('test_level', c(13), 'اختبار المستوى'),
      teams_status: { '': '', '-': '', 'نعم': 'متابع', 'لا': 'لا يتابع', 'kg': 'روضة' }[teams] ?? pick('teams_status', teams, 'التيمز'), talents: yesNo(c(10)),
      guardian_name: text(c(14)), guardian_id: idNo(c(15)), guardian_relation: rel || (c(16) ? 'قريب آخر' : ''),
      alt_phone: ph(21, 'جوال بديل'), whatsapp: c(22) === 'نفسه' ? '' : ph(22, 'واتساب'),
      father_status: pick('father_status', c(17).replace('متوفي', 'متوفى'), 'وجود الأب'), father_job: text(c(18)), mother_job: text(c(19)),
      left_gaza_date: date(23, 'تاريخ الخروج من غزة', '2000-01-01', today), family_count: num(24, 'أفراد الأسرة', 40),
      siblings_count: num(34, 'الأبناء في المركز', 15), martyr_relation: yesNo(c(25)).replace(/^لا, /, ''), neighborhood: hood(c(35)), address: text(c(36)),
      war_injury: yesNo(c(26)), illness: yesNo(c(27)), disability: yesNo(c(28)), family_illness: yesNo(c(32)),
      financial_status: pick('financial_status', c(29), 'الوضع المادي'), housing_status: /^(بيت )?ملك$/.test(rentText) ? 'ملك' : pick('housing_status', c(30), 'حالة السكن'),
      rent: /^((بيت )?ملك|مكفول)$/.test(rentText) ? null : num(31, 'قيمة الإيجار', 1000000), sponsorship: pick('sponsorship', c(33), 'الكفالة'), filled_by: text(c(37)),
    };
    if (c(16) && !rel) extra.push(`صلة القرابة: ${c(16)}`);
    if (d.guardian_id && d.guardian_id.length !== 9) note(s.name, 'رقم هوية ولي الأمر ليس 9 أرقام', d.guardian_id);
    if (c(5) && s.gender && c(5) !== s.gender) note(s.name, 'اختلاف الجنس', `الموقع: ${s.gender} — الكشف: ${c(5)}`);
    const gp = ph(20, 'جوال ولي الأمر');
    if (gp && s.phone && gp !== s.phone) { note(s.name, 'اختلاف جوال ولي الأمر (بقي رقم الموقع)', `الموقع: ${s.phone} — الكشف: ${gp}`); if (!d.alt_phone) d.alt_phone = gp; else if (d.alt_phone !== gp) extra.push(`جوال آخر لولي الأمر: ${gp}`); }
    d.notes = extra.join(' | ');
    out.set(s.id, { student_id: s.id, new_name: s.fresh ? s.name : null, new_section: s.fresh ? s.sectionId : null, fill_phone: gp, fill_gender: c(5), ...d });
  }
}
const seen = new Map();
for (const [id, d] of out) { const nm = [...students, ...added].find((s) => s.id === id).name; if (seen.has(d.national_id)) { note(nm, 'رقم هوية مكرر', `${d.national_id} مع ${seen.get(d.national_id)}`); note(seen.get(d.national_id), 'رقم هوية مكرر', `${d.national_id} مع ${nm}`); } else seen.set(d.national_id, nm); }
// من لا بيانات له في الكشف: ملف فارغ عليه ملاحظة ليكمله المركز
const matched = out.size - added.length;
for (const s of students) if (!out.has(s.id)) {
  note(s.name, 'في الموقع وليس في الكشف', 'أكمل بيانات الملف');
  out.set(s.id, { student_id: s.id, new_name: null, new_section: null, fill_phone: '', fill_gender: '', ...Object.fromEntries(FIELDS.map((f) => [f.k, f.type === 'date' || f.type === 'number' ? null : ''])) });
}
for (const s of [...students, ...added]) out.get(s.id).review_notes = review.filter((r) => r[0] === s.name).map((r) => r[1] + (r[2] ? ': ' + r[2] : '')).join('؛ ');

const rows = [...out.values()], keys = FIELDS.map((f) => f.k), json = '[\n' + rows.map((r) => JSON.stringify(r)).join(',\n') + '\n]';
const missing = keys.filter((k) => !(k in rows[0])); if (missing.length) throw new Error('حقول بلا مصدر: ' + missing);
if (json.includes('$fg$')) throw new Error('علامة الاقتباس موجودة في البيانات');
const typ = (f) => (f.type === 'date' ? 'date' : f.int ? 'int' : f.type === 'number' ? 'numeric' : 'text');
fs.writeFileSync(at('files', 'student-details-import.sql'), `-- ملفات ${rows.length} طالبًا. بيانات شخصية: لا ترفع هذا الملف إلى git. شغّله بعد 13_student_details.sql.
-- عملية واحدة: أي خلل يلغيها كلها. إعادة التشغيل آمنة ولا تستبدل ملفًا موجودًا ولا مراجعة تمت.
-- ${added.length} طلاب من الكشف غير موجودين في الموقع يُضافون بحالة «مبدئي».
-- كله أمر DO واحد: محرر Supabase قد ينفّذ كل أمر في عملية مستقلة، والأمر الواحد لا يتجزأ.
do $do$
declare found_n int;
begin
drop table if exists pg_temp.imp;
create temp table imp on commit drop as select * from jsonb_to_recordset($fg$${json}$fg$::jsonb)
  as x(student_id text, new_name text, new_section text, fill_phone text, fill_gender text, ${FIELDS.map((f) => `${f.k} ${typ(f)}`).join(', ')});

  if (select count(*) from imp) <> ${rows.length} then raise exception 'عدد السجلات غير مطابق: لم يُستورد شيء'; end if;
  select count(*) into found_n from imp join public.students s on s.id = imp.student_id;
  if found_n < ${Math.floor(students.length * 0.95)} then raise exception 'وُجد % طالبًا فقط من ${students.length} في الموقع: لم يُستورد شيء', found_n; end if;

insert into public.students (id, name, gender, phone, status, section_id, section_inferred)
select student_id, new_name, fill_gender, fill_phone, 'مبدئي', new_section, new_section is not null from imp
where new_name is not null and not exists (select 1 from public.students s where btrim(s.name) = imp.new_name and s.id <> imp.student_id)
on conflict (id) do nothing;

insert into public.student_details (student_id, ${keys.join(', ')})
select imp.student_id, ${keys.map((k) => 'imp.' + k).join(', ')} from imp join public.students s on s.id = imp.student_id
on conflict (student_id) do nothing;
update public.student_details d set review_notes = imp.review_notes from imp where d.student_id = imp.student_id and d.review_notes is null;

-- الهاتف والجنس: يُملأ الفارغ فقط
update public.students s set phone = imp.fill_phone from imp where s.id = imp.student_id and s.phone = '' and imp.fill_phone <> '';
update public.students s set gender = imp.fill_gender from imp where s.id = imp.student_id and s.gender = '' and imp.fill_gender in ('ذكر', 'أنثى');

  if exists (select 1 from imp join public.students s on s.id = imp.student_id left join public.student_details d on d.student_id = s.id where d.student_id is null)
  then raise exception 'بقي طلاب بلا ملف: لم يُستورد شيء'; end if;
end $do$;

select (select count(*) from public.students) as "طلاب الموقع", (select count(*) from public.student_details) as "لهم ملف",
  (select count(*) from public.students s where not exists (select 1 from public.student_details d where d.student_id = s.id)) as "بلا ملف",
  (select count(*) from public.students where status = 'مبدئي') as "مبدئي", (select count(*) from public.student_details where review_notes <> '') as "يحتاج مراجعة";
`);
const book = XLSX.utils.book_new(), ws = XLSX.utils.aoa_to_sheet([['الطالب', 'نوع الملاحظة', 'التفاصيل'], ...review.sort((a, b) => a[1].localeCompare(b[1], 'ar'))]);
ws['!cols'] = [{ wch: 36 }, { wch: 40 }, { wch: 70 }]; book.Workbook = { Views: [{ RTL: true }] };
XLSX.utils.book_append_sheet(book, ws, 'للمراجعة');
fs.writeFileSync(at('files', 'مراجعة بيانات الطلاب.xlsx'), XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }));
const kinds = {}; review.forEach((r) => { kinds[r[1]] = (kinds[r[1]] || 0) + 1; });
console.log(`ملفات من الكشف: ${matched}، مبدئي: ${added.length}، بلا بيانات: ${students.length - matched}، يحتاج مراجعة: ${rows.filter((r) => r.review_notes).length}`);
console.log('شعب المبدئيين:', added.map((s) => s.sectionId).join(' ')); console.table(kinds);
