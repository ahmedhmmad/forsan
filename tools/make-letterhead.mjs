// يولّد assets/letterhead.png (ترويسة التقارير والطباعة وتصدير إكسل/PDF) من tools/letterhead/letterhead.html عبر Edge/Chrome بلا واجهة.
// الاستخدام:  node tools/make-letterhead.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = path.join(root, 'tools', 'letterhead', 'letterhead.html');
const out = path.join(root, 'assets', 'letterhead.png');
const browser = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find((p) => fs.existsSync(p));
if (!browser) { console.error('لم أجد Edge أو Chrome'); process.exit(1); }
execFileSync(browser, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2', '--window-size=1600,300', '--virtual-time-budget=4000', `--screenshot=${out}`, pathToFileURL(html).href], { stdio: 'inherit' });
console.log('تم:', out, fs.statSync(out).size, 'bytes');
