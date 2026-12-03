import { assignments, sections, subjects, terms, students, storagePrefix, readScope, scopeKey } from './exam-preview-data.mjs';
import { loadExcelLibrary, loadPdfLibrary } from './attendance.mjs';

const form = document.querySelector('#grade-report-filters');
const list = document.querySelector('#grade-report-list');
const status = document.querySelector('#grade-report-status');
const page = document.body.dataset.preview;
const exportButtons = [...document.querySelectorAll('[data-grade-export]')];
const exportStatus = document.querySelector('#grade-export-status');
const printFilters = document.querySelector('#grade-print-filters');
let snapshot;
let exportBusy = false;
const { grade, section, term, subject } = form.elements;
const cents = (value) => Math.round(value * 100);
const percent = new Intl.NumberFormat('ar-EG', { style: 'percent', maximumFractionDigits: 1 });

function choices(select, values) {
  const previous = select.value;
  select.replaceChildren(...values.map(([id, title]) => new Option(title, id)));
  if (values.some(([id]) => id === previous)) select.value = previous;
}

function setSections() {
  choices(section, sections.filter((item) => item.grade === grade.value).map((item) => [item.id, item.name]));
}

function add(parent, tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  parent.append(node);
  return node;
}

function table(headers) {
  snapshot.headers = headers;
  const grid = add(list, 'table', '');
  const head = grid.createTHead().insertRow();
  for (const title of headers) add(head, 'th', title).scope = 'col';
  return grid.createTBody();
}

function reportCell(row, value) {
  const cell = add(row, 'td', String(value));
  if (/^\d+(?:\.\d+)? \/ \d+(?:\.\d+)?$/.test(String(value))) cell.dir = 'ltr';
}

function row(body, cells) {
  snapshot.rows.push(cells);
  const record = body.insertRow();
  for (const text of cells) reportCell(record, text);
}

function showSheet() {
  const { plan, scores } = readScope(scopeKey(section.value, subject.value, term.value));
  const total = plan.reduce((sum, item) => sum + cents(item.max), 0);
  const body = table(['الطالب', ...plan.map((item) => item.name + ' / ' + item.max), 'المجموع المرصود', 'حالة الرصد']);
  let marked = 0;
  for (const student of students) {
    const marks = scores.get(student);
    const values = plan.map((item) => marks?.get(item.id));
    const present = values.filter((value) => value !== undefined);
    marked += present.length;
    const available = plan.reduce((sum, item, index) => sum + (values[index] === undefined ? 0 : cents(item.max)), 0);
    row(body, [student, ...values.map((value) => value ?? '—'),
      present.length ? present.reduce((sum, value) => sum + cents(value), 0) / 100 + ' / ' + available / 100 : '—',
      present.length + ' / ' + plan.length]);
  }
  status.textContent = 'الدرجة العظمى للمادة: ' + total / 100 + ' · خانات الرصد المكتملة: ' + marked + ' من ' + students.length * plan.length;
}

function activeScopes() {
  return subjects.map((name) => ({ name, ...readScope(scopeKey(section.value, name, term.value)) }))
    .filter((scope) => scope.active);
}

function showRanking() {
  const scopes = activeScopes();
  if (!scopes.length) {
    status.textContent = 'لا توجد مواد مفعّلة لهذه الشعبة والفصل.';
    return;
  }
  const maximum = scopes.reduce((sum, scope) => sum + scope.plan.reduce((total, item) => total + cents(item.max), 0), 0);
  const ranked = students.flatMap((name) => {
    const values = scopes.flatMap(({ plan, scores }) => plan.map((item) => scores.get(name)?.get(item.id)));
    return values.length && values.every((value) => value !== undefined)
      ? [{ name, score: values.reduce((sum, value) => sum + cents(value), 0) }] : [];
  }).sort((a, b) => b.score - a.score);
  if (!ranked.length) {
    status.textContent = 'لا يوجد طالب اكتمل رصده في كل المواد المفعّلة لهذا الفصل.';
    return;
  }
  const body = table(['الترتيب', 'الطالب', 'المجموع', 'النسبة']);
  let rank;
  ranked.forEach((entry, index) => {
    if (index === 0 || entry.score !== ranked[index - 1].score) rank = index + 1;
    row(body, [rank, entry.name, entry.score / 100 + ' / ' + maximum / 100, percent.format(entry.score / maximum)]);
  });
  status.textContent = 'المواد المشمولة: ' + scopes.map(({ name }) => name).join('، ') +
    ' · الطلاب المكتمل رصدهم: ' + ranked.length + ' من ' + students.length + '.';
}

function showProgress() {
  const scopes = activeScopes();
  if (!scopes.length) {
    status.textContent = 'لا توجد بنود مفعّلة لهذه الشعبة والفصل.';
    return;
  }
  const body = table(['المعلّم', 'المادة', 'بند الاختبار', 'طلاب مرصودون', 'طلاب متبقّون', 'الحالة']);
  for (const { name, plan, scores } of scopes) {
    const assigned = assignments.some((item) => item.section === section.value && item.term === term.value && item.subject === name);
    for (const item of plan) {
      const recorded = students.filter((student) => scores.get(student)?.has(item.id)).length;
      const remaining = students.length - recorded;
      row(body, [assigned ? 'معلّم تجريبي ١' : 'دون تكليف معلّم', name, item.name, recorded, remaining,
        remaining === 0 ? 'مكتمل' : recorded ? 'قيد الرصد' : 'لم يبدأ']);
    }
  }
  status.textContent = 'عدد بنود الاختبار المعروضة: ' + scopes.reduce((sum, scope) => sum + scope.plan.length, 0);
}

function render() {
  const title = document.querySelector('h1').textContent;
  const filters = [grade, section, term, subject].filter(Boolean)
    .map((field) => field.selectedOptions[0].textContent);
  snapshot = { title, filters, headers: [], rows: [] };
  list.replaceChildren();
  if (page === 'grade-sheet') showSheet();
  else if (page === 'top-students') showRanking();
  else showProgress();
  snapshot.note = status.textContent;
  printFilters.textContent = snapshot.filters.join(' · ');
  exportStatus.textContent = '';
  updateExportButtons();
}

function updateExportButtons() {
  for (const button of exportButtons) button.disabled = exportBusy || !snapshot.rows.length;
}

function filename(report) {
  return [report.title, ...report.filters].map((item) => item.replace(/[<>:"/\\|?*]/g, '-')).join('-');
}

function openPrintPreview(report) {
  const dialog = add(document.body, 'dialog', '');
  dialog.className = 'grade-print-preview';
  dialog.setAttribute('aria-labelledby', 'grade-preview-title');
  const heading = add(dialog, 'h2', 'معاينة الطباعة — ' + report.title);
  heading.id = 'grade-preview-title';
  const sheet = add(dialog, 'article', '');
  add(sheet, 'p', 'مركز فرسان الغد التعليمي · بيانات تجريبية');
  add(sheet, 'h2', report.title);
  add(sheet, 'p', report.filters.join(' · '));
  add(sheet, 'p', report.note);
  const wrapper = add(sheet, 'div', '');
  wrapper.className = 'admin-table';
  const grid = add(wrapper, 'table', '');
  const header = grid.createTHead().insertRow();
  for (const cell of report.headers) add(header, 'th', cell).scope = 'col';
  const body = grid.createTBody();
  for (const values of report.rows) {
    const tr = body.insertRow();
    for (const value of values) reportCell(tr, value);
  }
  const actions = add(dialog, 'div', '');
  actions.className = 'admin-toolbar';
  const close = add(actions, 'button', 'إغلاق المعاينة');
  close.type = 'button';
  close.autofocus = true;
  close.addEventListener('click', () => dialog.close());
  const print = add(actions, 'button', 'طباعة التقرير');
  print.type = 'button';
  print.addEventListener('click', () => {
    const printWindow = window.open('', '_blank', 'popup,width=1100,height=760');
    if (!printWindow) {
      setTimeout(() => window.print(), 0);
      return;
    }
    const paper = printWindow.document;
    paper.title = report.title;
    paper.documentElement.lang = 'ar';
    paper.documentElement.dir = 'rtl';
    const style = paper.createElement('style');
    style.textContent = `
      @page { size: A4 landscape; margin: 12mm; }
      body { font: 15px Tahoma, Arial, sans-serif; color: #142e4a; margin: 1.5rem; }
      table { border-collapse: collapse; width: 100%; }
      th, td { border: 1px solid #bbcdd6; padding: .4rem; text-align: start; overflow-wrap: anywhere; }
      th { background: #deeaee; }
      tr { break-inside: avoid; }
      @media print { body { margin: 0; } }
    `;
    paper.head.append(style);
    paper.body.append(paper.importNode(sheet, true));
    printWindow.opener = null;
    printWindow.setTimeout(() => {
      printWindow.focus();
      printWindow.print();
    }, 0);
  });
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.showModal();
}

async function downloadExcel(report) {
  const xlsx = await loadExcelLibrary();
  const book = xlsx.utils.book_new();
  book.Workbook = { Views: [{ RTL: true }] };
  const sheet = xlsx.utils.aoa_to_sheet([
    [report.title], [report.filters.join(' · ')], [report.note], report.headers, ...report.rows,
  ]);
  sheet['!cols'] = report.headers.map((heading, index) => ({
    wch: Math.min(44, Math.max(15, heading.length + 4, ...report.rows.map((line) => String(line[index]).length + 3))),
  }));
  sheet['!autofilter'] = { ref: xlsx.utils.encode_range({
    s: { r: 3, c: 0 }, e: { r: report.rows.length + 3, c: report.headers.length - 1 },
  }) };
  xlsx.utils.book_append_sheet(book, sheet, report.title);
  xlsx.writeFile(book, filename(report) + '.xlsx', { compression: true });
}

async function downloadPdf(report) {
  const Pdf = await loadPdfLibrary();
  const pdf = new Pdf({ orientation: 'landscape', format: 'a4', unit: 'mm', compress: true });
  pdf.setProperties({ title: report.title });
  const columns = Array.from({ length: Math.ceil((report.headers.length - 1) / 6) }, (_, page) =>
    [0, ...report.headers.slice(1 + page * 6, 7 + page * 6).map((_, index) => 1 + page * 6 + index)]);
  const rowsPerPage = 21;
  const totalPages = columns.length * Math.ceil(report.rows.length / rowsPerPage);
  let pageNumber = 0;
  for (const indexes of columns) {
    for (let offset = 0; offset < report.rows.length; offset += rowsPerPage) {
      const canvas = document.createElement('canvas');
      canvas.width = 2240;
      canvas.height = 1584;
      const ctx = canvas.getContext('2d');
      ctx.scale(2, 2);
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, 1120, 792);
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      function text(value, x, y, width, size = 16, bold = false) {
        ctx.font = (bold ? 'bold ' : '') + size + 'px Tahoma, Arial, sans-serif';
        ctx.fillStyle = '#142e4a';
        ctx.fillText(String(value), x, y, width);
      }
      text('مركز فرسان الغد التعليمي · بيانات تجريبية', 1080, 37, 1040);
      text(report.title, 1080, 70, 1040, 25, true);
      text(report.filters.join(' · '), 1080, 100, 1040);
      text(report.note, 1080, 127, 1040, 14);
      text((pageNumber + 1) + ' / ' + totalPages, 1080, 758, 1040, 14);
      const lines = [report.headers, ...report.rows.slice(offset, offset + rowsPerPage)];
      const width = 1040 / indexes.length;
      lines.forEach((line, index) => {
        const top = 152 + index * 26;
        indexes.forEach((column, position) => {
          const right = 1080 - position * width;
          ctx.fillStyle = index === 0 ? '#deeaee' : index % 2 ? '#fff' : '#f2f6f7';
          ctx.fillRect(right - width, top, width, 26);
          ctx.strokeStyle = '#bbcdd6';
          ctx.strokeRect(right - width, top, width, 26);
          text(line[column], right - 7, top + 13, width - 14, 14, index === 0);
        });
      });
      if (pageNumber++) pdf.addPage();
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 297, 210);
    }
  }
  pdf.save(filename(report) + '.pdf');
}

for (const button of exportButtons) {
  button.addEventListener('click', async () => {
    if (exportBusy || !snapshot.rows.length) return;
    const action = button.dataset.gradeExport;
    if (action === 'print') {
      openPrintPreview(snapshot);
      return;
    }
    const report = snapshot;
    exportBusy = true;
    updateExportButtons();
    exportStatus.textContent = 'جارٍ تجهيز الملف…';
    try {
      if (action === 'excel') await downloadExcel(report);
      else await downloadPdf(report);
      exportStatus.textContent = 'تم تجهيز الملف للتنزيل.';
    } catch {
      exportStatus.textContent = 'تعذّر تجهيز الملف. حاول مرة أخرى.';
    } finally {
      exportBusy = false;
      updateExportButtons();
    }
  });
}

const pairs = (values) => values.map((value) => [value, value]);
choices(grade, pairs([...new Set(sections.map((item) => item.grade))]));
choices(term, pairs(terms));
if (subject) choices(subject, pairs(subjects));
setSections();
form.addEventListener('submit', (event) => event.preventDefault());
form.addEventListener('change', (event) => {
  if (event.target === grade) setSections();
  render();
});
window.addEventListener('storage', (event) => {
  if (event.key?.startsWith(storagePrefix)) render();
});
render();
