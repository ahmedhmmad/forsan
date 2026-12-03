const statuses = { '': 'لم يُسجّل', present: 'حاضر', absent: 'غائب', excused: 'مأذون' };
const gradeNames = ['التمهيدي', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس',
  'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر'];
const cairoDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Cairo' });
function add(parent, tag, text = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}
function option(select, value, label) {
  add(select, 'option', label).value = value;
}


export function renderAttendance(root, db, canEdit) {
  const tabs = add(root, 'nav');
  tabs.className = 'admin-toolbar';
  tabs.setAttribute('aria-label', 'أقسام الحضور والغياب');
  const pane = add(root, 'div');
  const modes = [
    ['تسجيل الحضور', (target) => renderRegister(target, db, canEdit)],
    ['الغائبون اليوم', (target) => renderReport(target, db, false)],
    ['ملخص الطالب', (target) => renderReport(target, db, true)],
    ['ملخص الشعب', (target) => renderSectionSummary(target, db)],
  ];
  for (const [name, draw] of modes) {
    const button = add(tabs, 'button', name);
    button.type = 'button';
    button.addEventListener('click', () => {
      for (const tab of tabs.children) tab.removeAttribute('aria-current');
      button.setAttribute('aria-current', 'page');
      pane.replaceChildren();
      draw(add(pane, 'section'));
    });
  }
  tabs.firstElementChild.click();
}

function renderRegister(root, db, canEdit) {
  let request = 0;
  let saving = false;

  const today = cairoDate.format(new Date());
  const filters = add(root, 'form');
  filters.className = 'admin-toolbar';
  const grade = add(add(filters, 'label', 'الصف '), 'select');
  const section = add(add(filters, 'label', 'الشعبة '), 'select');
  const date = add(add(filters, 'label', 'التاريخ '), 'input');
  date.type = 'date';
  date.value = date.max = today;
  date.required = true;
  const open = add(filters, 'button', 'عرض الكشف');
  open.type = 'submit';
  open.disabled = true;
  const message = add(root, 'p', 'جارٍ تحميل الشعب…');
  message.setAttribute('role', 'status');
  const content = add(root, 'div');

  db.from('class_sections').select('grade,name').order('sort_order').then((result) => {
    if (!root.isConnected) return;
    if (result.error || !result.data.length) {
      message.textContent = 'تعذر تحميل قائمة الشعب.';
      return;
    }
    for (const code of new Set(result.data.map((entry) => entry.grade))) {
      option(grade, code, gradeNames[code] ?? code.replace(/^11 /, 'الحادي عشر '));
    }
    function updateOptions() {
      section.replaceChildren();
      for (const entry of result.data.filter((item) => item.grade === grade.value)) {
        option(section, entry.name, entry.name);
      }
    }
    grade.addEventListener('change', updateOptions);
    updateOptions();
    open.disabled = false;
    message.textContent = 'اختر الشعبة والتاريخ ثم اعرض الكشف.';
  });

  filters.addEventListener('change', () => {
    ++request;
    content.replaceChildren();
    message.textContent = 'اعرض الكشف لهذه الشعبة والتاريخ.';
  });
  filters.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!saving) load();
  });

  async function load() {
    const current = ++request;
    const selected = { grade: grade.value, section: section.value, date: date.value };
    content.replaceChildren();
    message.textContent = 'جارٍ تحميل كشف الحضور…';
    const [roster, saved] = await Promise.all([
      db.from('students').select('id,full_name').eq('grade', selected.grade)
        .eq('class_name', selected.section).eq('active', true).order('full_name'),
      db.from('student_attendance').select('student_id,status,students(full_name)')
        .eq('grade', selected.grade).eq('section_name', selected.section).eq('attendance_date', selected.date),
    ]);
    if (!root.isConnected || current !== request) return;
    if (roster.error || saved.error) {
      message.textContent = 'تعذر تحميل كشف الحضور.';
      return;
    }
    const students = new Map(roster.data.map((item) => [item.id, { name: item.full_name, status: '' }]));
    for (const item of saved.data) {
      students.set(item.student_id, { name: item.students?.full_name ?? 'طالب', status: item.status });
    }
    if (!students.size) {
      message.textContent = 'لا يوجد طلاب لهذا الكشف.';
      return;
    }

    message.textContent = selected.section + ' · ' + selected.date + ' · ' + students.size + ' طالبًا';
    const actions = add(content, 'div');
    actions.className = 'admin-toolbar';
    const summary = add(content, 'p');
    summary.setAttribute('aria-live', 'polite');
    const wrapper = add(content, 'div');
    wrapper.className = 'admin-table';
    const table = add(wrapper, 'table');
    table.setAttribute('aria-label', 'كشف الحضور');
    const header = add(add(table, 'thead'), 'tr');
    for (const label of ['الطالب', 'الحالة']) add(header, 'th', label).scope = 'col';
    const body = add(table, 'tbody');
    const choices = new Map();
    for (const [id, item] of [...students].sort((a, b) => a[1].name.localeCompare(b[1].name, 'ar'))) {
      const row = add(body, 'tr');
      add(row, 'th', item.name).scope = 'row';
      const cell = add(row, 'td');
      if (!canEdit) {
        cell.textContent = statuses[item.status];
        continue;
      }
      const select = add(cell, 'select');
      select.setAttribute('aria-label', 'حالة حضور ' + item.name);
      for (const [value, label] of Object.entries(statuses)) option(select, value, label);
      if (item.status) select.options[0].disabled = true;
      select.value = item.status;
      choices.set(id, select);
      select.addEventListener('change', summarize);
    }

    function summarize() {
      const totals = { '': 0, present: 0, absent: 0, excused: 0 };
      for (const [id, item] of students) totals[choices.get(id)?.value ?? item.status]++;
      summary.textContent = Object.entries(totals).map(([status, count]) => statuses[status] + ' ' + count).join(' · ');
    }
    summarize();
    if (!canEdit) return;

    const mark = add(actions, 'button', 'تحديد غير المسجّلين كحاضرين');
    mark.type = 'button';
    mark.addEventListener('click', () => {
      for (const input of choices.values()) if (!input.value) input.value = 'present';
      summarize();
    });
    const save = add(actions, 'button', 'حفظ الحضور');
    save.type = 'button';
    save.addEventListener('click', async () => {
      if (saving) return;
      const entries = [];
      for (const [studentId, input] of choices) {
        const previous = students.get(studentId).status;
        if (input.value && input.value !== previous) {
          entries.push({ student_id: studentId, status: input.value, previous_status: previous || null });
        }
      }
      if (!entries.length) {
        message.textContent = 'لا توجد تغييرات للحفظ.';
        return;
      }
      saving = true;
      for (const input of [grade, section, date, open, mark, save, ...choices.values()]) input.disabled = true;
      const result = await db.rpc('save_student_attendance', {
        requested_date: selected.date, requested_grade: selected.grade,
        requested_section: selected.section, entries,
      });
      saving = false;
      if (!root.isConnected) return;
      for (const input of [grade, section, date, open, mark, save, ...choices.values()]) input.disabled = false;
      if (result.error) {
        message.textContent = 'تعذر الحفظ. أعد عرض الكشف للتحقق من أي تغييرات ثم حاول مرة أخرى.';
        return;
      }
      await load();
      if (root.isConnected && current + 1 === request) {
        message.textContent += ' · تم حفظ ' + result.data + ' حالة.';
      }
    });
  }
}


function renderReport(root, db, individual) {
  add(root, 'h3', individual ? 'ملخص حضور الطالب' : 'أسماء الغائبين حسب اليوم');
  const form = add(root, 'form');
  form.className = 'admin-toolbar';
  const today = cairoDate.format(new Date());
  const message = add(root, 'p', 'جارٍ تحميل خيارات التقرير…');
  message.setAttribute('role', 'status');
  const output = add(root, 'div');
  let revision = 0;
  let student, grade, section, from;

  function inputDate(label) {
    const input = add(add(form, 'label', label + ' '), 'input');
    input.type = 'date';
    input.required = true;
    input.max = input.value = today;
    return input;
  }

  if (individual) {
    student = add(add(form, 'label', 'الطالب '), 'select');
    student.required = true;
    option(student, '', 'اختر الطالب');
    from = inputDate('من');
    from.value = today.slice(0, 8) + '01';
  } else {
    grade = add(add(form, 'label', 'الصف '), 'select');
    section = add(add(form, 'label', 'الشعبة '), 'select');
  }
  const through = inputDate(individual ? 'إلى' : 'التاريخ');
  const submit = add(form, 'button', individual ? 'عرض الملخص' : 'عرض الغائبين');
  submit.type = 'submit';
  submit.disabled = true;

  async function loadFilters() {
    if (individual) {
      const pageSize = 500;
      for (let start = 0; ; start += pageSize) {
        const result = await db.from('students').select('id,full_name,grade,class_name')
          .order('full_name').order('id').range(start, start + pageSize - 1);
        if (!root.isConnected) return;
        if (result.error) {
          message.textContent = 'تعذر تحميل قائمة الطلاب.';
          return;
        }
        for (const item of result.data) {
          const suffix = item.class_name || (gradeNames[item.grade] ?? item.grade);
          option(student, item.id, item.full_name + ' — ' + suffix);
        }
        if (result.data.length < pageSize) break;
      }
      if (student.options.length < 2) {
        message.textContent = 'لا يوجد طلاب لعرض ملخص الحضور.';
        return;
      }
    } else {
      const result = await db.from('class_sections').select('grade,name').order('sort_order');
      if (!root.isConnected) return;
      if (result.error || !result.data.length) {
        message.textContent = 'تعذر تحميل قائمة الشعب.';
        return;
      }
      for (const code of new Set(result.data.map((entry) => entry.grade))) {
        option(grade, code, gradeNames[code] ?? code.replace(/^11 /, 'الحادي عشر '));
      }
      function showSections() {
        section.replaceChildren();
        for (const entry of result.data.filter((item) => item.grade === grade.value)) {
          option(section, entry.name, entry.name);
        }
      }
      grade.addEventListener('change', showSections);
      showSections();
    }
    submit.disabled = false;
    message.textContent = '';
  }

  form.addEventListener('change', () => {
    revision++;
    output.replaceChildren();
    message.textContent = 'اعرض التقرير بعد اختيار البيانات.';
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const version = ++revision;
    output.replaceChildren();
    const end = through.value;
    const start = from?.value;
    if (individual && start > end) {
      message.textContent = 'يجب أن يكون تاريخ البداية في تاريخ النهاية أو قبله.';
      return;
    }
    message.textContent = 'جارٍ تحميل التقرير…';
    if (!individual) {
      const result = await db.from('student_attendance').select('status,students(full_name)')
        .eq('grade', grade.value).eq('section_name', section.value).eq('attendance_date', end);
      if (!root.isConnected || version !== revision) return;
      if (result.error) {
        message.textContent = 'تعذر تحميل تقرير الغياب.';
        return;
      }
      const absent = result.data.filter((row) => row.status === 'absent')
        .map((row) => row.students?.full_name ?? 'طالب')
        .sort((a, b) => a.localeCompare(b, 'ar'));
      const title = section.value + ' · ' + end;
      if (!result.data.length) {
        message.textContent = title + ' · لم يُسجّل حضور لهذه الشعبة في هذا التاريخ.';
      } else {
        message.textContent = title + ' · الغائبون المسجّلون: ' + absent.length
          + ' من ' + result.data.length + ' حالة مسجّلة';
        if (absent.length) {
          const list = add(output, 'ol');
          for (const name of absent) add(list, 'li', name);
        }
      }
      return;
    }

    const records = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const result = await db.from('student_attendance').select('attendance_date,section_name,status')
        .eq('student_id', student.value).gte('attendance_date', start).lte('attendance_date', end)
        .order('attendance_date').range(offset, offset + pageSize - 1);
      if (!root.isConnected || version !== revision) return;
      if (result.error) {
        message.textContent = 'تعذر تحميل ملخص الطالب.';
        return;
      }
      records.push(...result.data);
      if (result.data.length < pageSize) break;
    }
    message.textContent = records.length ? 'الأيام المسجّلة: ' + records.length : 'لا يوجد حضور مسجّل في هذه الفترة.';
    const count = { present: 0, absent: 0, excused: 0 };
    for (const record of records) count[record.status]++;
    const measured = count.present + count.absent;
    const percent = attendancePercent(count.present, measured, 0);
    add(output, 'p', 'حاضر ' + count.present + ' · غائب ' + count.absent
      + ' · مأذون ' + count.excused + ' · نسبة الحضور ' + percent);
    const wrapper = add(output, 'div');
    wrapper.className = 'admin-table';
    if (!records.length) return;
    const table = add(wrapper, 'table');
    table.setAttribute('aria-label', 'سجل حضور الطالب خلال الفترة');
    const heading = add(add(table, 'thead'), 'tr');
    for (const label of ['التاريخ', 'الشعبة وقت التسجيل', 'الحالة']) add(heading, 'th', label).scope = 'col';
    const body = add(table, 'tbody');
    for (const record of records) {
      const row = add(body, 'tr');
      add(row, 'td', record.attendance_date).dir = 'ltr';
      add(row, 'td', record.section_name);
      add(row, 'td', statuses[record.status]);
    }
  });
  loadFilters();
}



function attendancePercent(count, total, digits = 1) {
  return total ? (100 * count / total).toFixed(digits) + '%' : '—';
}

const sectionSummaryHeaders = ['الشعبة', 'الأيام المسجّلة', 'حاضر', 'غائب', 'مأذون', 'نسبة الحضور', 'نسبة الغياب'];
let excelLibrary;

export function loadExcelLibrary() {
  if (globalThis.XLSX) return Promise.resolve(globalThis.XLSX);
  if (!excelLibrary) {
    excelLibrary = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
      script.onload = () => globalThis.XLSX ? resolve(globalThis.XLSX) : reject(new Error('Excel writer unavailable'));
      script.onerror = () => reject(new Error('Excel writer could not load'));
      document.head.append(script);
    }).catch((error) => {
      excelLibrary = undefined;
      throw error;
    });
  }
  return excelLibrary;
}

function sectionSummaryRow(section) {
  const measured = section.present + section.absent;
  return [
    section.name, section.dates.size, section.present, section.absent, section.excused,
    measured ? section.present / measured : null, measured ? section.absent / measured : null,
  ];
}

function downloadSectionSummary(xlsx, report) {
  const workbook = xlsx.utils.book_new();
  workbook.Workbook = { Views: [{ RTL: true }] };
  const sheet = xlsx.utils.aoa_to_sheet([
    ['مركز فرسان الغد التعليمي'],
    ['ملخص الحضور والغياب لكل شعبة'],
    ['من', report.start, 'إلى', report.end],
    ['النسب من حالات الحضور والغياب المسجّلة. حالات الإذن معروضة في عمود مستقل.'],
    [],
    sectionSummaryHeaders,
    ...report.rows,
  ]);
  sheet['!cols'] = [31, 20, 12, 12, 12, 17, 17].map((wch) => ({ wch }));
  sheet['!merges'] = [0, 1, 3].map((r) => ({ s: { r, c: 0 }, e: { r, c: 6 } }));
  sheet['!autofilter'] = { ref: 'A6:G' + (6 + report.rows.length) };
  for (let row = 7; row < 7 + report.rows.length; row++) {
    for (const column of ['F', 'G']) {
      const cell = sheet[column + row];
      if (cell?.t === 'n') cell.z = '0.0%';
    }
  }
  xlsx.utils.book_append_sheet(workbook, sheet, 'ملخص الشعب');
  const name = 'ملخص-حضور-الشعب-' + report.start + '-إلى-' + report.end + '.xlsx';
  xlsx.writeFile(workbook, name, { compression: true });
}

let pdfLibrary;

export function loadPdfLibrary() {
  if (!pdfLibrary) {
    pdfLibrary = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js';
      script.onload = () => {
        if (globalThis.jspdf?.jsPDF) resolve(globalThis.jspdf.jsPDF);
        else {
          script.remove();
          reject(new Error('PDF writer unavailable'));
        }
      };
      script.onerror = () => {
        script.remove();
        reject(new Error('PDF writer could not load'));
      };
      document.head.append(script);
    }).catch((error) => {
      pdfLibrary = undefined;
      throw error;
    });
  }
  return pdfLibrary;
}

function drawSectionSummaryPage(report, page, pageCount, rows) {
  const canvas = document.createElement('canvas');
  const width = 1120;
  const height = 792;
  canvas.width = width * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = 'middle';

  function text(value, x, y, size, { bold = false, align = 'right', direction = 'rtl', maxWidth = 1040 } = {}) {
    ctx.font = (bold ? 'bold ' : '') + size + 'px Tahoma, Arial, sans-serif';
    ctx.direction = direction;
    ctx.textAlign = align;
    ctx.fillStyle = '#202b35';
    ctx.fillText(String(value), x, y, maxWidth);
  }

  text('مركز فرسان الغد التعليمي', 1080, 40, 16);
  text('ملخص الحضور والغياب لكل شعبة', 1080, 69, 24, { bold: true });
  text('من ' + report.start + ' إلى ' + report.end, 1080, 101, 16);
  text(report.message, 1080, 125, 15);
  text('تُحسب النسب من حالات الحضور والغياب المسجّلة. تُعرض حالات الإذن في عمود مستقل.', 1080, 147, 14);
  text(page + ' / ' + pageCount, 40, 760, 14, { align: 'left', direction: 'ltr' });

  const widths = [252, 158, 112, 112, 108, 149, 149];
  const rowHeight = 24;
  const tableTop = 172;
  const data = [sectionSummaryHeaders, ...rows];
  for (const [index, values] of data.entries()) {
    const header = index === 0;
    const y = tableTop + index * rowHeight;
    let right = 1080;
    for (const [column, cell] of values.entries()) {
      const cellWidth = widths[column];
      const left = right - cellWidth;
      ctx.fillStyle = header ? '#edf3f6' : index % 2 === 0 ? '#f8fafb' : '#fff';
      ctx.fillRect(left, y, cellWidth, rowHeight);
      ctx.strokeStyle = '#aeb8c1';
      ctx.strokeRect(left, y, cellWidth, rowHeight);
      const display = !header && column >= 5
        ? (cell === null ? '—' : (cell * 100).toFixed(1) + '%')
        : cell;
      text(display, column === 0 ? right - 9 : left + cellWidth / 2, y + rowHeight / 2, 14, {
        bold: header || column === 0,
        align: column === 0 ? 'right' : 'center',
        direction: header || column === 0 ? 'rtl' : 'ltr',
        maxWidth: cellWidth - 16,
      });
      right = left;
    }
  }

  return canvas;
}

function downloadSectionPdf(Pdf, report) {
  const pdf = new Pdf({ orientation: 'landscape', format: 'a4', unit: 'mm', compress: true });
  const perPage = 23;
  const pageCount = Math.ceil(report.rows.length / perPage);
  pdf.setProperties({ title: 'ملخص الحضور والغياب لكل شعبة', subject: report.start + ' – ' + report.end });
  for (let index = 0; index < pageCount; index++) {
    if (index) pdf.addPage();
    const rows = report.rows.slice(index * perPage, (index + 1) * perPage);
    const canvas = drawSectionSummaryPage(report, index + 1, pageCount, rows);
    pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 297, 210);
  }
  pdf.save('ملخص-حضور-الشعب-' + report.start + '-إلى-' + report.end + '.pdf');
}

function renderSectionSummary(root, db) {
  add(root, 'h3', 'ملخص الحضور والغياب لكل شعبة');
  add(root, 'p', 'تُحسب النسب من حالات الحضور والغياب المحفوظة، وتُعرض حالات الإذن في عمود مستقل.');
  const form = add(root, 'form');
  form.className = 'admin-toolbar';
  const today = cairoDate.format(new Date());

  function dateField(label, value) {
    const input = add(add(form, 'label', label + ' '), 'input');
    input.type = 'date';
    input.required = true;
    input.max = today;
    input.value = value;
    return input;
  }

  const from = dateField('من', today.slice(0, 8) + '01');
  const through = dateField('إلى', today);
  const submit = add(form, 'button', 'عرض ملخص الشعب');
  submit.type = 'submit';
  const download = add(form, 'button', 'تصدير Excel');
  download.type = 'button';
  download.disabled = true;
  const pdf = add(form, 'button', 'تنزيل PDF');
  pdf.type = 'button';
  pdf.disabled = true;
  const print = add(form, 'button', 'طباعة');
  print.type = 'button';
  print.disabled = true;
  const status = add(root, 'p');
  status.setAttribute('role', 'status');
  const output = add(root, 'div');
  output.className = 'admin-table';
  let revision = 0;
  let currentReport;
  let exporting = false;
  let exportingPdf = false;

  function clearReport() {
    currentReport = undefined;
    download.disabled = true;
    pdf.disabled = true;
    print.disabled = true;
    output.classList.remove('section-summary-print');
    output.replaceChildren();
  }

  print.addEventListener('click', () => {
    if (!currentReport) return;
    window.print();
  });

  pdf.addEventListener('click', async () => {
    if (!currentReport || exportingPdf) return;
    const snapshot = currentReport;
    exportingPdf = true;
    pdf.disabled = true;
    try {
      const Pdf = await loadPdfLibrary();
      if (root.isConnected && snapshot === currentReport) {
        downloadSectionPdf(Pdf, snapshot);
        status.textContent = snapshot.message + ' · بدأ تنزيل ملف PDF.';
      }
    } catch {
      if (root.isConnected && snapshot === currentReport) {
        status.textContent = snapshot.message + ' · تعذر تنزيل PDF. حاول مرة أخرى.';
      }
    } finally {
      exportingPdf = false;
      pdf.disabled = !currentReport;
    }
  });

  download.addEventListener('click', async () => {
    if (!currentReport || exporting) return;
    const snapshot = currentReport;
    exporting = true;
    download.disabled = true;
    try {
      const xlsx = await loadExcelLibrary();
      if (root.isConnected && snapshot === currentReport) {
        downloadSectionSummary(xlsx, snapshot);
        status.textContent = snapshot.message + ' · بدأ تنزيل ملف Excel.';
      }
    } catch {
      if (root.isConnected && snapshot === currentReport) {
        status.textContent = snapshot.message + ' · تعذر تصدير Excel. حاول مرة أخرى.';
      }
    } finally {
      exporting = false;
      download.disabled = !currentReport;
    }
  });

  form.addEventListener('change', () => {
    revision++;
    submit.disabled = false;
    clearReport();
    status.textContent = 'اعرض الملخص للفترة الجديدة.';
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const version = ++revision;
    clearReport();
    const start = from.value;
    const end = through.value;
    if (start > end) {
      status.textContent = 'يجب أن يكون تاريخ البداية في تاريخ النهاية أو قبله.';
      return;
    }
    submit.disabled = true;
    status.textContent = 'جارٍ احتساب ملخص الشعب…';
    const sectionResult = await db.from('class_sections').select('grade,name').order('sort_order');
    if (!root.isConnected || version !== revision) return;
    if (sectionResult.error) {
      submit.disabled = false;
      status.textContent = 'تعذر تحميل الشعب.';
      return;
    }

    const key = (grade, section) => JSON.stringify([grade, section]);
    const sections = new Map(sectionResult.data.map(({ grade, name }) => [
      key(grade, name), { name, dates: new Set(), present: 0, absent: 0, excused: 0 },
    ]));
    let recorded = 0;
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const result = await db.from('student_attendance')
        .select('attendance_date,grade,section_name,status')
        .gte('attendance_date', start).lte('attendance_date', end)
        .order('attendance_date').order('id').range(offset, offset + pageSize - 1);
      if (!root.isConnected || version !== revision) return;
      if (result.error) {
        submit.disabled = false;
        status.textContent = 'تعذر تحميل حالات الحضور للفترة.';
        return;
      }
      for (const row of result.data) {
        const section = sections.get(key(row.grade, row.section_name));
        if (!section) continue;
        section[row.status]++;
        section.dates.add(row.attendance_date);
        recorded++;
      }
      if (result.data.length < pageSize) break;
    }

    submit.disabled = false;
    status.textContent = recorded
      ? sections.size + ' شعبة · ' + recorded + ' حالة مسجّلة'
      : 'لا توجد حالات حضور مسجّلة في هذه الفترة.';
    if (!sections.size) return;
    currentReport = { start, end, rows: Array.from(sections.values(), sectionSummaryRow), message: status.textContent };
    download.disabled = exporting;
    pdf.disabled = exportingPdf;
    print.disabled = false;
    output.classList.add('section-summary-print');
    const printHeader = add(output, 'header');
    printHeader.className = 'section-summary-print-header';
    add(printHeader, 'p', 'مركز فرسان الغد التعليمي');
    add(printHeader, 'h1', 'ملخص الحضور والغياب لكل شعبة');
    const period = add(printHeader, 'p');
    period.append('من ');
    add(period, 'bdi', currentReport.start).dir = 'ltr';
    period.append(' إلى ');
    add(period, 'bdi', currentReport.end).dir = 'ltr';
    add(printHeader, 'p', currentReport.message);
    add(printHeader, 'p', 'تُحسب النسب من حالات الحضور والغياب المسجّلة. حالات الإذن معروضة في عمود مستقل.');
    const table = add(output, 'table');
    table.setAttribute('aria-label', 'نسب الحضور والغياب لكل شعبة');
    const head = add(add(table, 'thead'), 'tr');
    for (const title of sectionSummaryHeaders) {
      add(head, 'th', title).scope = 'col';
    }
    const body = add(table, 'tbody');
    for (const [name, days, present, absent, excused, presentRate, absentRate] of currentReport.rows) {
      const row = add(body, 'tr');
      add(row, 'th', name).scope = 'row';
      for (const value of [days, present, absent, excused]) add(row, 'td', String(value));
      for (const rate of [presentRate, absentRate]) {
        add(row, 'td', rate === null ? '—' : (rate * 100).toFixed(1) + '%');
      }
    }
  });
}




const staffStatuses = { '': 'لم يُسجّل', present: 'حاضر', absent: 'غائب', late: 'متأخر', leave: 'إجازة' };

export function renderStaffAttendance(root, db, canEdit) {
  const toolbar = add(root, 'nav');
  toolbar.className = 'admin-toolbar';
  toolbar.setAttribute('aria-label', 'أقسام دوام الموظفين');
  const content = add(root, 'div');
  for (const [label, report] of [['تسجيل الدوام', false], ['تقرير الدوام للفترة', true]]) {
    const button = add(toolbar, 'button', label);
    button.type = 'button';
    button.addEventListener('click', () => {
      for (const tab of toolbar.children) tab.removeAttribute('aria-current');
      button.setAttribute('aria-current', 'page');
      content.replaceChildren();
      renderStaffAttendancePane(add(content, 'section'), db, canEdit, report);
    });
  }
  toolbar.firstElementChild.click();
}

const staffReportHeaders = ['الموظف', 'المسمى الوظيفي', 'حاضر', 'غائب', 'متأخر', 'إجازة', 'الأيام المسجّلة'];

function staffReportRow(member) {
  const counts = ['present', 'absent', 'late', 'leave'].map((key) => member.counts[key]);
  return [
    member.full_name + (member.active ? '' : ' (غير نشط)'),
    member.job_title || (member.is_teacher ? 'التدريس' : '—'),
    ...counts,
    counts.reduce((total, count) => total + count, 0),
  ];
}

function downloadStaffReport(xlsx, { start, end, rows, caption }) {
  const book = xlsx.utils.book_new();
  book.Workbook = { Views: [{ RTL: true }] };
  const sheet = xlsx.utils.aoa_to_sheet([
    ['مركز فرسان الغد التعليمي'], ['تقرير دوام الموظفين'],
    ['من', start, 'إلى', end], [caption], [], staffReportHeaders, ...rows,
  ]);
  sheet['!cols'] = [38, 28, 12, 12, 12, 12, 20].map((wch) => ({ wch }));
  sheet['!merges'] = [0, 1, 3].map((r) => ({ s: { r, c: 0 }, e: { r, c: 6 } }));
  sheet['!autofilter'] = { ref: 'A6:G' + (6 + rows.length) };
  xlsx.utils.book_append_sheet(book, sheet, 'دوام الموظفين');
  xlsx.writeFile(book, 'دوام-الموظفين-' + start + '-إلى-' + end + '.xlsx', { compression: true });
}

function renderStaffAttendancePane(root, db, canEdit, report) {
  const today = cairoDate.format(new Date());
  const form = add(root, 'form');
  form.className = 'admin-toolbar';
  let version = 0;
  let saving = false;
  let reportData;
  let exporting = false;

  function dateInput(label, value) {
    const input = add(add(form, 'label', label + ' '), 'input');
    input.type = 'date';
    input.required = true;
    input.max = today;
    input.value = value;
    return input;
  }

  const from = report ? dateInput('من', today.slice(0, 8) + '01') : null;
  const end = dateInput(report ? 'إلى' : 'التاريخ', today);
  const show = add(form, 'button', report ? 'عرض تقرير الدوام' : 'عرض كشف الموظفين');
  show.type = 'submit';
  const excel = report ? add(form, 'button', 'تصدير Excel') : null;
  if (excel) {
    excel.type = 'button';
    excel.disabled = true;
  }
  const message = add(root, 'p');
  message.setAttribute('role', 'status');
  const output = add(root, 'div');
  output.className = 'admin-table';

  function clearOutput() {
    reportData = undefined;
    if (excel) excel.disabled = true;
    output.replaceChildren();
  }

  excel?.addEventListener('click', async () => {
    if (!reportData || exporting) return;
    const snapshot = reportData;
    exporting = excel.disabled = true;
    try {
      const xlsx = await loadExcelLibrary();
      if (root.isConnected && reportData === snapshot) {
        downloadStaffReport(xlsx, snapshot);
        message.textContent = snapshot.caption + ' · بدأ تنزيل ملف Excel.';
      }
    } catch {
      if (root.isConnected && reportData === snapshot) {
        message.textContent = snapshot.caption + ' · تعذر تصدير Excel. حاول مرة أخرى.';
      }
    } finally {
      exporting = false;
      excel.disabled = !reportData;
    }
  });

  form.addEventListener('change', () => {
    version++;
    clearOutput();
    message.textContent = 'اعرض الكشف بعد تغيير التاريخ.';
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!saving) load();
  });

  async function load() {
    const current = ++version;
    const through = end.value;
    const start = from?.value ?? through;
    clearOutput();
    if (start > through) {
      message.textContent = 'يجب أن يكون تاريخ البداية في تاريخ النهاية أو قبله.';
      return;
    }
    message.textContent = 'جارٍ تحميل دوام الموظفين…';
    const roster = await db.from('teachers').select('id,full_name,active,job_title,is_teacher').order('full_name');
    if (!root.isConnected || version !== current) return;
    if (roster.error) {
      message.textContent = 'تعذر تحميل الموظفين.';
      return;
    }

    const members = new Map(roster.data.map((item) => [item.id, {
      ...item, status: '', counts: { present: 0, absent: 0, late: 0, leave: 0 },
    }]));
    const pageSize = 500;
    let numberRecorded = 0;
    for (let offset = 0; ; offset += pageSize) {
      const saved = await db.from('staff_attendance').select('teacher_id,status')
        .gte('day', start).lte('day', through).order('day').order('teacher_id')
        .range(offset, offset + pageSize - 1);
      if (!root.isConnected || version !== current) return;
      if (saved.error) {
        message.textContent = 'تعذر تحميل حالات الدوام.';
        return;
      }
      for (const row of saved.data) {
        const member = members.get(row.teacher_id);
        if (!member) continue;
        member.status = row.status;
        member.counts[row.status]++;
        numberRecorded++;
      }
      if (saved.data.length < pageSize) break;
    }
    const displayed = [...members.values()].filter((member) => report || member.active || member.status);
    if (!displayed.length) {
      message.textContent = 'لا يوجد موظفون لعرضهم.';
      return;
    }
    message.textContent = report
      ? (numberRecorded ? numberRecorded + ' حالة مسجّلة خلال الفترة.' : 'لا توجد حالات دوام مسجّلة في هذه الفترة.')
      : displayed.length + ' موظفًا · ' + through;
    if (report) {
      reportData = { start, end: through, rows: displayed.map(staffReportRow), caption: message.textContent };
      excel.disabled = exporting;
    }
    const table = add(output, 'table');
    table.setAttribute('aria-label', report ? 'تقرير دوام الموظفين' : 'كشف دوام الموظفين');
    const header = add(add(table, 'thead'), 'tr');
    const columns = report ? staffReportHeaders : ['الموظف', 'المسمى الوظيفي', 'الحالة'];
    for (const title of columns) add(header, 'th', title).scope = 'col';
    const body = add(table, 'tbody');
    const choices = new Map();
    if (report) {
      for (const [name, ...values] of reportData.rows) {
        const row = add(body, 'tr');
        add(row, 'th', name).scope = 'row';
        for (const value of values) add(row, 'td', String(value));
      }
      return;
    }
    for (const member of displayed) {
      const row = add(body, 'tr');
      add(row, 'th', member.full_name + (member.active ? '' : ' (غير نشط)')).scope = 'row';
      add(row, 'td', member.job_title || (member.is_teacher ? 'التدريس' : '—'));
      if (canEdit) {
        const choice = add(add(row, 'td'), 'select');
        choice.setAttribute('aria-label', 'دوام ' + member.full_name);
        for (const [value, title] of Object.entries(staffStatuses)) option(choice, value, title);
        choice.value = member.status;
        choice.options[0].disabled = Boolean(member.status);
        choices.set(member.id, choice);
      } else {
        add(row, 'td', staffStatuses[member.status]);
      }
    }
    if (!canEdit) return;

    const save = add(output, 'button', 'حفظ الدوام');
    save.type = 'button';
    save.addEventListener('click', async () => {
      if (saving) return;
      const entries = [];
      for (const [teacherId, input] of choices) {
        const previous = members.get(teacherId).status;
        if (input.value && input.value !== previous) {
          entries.push({ teacher_id: teacherId, status: input.value, previous_status: previous || null });
        }
      }
      if (!entries.length) {
        message.textContent = 'لا توجد تغييرات للحفظ.';
        return;
      }
      saving = true;
      const controls = [save, end, show, ...choices.values()];
      for (const control of controls) control.disabled = true;
      const result = await db.rpc('save_staff_attendance', { requested_day: through, entries });
      saving = false;
      if (!root.isConnected) return;
      for (const control of controls) control.disabled = false;
      if (result.error) {
        message.textContent = 'تعذر حفظ الدوام. أعد عرض الكشف قبل المحاولة مرة أخرى.';
        return;
      }
      await load();
      if (root.isConnected && version === current + 1) {
        message.textContent += ' · تم حفظ ' + result.data + ' حالة.';
      }
    });
  }
}



