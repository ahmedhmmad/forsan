const { readdirSync, readFileSync, statSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
const { dirname, join, resolve } = require('node:path');

const root = resolve(__dirname, '..');
const read = (file) => readFileSync(join(root, file), 'utf8');
const errors = [];
const server = read('tools/serve.mjs');
const routes = new Map([...server.matchAll(/\['([^']+)',\s*\['([^']+)',\s*'[^']+'\]\]/g)]
  .map(([, route, file]) => [route, file]));

if (!routes.has('/')) errors.push('The local server is missing its home route.');
for (const [route, file] of routes) {
  try {
    if (!statSync(join(root, file)).isFile()) errors.push(`Route ${route} does not point to a file.`);
  } catch {
    errors.push(`Route ${route} points to a missing file: ${file}`);
  }
}

const scripts = ['config.js', ...readdirSync(join(root, 'js')).filter((name) => name.endsWith('.mjs')).map((name) => 'js/' + name)];
for (const file of [...scripts, 'tools/serve.mjs']) {
  const result = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: read(file), encoding: 'utf8' });
  if (result.status !== 0) errors.push(`${file}: ${(result.stderr || result.error?.message || 'syntax check failed').trim()}`);
  if (file !== 'tools/serve.mjs' && !routes.has('/' + file)) errors.push(`No local route for ${file}.`);
  for (const [, dependency] of read(file).matchAll(/\bfrom\s+['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const local = resolve(dirname(join(root, file)), dependency.split(/[?#]/, 1)[0]);
    try { statSync(local); } catch { errors.push(`${file} imports a missing file: ${dependency}`); }
  }
}

for (const [route, file] of routes) {
  if (!file.endsWith('.html') || errors.some((error) => error.includes('missing file: ' + file))) continue;
  for (const [, link] of read(file).matchAll(/\b(?:src|href)=["']([^"']+)["']/gi)) {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(link)) continue;
    const url = new URL(link, 'http://localhost/' + file);
    if (!routes.has(url.pathname)) errors.push(`${route} links to an unserved path: ${url.pathname}`);
  }
}

if (errors.length) {
  for (const error of new Set(errors)) process.stderr.write(error + '\n');
  process.exitCode = 1;
} else {
  process.stdout.write(`Checked ${routes.size} local routes and ${scripts.length} application scripts.\n`);
}

