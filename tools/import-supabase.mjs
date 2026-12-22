// يرفع data/school.json إلى جداول Supabase (sections, staff, students) بمفتاح service_role.
// المفتاح من متغير بيئة فقط — لا يُكتب في الكود ولا يُرفع إلى git:
//   PowerShell:  $env:SUPABASE_URL='https://xxxx.supabase.co'; $env:SUPABASE_SERVICE_KEY='...'; node tools/import-supabase.mjs
// يمكن إعادة تشغيله (upsert). لا يحذف شيئًا.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_KEY;
if (!url || !key) { console.error('عيّن SUPABASE_URL و SUPABASE_SERVICE_KEY أولًا'); process.exit(1); }
const d = JSON.parse(fs.readFileSync(path.join(root, 'data', 'school.json'), 'utf8'));

async function upsert(table, rows) {
  for (let i = 0; i < rows.length; i += 200) {
    const r = await fetch(`${url}/rest/v1/${table}?on_conflict=id`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(rows.slice(i, i + 200)),
    });
    if (!r.ok) throw new Error(`${table}: ${r.status} ${await r.text()}`);
  }
  console.log(`${table}: ${rows.length}`);
}

await upsert('sections', d.sections.map((s) => ({
  id: s.id, sort: s.order, name: s.name, level: s.level, stage: s.stage, gender: s.gender, track: s.track, homeroom: s.homeroom,
  homeroom_staff_id: s.homeroomStaffId, planned_total: s.planned.total, planned_male: s.planned.male, planned_female: s.planned.female,
})));
await upsert('staff', d.staff.map((p) => ({
  id: p.id, name: p.name, category: p.category, is_teacher: p.isTeacher, job: p.job, specialty: p.specialty, subject: p.subject,
  qualification: p.qualification, phone: p.phone, status: p.status, start_date: p.start || null, end_date: p.end || null, homeroom_section_id: p.homeroomSectionId,
})));
// الحالة المعدّلة من الموقع (موقوف/مبدئي) تبقى بعد إعادة الاستيراد
const sr = await fetch(`${url}/rest/v1/students?select=id,status&status=neq.${encodeURIComponent('نشط')}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
if (!sr.ok) throw new Error(`students: ${sr.status} ${await sr.text()}`);
const kept = new Map((await sr.json()).map((s) => [s.id, s.status === 'غير نشط' ? 'موقوف' : s.status]));

await upsert('students', d.students.map((s) => ({
  id: s.id, name: s.name, gender: s.gender, phone: s.phone, status: kept.get(s.id) || (s.status === 'نشط' ? 'نشط' : 'موقوف'), section_id: s.sectionId, section_inferred: !!s.sectionInferred,
})));
