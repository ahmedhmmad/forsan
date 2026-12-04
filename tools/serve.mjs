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
  ['/admin.html', ['admin.html', 'text/html']],
  ['/admin-live.html', ['admin-live.html', 'text/html']],
  ['/js/admin-connection.mjs', ['js/admin-connection.mjs', 'text/javascript']],
  ['/config.js', ['config.js', 'text/javascript']],
  ['/js/grades.mjs', ['js/grades.mjs', 'text/javascript']],
  ['/js/attendance.mjs', ['js/attendance.mjs', 'text/javascript']],
  ['/js/admin.mjs', ['js/admin.mjs', 'text/javascript']],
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




