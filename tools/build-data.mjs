// يحوّل ملفات إكسل الخاصة بالمركز (مجلد files/) إلى data/school.json الذي تقرأه الواجهة.
// لا يعدّل الملفات الأصلية. الناتج يحوي أرقام هواتف فلا يُرفع إلى git (data/ في .gitignore).
// الاستخدام:  node tools/build-data.mjs
import XLSX from 'xlsx';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const F = (n) => path.join(root, 'files', n);
const read = (file, sheet, opts = {}) => {
  const wb = XLSX.readFile(F(file));
  return XLSX.utils.sheet_to_json(wb.Sheets[sheet || wb.SheetNames[0]], { defval: '', ...opts });
};
const report = { warnings: [] };
const warn = (m) => report.warnings.push(m);

// ---------- أدوات ----------
const norm = (s) => String(s ?? '')
  .replace(/[ً-ٟـ]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
  .replace(/(^|\s)ابو\s+/g, '$1ابو').replace(/(^|\s)عبد\s+/g, '$1عبد')  .replace(/\s+/g, ' ').trim();
const toks = (s) => norm(s).split(' ').filter(Boolean);
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const digits = (s) => String(s ?? '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '');
function phone(v) {
  let d = digits(v);
  if (!d) return '';
  if (d.startsWith('0020')) d = '0' + d.slice(4);
  else if (d.startsWith('20') && d.length === 12) d = '0' + d.slice(2);
  else if (d.length === 10 && d.startsWith('1')) d = '0' + d;
  return /^01\d{9}$/.test(d) ? d : '';
}
const excelDate = (n) => {
  if (typeof n !== 'number' || !n) return '';
  return new Date(Math.round((n - 25569) * 86400000)).toISOString().slice(0, 10);
};

// ---------- الشعب ----------
const GRADE_WORDS = [
  ['kg2', 0], ['الحادي عشر', 11], ['توجيهي', 12], ['الأول', 1], ['الثاني', 2], ['الثالث', 3], ['الرابع', 4],
  ['الخامس', 5], ['السادس', 6], ['السابع', 7], ['الثامن', 8], ['التاسع', 9], ['العاشر', 10],
];
// المراحل: KG، أساسي (الأول–العاشر)، ثانوي (الحادي عشر والتوجيهي)
const stageOf = (lv) => (lv === 0 ? 'KG' : lv <= 10 ? 'أساسي' : 'ثانوي');
const sectionsRaw = XLSX.utils.sheet_to_json(XLSX.readFile(F('بيانات المدرسة والصفوف.xlsx')).Sheets['بيانات الصفوف'], { header: 1, defval: '' })
  .filter((r) => /^\d+$/.test(String(r[0]).trim()));
const sections = sectionsRaw.map((r, i) => {
  const name = clean(r[1]);
  const lv = (GRADE_WORDS.find(([w]) => name.startsWith(w)) || [])[1];
  if (lv === undefined) warn(`شعبة بلا مستوى معروف: ${name}`);
  const gender = name.includes('ذكور') ? 'ذكر' : name.includes('إناث') ? 'أنثى' : 'مختلط';
  return {
    id: 's' + String(i + 1).padStart(2, '0'), order: i + 1, name, level: lv ?? null, stage: stageOf(lv ?? 0),
    gender, track: name.includes('علمي') ? 'علمي' : name.includes('أدبي') ? 'أدبي' : '',
    homeroom: clean(r[2]), homeroomStaffId: null,
    planned: { total: +r[3] || 0, female: +r[4] || 0, male: +r[5] || 0 },
  };
});
const secByName = new Map(sections.map((s) => [norm(s.name), s]));

// ---------- الطلاب ----------
const genderByName = new Map();
try {
  const upd = JSON.parse(fs.readFileSync(F('student-update-2026-12-04.private.json'), 'utf8'));
  for (const u of upd) if (u.gender) genderByName.set(norm(u.full_name), u.gender);
} catch { warn('تعذّر قراءة ملف تحديث الطلاب؛ الجنس سيُستنتج من اسم الشعبة فقط'); }

const students = [];
let inferred = 0;
for (const r of read('فرسان الغد - الطلاب والعاملون.xlsx', 'الطلاب')) {
  const name = clean(r['اسم الطالب']);
  if (!name) continue;
  let sec = secByName.get(norm(r['الشعبة']));
  let gender = genderByName.get(norm(name)) || (sec && sec.gender !== 'مختلط' ? sec.gender : '');
  let sectionInferred = false;
  if (!sec) {
    // شعبة ناقصة: نستنتجها من الصف (والجنس في الشعب المنفصلة) ونعلّمها للمراجعة
    const g = String(r['الصف']).trim();
    const cands = sections.filter((s) => {
      const lvSheet = g === '0' ? 0 : /^\d+$/.test(g) ? +g : g.startsWith('11') ? 11 : g.startsWith('توجيهي') ? 12 : -1;
      return s.level === lvSheet && (s.gender === 'مختلط' || s.gender === gender);
    });
    if (cands.length === 1) { sec = cands[0]; sectionInferred = true; inferred++; }
  }
  students.push({
    id: String(r['معرّف السجل']), name, gender: gender || '', phone: phone(r['هاتف ولي الأمر']),
    status: clean(r['الحالة']) || 'نشط', sectionId: sec ? sec.id : null, sectionInferred,
  });
}
if (inferred) warn(`${inferred} طالبًا بلا شعبة في الملف؛ استُنتجت شعبتهم من الصف والجنس وعُلّمت للمراجعة`);
const noSec = students.filter((s) => !s.sectionId).length;
if (noSec) warn(`${noSec} طالبًا بلا شعبة ولم يمكن استنتاجها`);

// ---------- العاملون ----------
const hireRows = read('تواريخ بداية العمل لجميع الكادر.xlsx', 'Sheet1', { range: 1 });
const hire = hireRows.map((r) => ({
  name: clean(r['الاسم رباعي']), job: clean(r['الوظيفة']), qualification: clean(r['المؤهل العلمي ']),
  start: excelDate(r['تاريخ بداية العمل']), end: excelDate(r['تاريخ نهاية العمل']), phone: phone(r['جوال ']),
})).filter((h) => h.name);
const matchIn = (list, name) => {
  const t = toks(name); let best = null, bs = 0;
  for (const h of list) {
    const ht = toks(h.name);
    const shared = t.filter((x) => ht.includes(x)).length;
    if (t[0] === ht[0] && shared >= Math.min(3, t.length, ht.length) && shared > bs) { best = h; bs = shared; }
  }
  return best;
};
const subjectOf = (txt) => {
  const s = norm(txt);
  const map = [['تربيه رياضيه', 'التربية الرياضية'], ['انجليز', 'اللغة الإنجليزية'], ['رياضيات', 'الرياضيات'], ['علوم', 'العلوم العامة'], ['احياء', 'العلوم العامة'], ['فيزياء', 'العلوم العامة'],
    ['كيمياء', 'العلوم العامة'], ['عربي', 'اللغة العربية'], ['اجتماعيه', 'الدراسات الاجتماعية'], ['جغرافيا', 'الدراسات الاجتماعية'], ['اسلاميه', 'التربية الإسلامية'],
    ['تكنولوجيا', 'التكنولوجيا']];
  const hit = map.find(([k]) => s.includes(k));
  return hit ? hit[1] : '';
};
// قائمة العاملين المعتمدة: «بيانات كادر المركز.xlsx». نكمّلها بتواريخ العمل والحالة من الملفين الآخرين.
const master = read('فرسان الغد - الطلاب والعاملون.xlsx', 'العاملون').map((r) => ({ name: clean(r['الاسم']), status: clean(r['الحالة']), id: String(r['معرّف السجل']) }));
const staff = [];
for (const r of read('بيانات كادر المركز.xlsx')) {
  const name = clean(r['الاسم رباعي']); if (!name) continue;
  const h = matchIn(hire, name), m = matchIn(master, name);
  if (!h) warn('عامل بلا مطابقة في ملف تواريخ العمل: ' + name);
  const title = clean(r['المسمى في مدرسة فرسان الغد']);
  const spec = clean(r['التخصص في الشهادة']);
  const jobTxt = h?.job || title;
  const isManager = /مدير المركز|مدير المدرسة/.test(jobTxt + title);
  const category = isManager || /نائب/.test(jobTxt) ? 'الإدارة' : /مرشد/.test(jobTxt) ? 'الإرشاد' : 'معلمون';
  staff.push({
    id: m?.id || 'st' + (staff.length + 1), name, category, isTeacher: !isManager,
    job: h?.job || (title && title !== 'نعم' ? title : 'معلم/ة'), specialty: spec, subject: subjectOf(title + ' ' + spec + ' ' + (h?.job || '')),
    qualification: h?.qualification || clean(r['المؤهل العلمي ']), phone: phone(r['جوال اتصال']) || h?.phone || '',
    status: m?.status || 'نشط', start: h?.start || '', end: h?.end || '', homeroomSectionId: null,
  });
}
// مربية الصف ← عامل (كل كلمات اسم المربية موجودة في اسم العامل)
for (const s of sections) {
  const t = toks(s.homeroom);
  const hit = staff.filter((p) => t.length && t.every((x) => toks(p.name).includes(x)));
  if (hit.length === 1) { s.homeroomStaffId = hit[0].id; hit[0].homeroomSectionId = s.id; }
  else warn(`مربية الشعبة «${s.name}» (${s.homeroom}) ${hit.length ? 'تطابق أكثر من عامل' : 'لا تطابق أي عامل'}`);
}

const out = {
  generatedAt: new Date().toISOString(),
  center: {
    name: 'مركز فرسان الغد التعليمي', nameEn: 'Fursan Al-Ghad Center', place: 'العاشر من رمضان', shift: 'مسائية',
    days: 'من السبت إلى الأربعاء', email: 'frsanschol@gmail.com', phone: '01016336886', manager: 'أ. محمد مروان حمد',
  },
  sections, students, staff, report,
};
fs.mkdirSync(path.join(root, 'data'), { recursive: true });
fs.writeFileSync(path.join(root, 'data', 'school.json'), JSON.stringify(out));
console.log(`شعب: ${sections.length} | طلاب: ${students.length} | عاملون: ${staff.length}`);
report.warnings.forEach((w) => console.log(' ! ' + w));
