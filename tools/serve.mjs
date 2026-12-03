import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/index.html', ['index.html', 'text/html']],
  ['/timetable.html', ['timetable.html', 'text/html']],
  ['/brand.html', ['brand.html', 'text/html']],
  ['/about.html', ['about.html', 'text/html']],
  ['/programs.html', ['programs.html', 'text/html']],
  ['/admissions.html', ['admissions.html', 'text/html']],
  ['/contact.html', ['contact.html', 'text/html']],
  ['/assets/fursan-mark.svg', ['assets/fursan-mark.svg', 'image/svg+xml']],
  ['/assets/fursan-hero.png', ['assets/fursan-hero.png', 'image/png']],
  ['/assets/fursan-original-logo.jpeg', ['assets/fursan-original-logo.jpeg', 'image/jpeg']],
  ['/exam-schedule.html', ['exam-schedule.html', 'text/html']],
  ['/teacher-exams.html', ['teacher-exams.html', 'text/html']],
  ['/grade-sheet.html', ['grade-sheet.html', 'text/html']],
  ['/top-students.html', ['top-students.html', 'text/html']],
  ['/grading-progress.html', ['grading-progress.html', 'text/html']],
  ['/js/exam-preview-data.mjs', ['js/exam-preview-data.mjs', 'text/javascript']],
  ['/js/grade-reports-preview.mjs', ['js/grade-reports-preview.mjs', 'text/javascript']],
  ['/js/exam-preview.mjs', ['js/exam-preview.mjs', 'text/javascript']],
  ['/admin.html', ['admin.html', 'text/html']],
  ['/admin-live.html', ['admin-live.html', 'text/html']],
  ['/js/admin-connection.mjs', ['js/admin-connection.mjs', 'text/javascript']],
  ['/students-preview.html', ['students-preview.html', 'text/html']],
  ['/teachers-preview.html', ['teachers-preview.html', 'text/html']],
  ['/staff-attendance-preview.html', ['staff-attendance-preview.html', 'text/html']],
  ['/js/directory-preview.mjs', ['js/directory-preview.mjs', 'text/javascript']],
  ['/admin-navigation.html', ['admin-navigation.html', 'text/html']],
  ['/admin-timetable.html', ['admin-timetable.html', 'text/html']],
  ['/admin-bells.html', ['admin-bells.html', 'text/html']],
  ['/admin-admissions.html', ['admin-admissions.html', 'text/html']],
  ['/js/admin-shell.mjs', ['js/admin-shell.mjs', 'text/javascript']],
  ['/supervision.html', ['supervision.html', 'text/html']],
  ['/classroom-visits.html', ['classroom-visits.html', 'text/html']],
  ['/committees.html', ['committees.html', 'text/html']],
  ['/document-archive.html', ['document-archive.html', 'text/html']],
  ['/monthly-report.html', ['monthly-report.html', 'text/html']],
  ['/discipline-log.html', ['discipline-log.html', 'text/html']],
  ['/lesson-preparation.html', ['lesson-preparation.html', 'text/html']],
  ['/student-permissions.html', ['student-permissions.html', 'text/html']],
  ['/teacher-permissions.html', ['teacher-permissions.html', 'text/html']],
  ['/parent-visits.html', ['parent-visits.html', 'text/html']],
  ['/message-templates.html', ['message-templates.html', 'text/html']],
  ['/parent-notifications.html', ['parent-notifications.html', 'text/html']],
  ['/message-log.html', ['message-log.html', 'text/html']],
  ['/center-settings.html', ['center-settings.html', 'text/html']],
  ['/academic-year.html', ['academic-year.html', 'text/html']],
  ['/official-holidays.html', ['official-holidays.html', 'text/html']],
  ['/school-structure.html', ['school-structure.html', 'text/html']],
  ['/integrations.html', ['integrations.html', 'text/html']],
  ['/backup-preview.html', ['backup-preview.html', 'text/html']],
  ['/restore-preview.html', ['restore-preview.html', 'text/html']],
  ['/permissions-preview.html', ['permissions-preview.html', 'text/html']],
  ['/audit-preview.html', ['audit-preview.html', 'text/html']],
  ['/js/access-preview.mjs', ['js/access-preview.mjs', 'text/javascript']],
  ['/js/system-preview.mjs', ['js/system-preview.mjs', 'text/javascript']],
  ['/js/structure-preview.mjs', ['js/structure-preview.mjs', 'text/javascript']],
  ['/js/settings-preview.mjs', ['js/settings-preview.mjs', 'text/javascript']],
  ['/js/messaging-preview.mjs', ['js/messaging-preview.mjs', 'text/javascript']],
  ['/activities.html', ['activities.html', 'text/html']],
  ['/special-cases.html', ['special-cases.html', 'text/html']],
  ['/talents-initiatives.html', ['talents-initiatives.html', 'text/html']],
  ['/substitution-schedule.html', ['substitution-schedule.html', 'text/html']],
  ['/js/admin-pages-preview.mjs', ['js/admin-pages-preview.mjs', 'text/javascript']],
  ['/parent.html', ['parent.html', 'text/html']],
  ['/absence.html', ['absence.html', 'text/html']],
  ['/js/student-attendance-preview.mjs', ['js/student-attendance-preview.mjs', 'text/javascript']],
  ['/verify.html', ['verify.html', 'text/html']],
  ['/cv.html', ['cv.html', 'text/html']],
  ['/js/center-preview.mjs', ['js/center-preview.mjs', 'text/javascript']],
  ['/config.js', ['config.js', 'text/javascript']],
  ['/js/grades.mjs', ['js/grades.mjs', 'text/javascript']],
  ['/js/attendance.mjs', ['js/attendance.mjs', 'text/javascript']],
  ['/js/admin.mjs', ['js/admin.mjs', 'text/javascript']],
  ['/js/admin-home.mjs', ['js/admin-home.mjs', 'text/javascript']],
  ['/js/admissions.mjs', ['js/admissions.mjs', 'text/javascript']],
  ['/bells.html', ['bells.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']],
  ['/js/periods.mjs', ['js/periods.mjs', 'text/javascript']],
  ['/js/timetable.mjs', ['js/timetable.mjs', 'text/javascript']],
]);

createServer(async (request, response) => {
  const asset = assets.get(request.url.split('?')[0]);
  if (!asset || !['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(404).end();
    return;
  }

  const [file, type] = asset;
  try {
    const root = new URL('../', import.meta.url);
    const defaultFile = new URL(file, root);
    const contents = file === 'config.js'
      ? await readFile(new URL('config.local.js', root)).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
        return readFile(defaultFile);
      })
      : await readFile(defaultFile);
    const contentType = type.startsWith('text/') ? `${type}; charset=utf-8` : type;
    response.writeHead(200, { 'Content-Type': contentType });
    response.end(request.method === 'HEAD' ? undefined : contents);
  } catch {
    response.writeHead(500).end();
  }
}).listen(process.env.FORSAN_PORT ? Number(process.env.FORSAN_PORT) : 8080, '127.0.0.1');




