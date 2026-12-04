import { loadExcelLibrary, loadPdfLibrary } from './attendance.mjs';

function add(parent, tag, label = '') {
  const element = document.createElement(tag);
  element.textContent = label;
  parent.append(element);
  return element;
}

export function renderGrades(root, db, isAdmin) {
  if (!isAdmin) {
    root.classList.add('teacher-grade-view');
    add(root, 'p', 'اختر الشعبة والمادة وبند التقييم لرصد درجات الطلاب المسندين إليك.');
  }
  const message = add(root, 'p', 'جارٍ تحميل الشعب…');
  message.setAttribute('role', 'status');
  const picker = add(root, 'div');
  picker.className = 'admin-toolbar';
  const grade = add(add(picker, 'label', 'الصف '), 'select');
  const section = add(add(picker, 'label', 'الشعبة '), 'select');
  const teacherYear = isAdmin ? null : add(add(picker, 'label', 'العام الدراسي'), 'select');
  const teacherTerm = isAdmin ? null : add(add(picker, 'label', 'الفصل الدراسي'), 'select');
  const teacherSubject = isAdmin ? null : add(add(picker, 'label', 'المادة'), 'select');
  const assessment = add(add(picker, 'label', 'بند التقييم '), 'select');
  const editor = add(root, 'div');
  const marks = add(root, 'div');
  const report = add(root, 'section');
  report.hidden = !isAdmin;
  const assignment = add(picker, 'div');
  assignment.className = 'admin-toolbar';
  assignment.hidden = !isAdmin;
  const reportFilters = add(report, 'form');
  reportFilters.className = 'admin-toolbar';
  const year = add(add(reportFilters, 'label', 'عام الكشف '), 'select');
  const term = add(add(reportFilters, 'label', 'فصل الكشف '), 'select');
  const subject = add(add(reportFilters, 'label', 'مادة الكشف '), 'select');
  const show = add(reportFilters, 'button', 'عرض كشف الدرجات');
  show.disabled = true;
  const excel = add(reportFilters, 'button', 'تصدير Excel');
  excel.type = 'button';
  excel.disabled = true;
  const pdf = add(reportFilters, 'button', 'تنزيل PDF');
  const print = add(reportFilters, 'button', 'طباعة');
  pdf.type = print.type = 'button';
  pdf.disabled = print.disabled = true;
  const toppers = add(reportFilters, 'button', 'عرض الأوائل');
  toppers.type = 'button';
  toppers.disabled = true;
  const tracking = add(reportFilters, 'button', 'متابعة الرصد');
  tracking.type = 'button';
  tracking.disabled = true;
  const reportStatus = add(report, 'p');
  reportStatus.setAttribute('role', 'status');
  const output = add(report, 'div');
  output.className = 'admin-table';
  let reportVersion = 0;
  let currentReport;
  let exporting = false;

  function clearReport() {
    currentReport = undefined;
    excel.disabled = pdf.disabled = print.disabled = true;
    output.classList.remove('section-summary-print');
    output.replaceChildren();
  }

  let pdfBusy = false;
  print.addEventListener('click', () => {
    if (currentReport) window.print();
  });
  pdf.addEventListener('click', async () => {
    if (!currentReport || pdfBusy) return;
    const snapshot = currentReport;
    pdfBusy = pdf.disabled = true;
    try {
      const Pdf = await loadPdfLibrary();
      if (root.isConnected && currentReport === snapshot) {
        downloadGradePdf(Pdf, snapshot);
        reportStatus.textContent = snapshot.caption + ' · بدأ تنزيل ملف PDF.';
      }
    } catch {
      if (root.isConnected && currentReport === snapshot) {
        reportStatus.textContent = snapshot.caption + ' · تعذر تنزيل PDF. حاول مرة أخرى.';
      }
    } finally {
      pdfBusy = false;
      pdf.disabled = !currentReport;
    }
  });

  excel.addEventListener('click', async () => {
    if (!currentReport || exporting) return;
    const snapshot = currentReport;
    exporting = excel.disabled = true;
    try {
      const xlsx = await loadExcelLibrary();
      if (root.isConnected && currentReport === snapshot) {
        downloadGradeReport(xlsx, snapshot);
        reportStatus.textContent = snapshot.caption + ' · بدأ تنزيل ملف Excel.';
      }
    } catch {
      if (root.isConnected && currentReport === snapshot) {
        reportStatus.textContent = snapshot.caption + ' · تعذر تنزيل Excel. حاول مرة أخرى.';
      }
    } finally {
      exporting = false;
      excel.disabled = !currentReport;
    }
  });
  let choices = [];
  let items = [];
  let version = 0;

  function option(select, value, label) {
    add(select, 'option', label).value = value;
  }

  function showTeacherItems() {
    ++version;
    marks.replaceChildren();
    let available = items;
    for (const [control, key] of [[teacherYear, 'school_year'], [teacherTerm, 'term'], [teacherSubject, 'subject']]) {
      const previous = control.value;
      const values = [...new Set(available.map((item) => item[key]))];
      control.replaceChildren();
      for (const value of values) option(control, value, value);
      if (values.includes(previous)) control.value = previous;
      control.disabled = !values.length;
      available = available.filter((item) => item[key] === control.value);
    }
    assessment.replaceChildren();
    option(assessment, '', 'اختر بند التقييم');
    for (const item of available) option(assessment, item.id, item.name + ' / ' + item.max_score);
    assessment.disabled = !available.length;
    message.textContent = available.length ? '' : 'لا توجد بنود تقييم مسندة لهذه الشعبة.';
    if (available.length === 1) {
      assessment.value = available[0].id;
      loadScores();
    }
  }
  if (!isAdmin) {
    for (const filter of [teacherYear, teacherTerm, teacherSubject]) {
      filter.disabled = true;
      filter.addEventListener('change', showTeacherItems);
    }
  }

  async function loadItems(selected) {
    const current = ++version;
    const target = choices[Number(section.value)];
    items = [];
    assignment.replaceChildren();
    updateReportFilters(0);
    marks.replaceChildren();
    assessment.replaceChildren();
    assessment.disabled = true;
    if (!isAdmin) {
      for (const filter of [teacherYear, teacherTerm, teacherSubject]) {
        filter.replaceChildren();
        filter.disabled = true;
      }
    }
    if (!target) return;
    const result = await db.from('grade_items').select('*')
      .eq('grade', target.grade).eq('section_name', target.name)
      .order('school_year', { ascending: false }).order('term').order('subject').order('name');
    if (!root.isConnected || current !== version) return;
    if (result.error) {
      message.textContent = 'تعذر تحميل بنود التقييم.';
      return;
    }
    items = result.data;
    if (!isAdmin) {
      showTeacherItems();
      return;
    }
    updateReportFilters(0);
    option(assessment, '', 'اختر بند التقييم');
    for (const item of items) {
      option(assessment, item.id, [item.school_year, item.term, item.subject, item.name].join(' · '));
    }
    assessment.disabled = !items.length;
    message.textContent = items.length ? '' : 'لا توجد بنود تقييم لهذه الشعبة.';
    if (selected) {
      assessment.value = selected;
      loadScores();
    }
  }

  function showItemForm() {
    editor.replaceChildren();
    const target = choices[Number(section.value)];
    const form = add(editor, 'form');
    form.className = 'admin-form admin-editor';
    add(form, 'h3', 'إضافة بند تقييم إلى ' + target.name);
    const fields = [
      ['school_year', 'العام الدراسي', 32], ['term', 'الفصل الدراسي', 80],
      ['subject', 'المادة', 100], ['name', 'اسم بند التقييم', 100], ['max_score', 'الدرجة العظمى', 0],
    ];
    for (const [name, label, length] of fields) {
      const input = add(add(form, 'label', label), 'input');
      input.name = name;
      input.required = true;
      if (length) input.maxLength = length;
      else {
        input.type = 'number';
        input.min = '0.01';
        input.max = '999999.99';
        input.step = '0.01';
      }
    }
    const save = add(form, 'button', 'حفظ بند التقييم');
    save.type = 'submit';
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (save.disabled) return;
      const values = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.trim()]));
      if (Object.values(values).some((value) => !value)) {
        message.textContent = 'أكمل بيانات بند التقييم.';
        return;
      }
      save.disabled = true;
      const result = await db.from('grade_items').insert({
        ...values, max_score: Number(values.max_score), grade: target.grade, section_name: target.name,
      }).select('id').single();
      if (!form.isConnected) return;
      save.disabled = false;
      if (result.error) {
        message.textContent = result.error.code === '23505' ? 'هذا البند موجود بالفعل.' : 'تعذر حفظ بند التقييم.';
        return;
      }
      editor.replaceChildren();
      loadItems(result.data.id);
    });
  }

  async function loadTeacherScores(itemId) {
    const result = await db.rpc('teacher_grade_roster', { requested_item: itemId });
    const data = result.data ?? [];
    return [
      { error: result.error, data: data.map((row) => ({ id: row.student_id, full_name: row.full_name })) },
      { error: result.error, data: data.filter((row) => row.score !== null).map((row) => ({
        student_id: row.student_id, score: row.score, students: { full_name: row.full_name },
      })) },
    ];
  }

  async function renderAssignments(item, revision) {
    const [teachers, assigned] = await Promise.all([
      db.from('profiles').select('id,display_name').eq('role','teacher').order('display_name'),
      db.from('grade_teacher_assignments').select('teacher_id').eq('item_id', item.id),
    ]);
    if (!assignment.isConnected || revision !== version) return;
    if (teachers.error || assigned.error) {
      add(assignment, 'span', 'تعذر تحميل صلاحيات الرصد.');
      return;
    }
    if (!teachers.data.length) {
      add(assignment, 'span', 'يتطلب إسناد الرصد حسابًا بدور معلم.');
      return;
    }
    const linked = new Set(assigned.data.map((row) => row.teacher_id));
    const select = add(add(assignment, 'label', 'المعلم المكلّف بالرصد '), 'select');
    for (const teacher of teachers.data) {
      const label = teacher.display_name || teacher.id;
      option(select, teacher.id, label + (linked.has(teacher.id) ? ' · مكلّف' : ''));
    }
    const action = add(assignment, 'button');
    action.type = 'button';
    const notice = add(assignment, 'span');
    const update = () => { action.textContent = linked.has(select.value) ? 'إلغاء التكليف' : 'إسناد الرصد'; };
    select.addEventListener('change', update);
    update();
    action.addEventListener('click', async () => {
      const id = select.value;
      action.disabled = select.disabled = true;
      const query = db.from('grade_teacher_assignments');
      const result = linked.has(id)
        ? await query.delete().eq('item_id', item.id).eq('teacher_id', id)
        : await query.insert({ item_id: item.id, teacher_id: id });
      if (!assignment.isConnected || revision !== version) return;
      if (result.error) {
        notice.textContent = 'تعذر تحديث التكليف.';
        action.disabled = select.disabled = false;
        return;
      }
      assignment.replaceChildren();
      renderAssignments(item, revision);
    });
  }

  async function loadScores() {
    const current = ++version;
    marks.replaceChildren();
    assignment.replaceChildren();
    const item = items.find((entry) => entry.id === assessment.value);
    if (!item) {
      message.textContent = '';
      return;
    }
    message.textContent = 'جارٍ تحميل كشف الدرجات…';
    if (isAdmin) renderAssignments(item, current);
    const [roster, scores] = isAdmin ? await Promise.all([
      db.from('students').select('id,full_name').eq('grade', item.grade)
        .eq('class_name', item.section_name).eq('active', true).order('full_name'),
      db.from('grades').select('student_id,score,students(full_name)').eq('item_id', item.id),
    ]) : await loadTeacherScores(item.id);
    if (!root.isConnected || current !== version) return;
    if (roster.error || scores.error) {
      message.textContent = 'تعذر تحميل كشف الدرجات.';
      return;
    }
    const students = new Map(roster.data.map((r) => [r.id, { name: r.full_name, previous: null }]));
    for (const record of scores.data) {
      students.set(record.student_id, {
        name: record.students?.full_name ?? 'طالب', previous: Number(record.score),
      });
    }
    message.textContent = item.name + ' · الدرجة العظمى ' + item.max_score;
    if (!students.size) {
      message.textContent += ' · لا يوجد طلاب لهذا البند.';
      return;
    }
    const form = add(marks, 'form');
    const progress = isAdmin ? null : add(form, 'p');
    const tableWrap = add(form, 'div');
    tableWrap.className = 'admin-table';
    const table = add(tableWrap, 'table');
    table.setAttribute('aria-label', 'درجات ' + item.name);
    const head = add(add(table, 'thead'), 'tr');
    add(head, 'th', 'الطالب').scope = 'col';
    add(head, 'th', 'الدرجة').scope = 'col';
    const body = add(table, 'tbody');
    const inputs = new Map();
    for (const [id, data] of [...students].sort((a, b) => a[1].name.localeCompare(b[1].name, 'ar'))) {
      const row = add(body, 'tr');
      add(row, 'th', data.name).scope = 'row';
      const field = add(add(row, 'td'), 'input');
      field.type = 'number';
      field.min = '0';
      field.max = String(item.max_score);
      field.step = '0.01';
      field.value = data.previous ?? '';
      field.setAttribute('aria-label', 'درجة ' + data.name);
      inputs.set(id, field);
    }
    function updateProgress() {
      if (!progress) return;
      const saved = [...students.values()].filter(({ previous }) => previous !== null).length;
      progress.textContent = 'الدرجات المحفوظة: ' + saved + ' من ' + students.size;
    }
    updateProgress();
    const save = add(form, 'button', 'حفظ الدرجات');
    save.type = 'submit';
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (save.disabled) return;
      const entries = [];
      for (const [id, field] of inputs) {
        const previous = students.get(id).previous;
        if (field.value === '' && previous !== null) {
          message.textContent = 'أعد إدخال الدرجة المحفوظة أو عدّلها قبل الحفظ.';
          return;
        }
        if (field.value !== '' && field.valueAsNumber !== previous) {
          entries.push({ student_id: id, score: field.valueAsNumber, previous_score: previous });
        }
      }
      if (!entries.length) {
        message.textContent = 'لا توجد تغييرات للحفظ.';
        return;
      }
      for (const control of [save, ...inputs.values()]) control.disabled = true;
      const result = await db.rpc(isAdmin ? 'save_grade_scores' : 'save_teacher_grade_scores', { requested_item: item.id, entries });
      if (!form.isConnected) return;
      for (const control of [save, ...inputs.values()]) control.disabled = false;
      if (result.error) {
        message.textContent = 'تعذر حفظ الدرجات. أعد عرض الكشف للتحقق من التغييرات.';
        return;
      }
      for (const entry of entries) students.get(entry.student_id).previous = entry.score;
      updateProgress();
      if (currentReport || reportStatus.textContent === 'جارٍ تحميل كشف الدرجات…') {
        ++reportVersion;
        clearReport();
        reportStatus.textContent = 'اعرض كشف الدرجات مجددًا لتضمين الدرجات المحفوظة.';
      }
      message.textContent = 'تم حفظ ' + result.data + ' درجة.';
    });
  }

  function updateReportFilters(level) {
    ++reportVersion;
    clearReport();
    reportStatus.textContent = '';
    const fill = (select, values) => {
      const previous = select.value;
      select.replaceChildren();
      for (const value of new Set(values)) option(select, value, value);
      if ([...select.options].some((entry) => entry.value === previous)) select.value = previous;
      select.disabled = !select.options.length;
    };
    if (level === 0) fill(year, items.map((item) => item.school_year));
    const byYear = items.filter((item) => item.school_year === year.value);
    if (level <= 1) fill(term, byYear.map((item) => item.term));
    if (level <= 2) fill(subject, byYear.filter((item) => item.term === term.value).map((item) => item.subject));
    show.disabled = tracking.disabled = !subject.value;
    toppers.disabled = !term.value;
  }

  year.addEventListener('change', () => updateReportFilters(1));
  term.addEventListener('change', () => updateReportFilters(2));
  subject.addEventListener('change', () => updateReportFilters(3));
  toppers.addEventListener('click', async () => {
    const selected = items.filter((item) => item.school_year === year.value && item.term === term.value);
    if (!selected.length) return;
    const current = ++reportVersion;
    const first = selected[0];
    clearReport();
    reportStatus.textContent = 'جارٍ احتساب ترتيب الأوائل…';
    const roster = await db.from('students').select('id,full_name').eq('grade', first.grade)
      .eq('class_name', first.section_name).eq('active', true).order('full_name');
    if (!root.isConnected || current !== reportVersion) return;
    if (roster.error) {
      reportStatus.textContent = 'تعذر تحميل طلاب الشعبة.';
      return;
    }
    const scores = [];
    for (let start = 0; start < selected.length; start += 50) {
      const ids = selected.slice(start, start + 50).map((item) => item.id);
      for (let offset = 0; ; offset += 500) {
        const result = await db.from('grades').select('item_id,student_id,score')
          .in('item_id', ids).order('item_id').order('student_id').range(offset, offset + 499);
        if (!root.isConnected || current !== reportVersion) return;
        if (result.error) {
          reportStatus.textContent = 'تعذر تحميل الدرجات اللازمة للترتيب.';
          return;
        }
        scores.push(...result.data);
        if (result.data.length < 500) break;
      }
    }
    const ranked = rankGradeToppers(roster.data, selected, scores);
    if (!ranked.length) {
      reportStatus.textContent = 'لا توجد درجات مرصودة لطلاب الشعبة النشطين في هذا الفصل.';
      return;
    }
    reportStatus.textContent = [grade.selectedOptions[0].textContent, first.section_name,
      first.school_year, first.term].join(' · ');
    const header = add(output, 'header');
    header.className = 'section-summary-print-header';
    add(header, 'p', 'مركز فرسان الغد التعليمي');
    add(header, 'h1', 'تقرير أوائل الطلاب');
    add(header, 'p', reportStatus.textContent);
    add(output, 'h3', 'أوائل الشعبة');
    add(output, 'p', 'المعدل متوسط نسب المواد التي بدأ رصدها. الدرجة غير المرصودة في بند بدأ رصده تُحتسب صفرًا لأغراض هذا التقرير.');
    const table = add(output, 'table');
    table.setAttribute('aria-label', 'تقرير أوائل الطلاب');
    const head = add(add(table, 'thead'), 'tr');
    for (const title of ['المركز', 'الطالب', 'المعدل', 'المواد المحتسبة']) add(head, 'th', title).scope = 'col';
    const body = add(table, 'tbody');
    for (const item of ranked) {
      const row = add(body, 'tr');
      add(row, 'td', String(item.rank));
      add(row, 'th', item.name).scope = 'row';
      add(row, 'td', item.average.toFixed(2) + '%').dir = 'ltr';
      add(row, 'td', String(item.subjects));
    }
    currentReport = {
      kind: 'toppers', grade: grade.selectedOptions[0].textContent, item: first,
      rows: ranked.map((row) => [row.name, row.rank, row.average, row.subjects]),
      caption: reportStatus.textContent,
    };
    output.classList.add('section-summary-print');
    excel.disabled = exporting;
    pdf.disabled = pdfBusy;
    print.disabled = false;
  });

  tracking.addEventListener('click', async () => {
    const selected = items.filter((item) => item.school_year === year.value
      && item.term === term.value && item.subject === subject.value);
    if (!selected.length || !isAdmin) return;
    const current = ++reportVersion;
    const first = selected[0];
    clearReport();
    reportStatus.textContent = 'جارٍ تحميل متابعة الرصد…';
    const isCurrent = () => root.isConnected && current === reportVersion;
    const [roster, teachers] = await Promise.all([
      db.from('students').select('id').eq('grade', first.grade)
        .eq('class_name', first.section_name).eq('active', true).order('id'),
      db.from('profiles').select('id,display_name').eq('role', 'teacher').order('id'),
    ]);
    if (!isCurrent()) return;
    if (roster.error || teachers.error) {
      reportStatus.textContent = 'تعذر تحميل قائمة الطلاب أو المعلمين.';
      return;
    }

    const enrolled = new Set(roster.data.map((row) => row.id));
    const names = new Map(teachers.data.map((row) => [row.id, row.display_name || row.id]));
    const assignments = new Map();
    const recorded = new Map();
    async function collect(table, columns, orderColumn, ids, consume) {
      for (let offset = 0; ; offset += 500) {
        const result = await db.from(table).select(columns).in('item_id', ids)
          .order('item_id').order(orderColumn).range(offset, offset + 499);
        if (!isCurrent()) return false;
        if (result.error) {
          reportStatus.textContent = 'تعذر تحميل التكليفات أو الدرجات.';
          return false;
        }
        result.data.forEach(consume);
        if (result.data.length < 500) return true;
      }
    }
    for (let start = 0; start < selected.length; start += 50) {
      const ids = selected.slice(start, start + 50).map((item) => item.id);
      const [assignmentsLoaded, scoresLoaded] = await Promise.all([
        collect('grade_teacher_assignments', 'item_id,teacher_id', 'teacher_id', ids, (row) => {
          if (!names.has(row.teacher_id)) return;
          if (!assignments.has(row.item_id)) assignments.set(row.item_id, []);
          assignments.get(row.item_id).push(row.teacher_id);
        }),
        collect('grades', 'item_id,student_id', 'student_id', ids, (row) => {
          if (enrolled.has(row.student_id)) recorded.set(row.item_id, (recorded.get(row.item_id) ?? 0) + 1);
        }),
      ]);
      if (!assignmentsLoaded || !scoresLoaded || !isCurrent()) return;
    }
    const rows = selected.flatMap((item) => {
      const count = recorded.get(item.id) ?? 0;
      const remaining = enrolled.size - count;
      const status = !enrolled.size ? 'لا يوجد طلاب' : !remaining ? 'مكتمل' : count ? 'جزئي' : 'لم يُرصد';
      return (assignments.get(item.id) ?? [null]).map((id) => ({
        id, name: names.get(id) ?? 'غير مسند', item: item.name, count, remaining, status,
      }));
    });
    const totals = new Map();
    for (const row of rows) {
      if (!totals.has(row.id)) totals.set(row.id, { complete: 0, missing: 0, empty: 0 });
      const total = totals.get(row.id);
      if (row.status === 'مكتمل') total.complete++;
      else if (row.status === 'لا يوجد طلاب') total.empty++;
      else total.missing++;
    }
    rows.sort((a, b) => a.name.localeCompare(b.name, 'ar') || a.item.localeCompare(b.item, 'ar'));
    reportStatus.textContent = [grade.selectedOptions[0].textContent, first.section_name,
      first.subject, first.term, first.school_year, enrolled.size + ' طالبًا نشطًا'].join(' · ');
    const printHeader = add(output, 'header');
    printHeader.className = 'section-summary-print-header';
    add(printHeader, 'p', 'مركز فرسان الغد التعليمي');
    add(printHeader, 'h1', 'تقرير متابعة الرصد');
    add(printHeader, 'p', reportStatus.textContent);
    add(output, 'h3', 'متابعة رصد الدرجات');
    const summary = add(output, 'ul');
    const summarized = new Set();
    const summaryRows = [];
    for (const row of rows) {
      if (summarized.has(row.id)) continue;
      summarized.add(row.id);
      const { complete, missing, empty } = totals.get(row.id);
      summaryRows.push([row.name, complete, missing, empty]);
      const extra = empty ? ' · بلا طلاب ' + empty : '';
      add(summary, 'li', row.name + ' · بنود مكتملة ' + complete + ' · بنود ناقصة ' + missing + extra);
    }
    add(output, 'p', 'تقيس الحالة اكتمال درجات البند لدى الطلاب النشطين. إذا أُسند البند لأكثر من معلم، تظهر لهم حالة البند نفسها.');
    const table = add(output, 'table');
    table.setAttribute('aria-label', 'متابعة رصد الدرجات لكل معلم');
    const head = add(add(table, 'thead'), 'tr');
    for (const title of trackingHeaders) add(head, 'th', title).scope = 'col';
    const body = add(table, 'tbody');
    for (const item of rows) {
      const row = add(body, 'tr');
      add(row, 'th', item.name).scope = 'row';
      for (const value of [item.item, item.count, item.remaining, item.status]) add(row, 'td', String(value));
    }
    currentReport = {
      kind: 'tracking', grade: grade.selectedOptions[0].textContent, item: first,
      rows: rows.map((row) => [row.name, row.item, row.count, row.remaining, row.status]),
      summaryRows, caption: reportStatus.textContent,
    };
    output.classList.add('section-summary-print');
    excel.disabled = exporting;
    pdf.disabled = pdfBusy;
    print.disabled = false;
  });

  reportFilters.addEventListener('submit', async (event) => {
    event.preventDefault();
    const selected = items.filter((item) => item.school_year === year.value
      && item.term === term.value && item.subject === subject.value);
    if (!selected.length) return;
    const current = ++reportVersion;
    const first = selected[0];
    clearReport();
    reportStatus.textContent = 'جارٍ تحميل كشف الدرجات…';
    const roster = await db.from('students').select('id,full_name').eq('grade', first.grade)
      .eq('class_name', first.section_name).eq('active', true).order('full_name');
    if (!root.isConnected || current !== reportVersion) return;
    if (roster.error) {
      reportStatus.textContent = 'تعذر تحميل كشف الدرجات.';
      return;
    }
    const students = new Map(roster.data.map((row) => [row.id, { name: row.full_name, scores: new Map() }]));
    for (const item of selected) {
      for (let offset = 0; ; offset += 500) {
        const result = await db.from('grades').select('student_id,score,students(full_name)')
          .eq('item_id', item.id).order('student_id').range(offset, offset + 499);
        if (!root.isConnected || current !== reportVersion) return;
        if (result.error) {
          reportStatus.textContent = 'تعذر تحميل درجات بنود التقييم.';
          return;
        }
        for (const row of result.data) {
          if (!students.has(row.student_id)) {
            students.set(row.student_id, { name: row.students?.full_name ?? 'طالب', scores: new Map() });
          }
          students.get(row.student_id).scores.set(item.id, Number(row.score));
        }
        if (result.data.length < 500) break;
      }
    }
    reportStatus.textContent = [first.section_name, first.subject, first.term, first.school_year,
      students.size + ' طالبًا'].join(' · ');
    if (!students.size) return;
    const itemHeaders = selected.map((item) => item.name + ' / ' + item.max_score);
    const rows = [];
    const printHeader = add(output, 'header');
    printHeader.className = 'section-summary-print-header';
    add(printHeader, 'p', 'مركز فرسان الغد التعليمي');
    add(printHeader, 'h1', 'كشف درجات الطلاب');
    add(printHeader, 'p', grade.selectedOptions[0].textContent + ' · ' + reportStatus.textContent);
    add(printHeader, 'p', 'المجموع يضم البنود المرصودة فقط. الشرطة تعني أن الدرجة لم تُرصد.');
    const table = add(output, 'table');
    table.setAttribute('aria-label', 'كشف درجات الطلاب المجمّع');
    const head = add(add(table, 'thead'), 'tr');
    add(head, 'th', 'الطالب').scope = 'col';
    for (const title of itemHeaders) add(head, 'th', title).scope = 'col';
    add(head, 'th', 'المجموع المسجّل').scope = 'col';
    const body = add(table, 'tbody');
    for (const student of [...students.values()].sort((a, b) => a.name.localeCompare(b.name, 'ar'))) {
      const row = add(body, 'tr');
      add(row, 'th', student.name).scope = 'row';
      let earned = 0;
      let maximum = 0;
      const scores = [];
      for (const item of selected) {
        const score = student.scores.get(item.id);
        add(row, 'td', score === undefined ? '—' : String(score));
        scores.push(score ?? null);
        if (score !== undefined) {
          earned += Math.round(score * 100);
          maximum += Math.round(Number(item.max_score) * 100);
        }
      }
      add(row, 'td', maximum ? earned / 100 + ' / ' + maximum / 100 : '—').dir = 'ltr';
      rows.push([student.name, ...scores, maximum ? earned / 100 : null, maximum ? maximum / 100 : null]);
    }
    currentReport = { item: first, grade: grade.selectedOptions[0].textContent, itemHeaders, rows, caption: reportStatus.textContent };
    output.classList.add('section-summary-print');
    excel.disabled = exporting;
    pdf.disabled = pdfBusy;
    print.disabled = false;
  });

  const create = add(picker, 'button', 'إضافة بند تقييم');
  create.type = 'button';
  create.disabled = true;
  create.hidden = !isAdmin;
  assessment.disabled = true;
  create.addEventListener('click', showItemForm);
  section.addEventListener('change', () => {
    editor.replaceChildren();
    loadItems();
  });
  assessment.addEventListener('change', loadScores);
  const sectionQuery = isAdmin
    ? db.from('class_sections').select('grade,name').order('sort_order')
    : db.from('grade_items').select('grade,section_name').order('grade').order('section_name');
  sectionQuery.then((result) => {
    if (!root.isConnected) return;
    if (result.error || !result.data.length) {
      message.textContent = result.error ? 'تعذر تحميل قائمة الشعب.' : 'لا توجد بنود تقييم مسندة إلى حسابك.';
      return;
    }
    choices = isAdmin ? result.data : [...new Map(result.data.map((row) => [
      JSON.stringify([row.grade, row.section_name]), { grade: row.grade, name: row.section_name },
    ])).values()];
    const labels = ['التمهيدي', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس',
      'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر'];
    for (const code of new Set(choices.map((item) => item.grade))) {
      option(grade, code, labels[code] ?? code.replace(/^11 /, 'الحادي عشر '));
    }
    function showSections() {
      section.replaceChildren();
      choices.forEach((item, index) => {
        if (item.grade === grade.value) option(section, String(index), item.name);
      });
    }
    grade.addEventListener('change', () => {
      showSections();
      editor.replaceChildren();
      loadItems();
    });
    showSections();
    create.disabled = false;
    loadItems();
  });
}



const trackingHeaders = ['المعلم', 'بند التقييم', 'المرصود', 'المتبقي', 'الحالة'];

function downloadGradeReport(xlsx, { item, grade, itemHeaders, rows, kind, summaryRows }) {
  if (kind === 'tracking') {
    const workbook = xlsx.utils.book_new();
    workbook.Workbook = { Views: [{ RTL: true }] };
    const metadata = [
      ['مركز فرسان الغد التعليمي'], ['تقرير متابعة الرصد'],
      ['الصف', grade, 'الشعبة', item.section_name],
      ['العام الدراسي', item.school_year, 'الفصل الدراسي', item.term],
      ['المادة', item.subject], [],
    ];
    for (const [name, headers, data, widths] of [
      ['تفاصيل الرصد', trackingHeaders, rows, [38, 32, 17, 20, 19]],
      ['ملخص المعلمين', ['المعلم', 'بنود مكتملة', 'بنود ناقصة', 'بنود بلا طلاب'], summaryRows, [38, 20, 17, 20]],
    ]) {
      const sheet = xlsx.utils.aoa_to_sheet([...metadata, headers, ...data]);
      sheet['!cols'] = widths.map((wch) => ({ wch }));
      sheet['!autofilter'] = { ref: xlsx.utils.encode_range({
        s: { r: metadata.length, c: 0 },
        e: { r: metadata.length + data.length, c: headers.length - 1 },
      }) };
      xlsx.utils.book_append_sheet(workbook, sheet, name);
    }
    xlsx.writeFile(workbook, trackingFilename(item) + '.xlsx', { compression: true });
    return;
  }
  if (kind === 'toppers') {
    const book = xlsx.utils.book_new();
    book.Workbook = { Views: [{ RTL: true }] };
    const sheet = xlsx.utils.aoa_to_sheet([
      ['مركز فرسان الغد التعليمي'], ['تقرير أوائل الطلاب'],
      ['الصف', grade, 'الشعبة', item.section_name],
      ['العام الدراسي', item.school_year, 'الفصل الدراسي', item.term],
      [], ['الطالب', 'المركز', 'المعدل', 'المواد المحتسبة'],
      ...rows.map(([name, rank, average, count]) => [name, rank, average / 100, count]),
    ]);
    sheet['!cols'] = [38, 14, 17, 22].map((wch) => ({ wch }));
    for (let r = 7; r < 7 + rows.length; r++) sheet['C' + r].z = '0.00%';
    sheet['!autofilter'] = { ref: 'A6:D' + (6 + rows.length) };
    xlsx.utils.book_append_sheet(book, sheet, 'الأوائل');
    xlsx.writeFile(book, toppersFilename(item) + '.xlsx', { compression: true });
    return;
  }
  const headers = ['الطالب', ...itemHeaders, 'المجموع المسجّل', 'عظمى البنود المرصودة'];
  const sheet = xlsx.utils.aoa_to_sheet([
    ['مركز فرسان الغد التعليمي'],
    ['كشف درجات الطلاب'],
    ['الصف', grade, 'الشعبة', item.section_name],
    ['العام الدراسي', item.school_year, 'الفصل الدراسي', item.term],
    ['المادة', item.subject],
    [],
    headers,
    ...rows,
  ]);
  sheet['!cols'] = [{ wch: 38 }, ...headers.slice(1).map((label) => ({
    wch: Math.min(42, Math.max(21, label.length + 3)),
  }))];
  sheet['!autofilter'] = { ref: xlsx.utils.encode_range({
    s: { r: 6, c: 0 }, e: { r: 6 + rows.length, c: headers.length - 1 },
  }) };
  const workbook = xlsx.utils.book_new();
  workbook.Workbook = { Views: [{ RTL: true }] };
  xlsx.utils.book_append_sheet(workbook, sheet, 'كشف الدرجات');
  const filename = [item.section_name, item.subject, item.term, item.school_year]
    .map((value) => value.replace(/[<>:"/\\|?*]/g, '-').trim().slice(0, 36)).join('-');
  xlsx.writeFile(workbook, 'كشف-درجات-' + filename + '.xlsx', { compression: true });
}


function toppersFilename(item) {
  return 'الأوائل-' + [item.section_name, item.term, item.school_year]
    .map((value) => value.replace(/[<>:"/\|?*]/g, '-').trim().slice(0, 36)).join('-');
}

function trackingFilename(item) {
  return 'متابعة-الرصد-' + [item.section_name, item.subject, item.term, item.school_year]
    .map((value) => value.replace(/[<>:"/\|?*]/g, '-').trim().slice(0, 36)).join('-');
}

function downloadGradePdf(Pdf, report) {
  const { item, grade, rows, kind } = report;
  let { itemHeaders } = report;
  const isTracking = kind === 'tracking';
  if (isTracking) itemHeaders = trackingHeaders.slice(1);
  const isToppers = kind === 'toppers';
  if (isToppers) itemHeaders = ['المركز', 'المعدل', 'المواد المحتسبة'];
  const pdf = new Pdf({ orientation: 'landscape', format: 'a4', unit: 'mm', compress: true });
  const columnsPerPage = 6;
  const rowsPerPage = 23;
  const pages = Math.ceil(itemHeaders.length / columnsPerPage) * Math.ceil(rows.length / rowsPerPage);
  let page = 0;
  const title = isTracking ? 'تقرير متابعة الرصد' : isToppers ? 'تقرير أوائل الطلاب' : 'كشف درجات الطلاب';
  pdf.setProperties({ title });

  for (let column = 0; column < itemHeaders.length; column += columnsPerPage) {
    const columns = itemHeaders.slice(column, column + columnsPerPage);
    const widths = isTracking ? [315, 295, 115, 115, 200] : isToppers ? [420, 180, 220, 220] : [270, ...Array(columns.length).fill(620 / columns.length), 150];
    for (let offset = 0; offset < rows.length; offset += rowsPerPage) {
      const canvas = document.createElement('canvas');
      canvas.width = 2240;
      canvas.height = 1584;
      const ctx = canvas.getContext('2d');
      ctx.scale(2, 2);
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, 1120, 792);
      ctx.textBaseline = 'middle';

      function text(value, x, y, size, align, width, bold = false) {
        ctx.direction = align === 'center' ? 'ltr' : 'rtl';
        ctx.textAlign = align;
        ctx.font = (bold ? 'bold ' : '') + size + 'px Tahoma, Arial, sans-serif';
        ctx.fillStyle = '#202b35';
        ctx.fillText(String(value ?? '—'), x, y, width);
      }

      text('مركز فرسان الغد التعليمي', 1080, 37, 17, 'right', 1040);
      text(title, 1080, 68, 24, 'right', 1040, true);
      text((isToppers ? [grade, item.section_name] : [grade, item.section_name, item.subject]).join(' · '), 1080, 100, 17, 'right', 1040);
      text([item.school_year, item.term].join(' · '), 1080, 124, 16, 'right', 1040);
      text(isTracking ? 'الحالة بحسب عدد درجات الطلاب النشطين المرصودة لكل بند.' : isToppers ? 'المعدل هو متوسط نسب المواد التي بدأ رصدها.' : 'المجموع يضم البنود المرصودة فقط. الشرطة تعني أن الدرجة لم تُرصد.', 1080, 148, 14, 'right', 1040);
      text((page + 1) + ' / ' + pages, 65, 760, 14, 'center', 80);

      const data = [[isTracking ? 'المعلم' : 'الطالب', ...columns, ...(isTracking || isToppers ? [] : ['المجموع المسجّل'])], ...rows.slice(offset, offset + rowsPerPage).map((row) => {
        if (isTracking) return row;
        if (isToppers) return [row[0], row[1], row[2].toFixed(2) + '%', row[3]];
        const maximum = row.at(-1);
        return [row[0], ...row.slice(1 + column, 1 + column + columns.length),
          maximum === null ? null : row.at(-2) + ' / ' + maximum];
      })];
      for (const [index, values] of data.entries()) {
        let right = 1080;
        const y = 173 + index * 24;
        for (const [cell, value] of values.entries()) {
          const width = widths[cell];
          const left = right - width;
          ctx.fillStyle = index === 0 ? '#edf3f6' : index % 2 ? '#fff' : '#f8fafb';
          ctx.fillRect(left, y, width, 24);
          ctx.strokeStyle = '#aeb8c1';
          ctx.strokeRect(left, y, width, 24);
          const alignedRight = cell === 0 || index === 0;
          text(value, alignedRight ? right - 8 : left + width / 2, y + 12, 14,
            alignedRight ? 'right' : 'center', width - 16, index === 0 || cell === 0);
          right = left;
        }
      }

      if (page++) pdf.addPage();
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 297, 210);
    }
  }
  const filename = [item.section_name, item.subject, item.term, item.school_year]
    .map((value) => value.replace(/[<>:"/\\|?*]/g, '-').trim().slice(0, 36)).join('-');
  pdf.save((isTracking ? trackingFilename(item) : isToppers ? toppersFilename(item) : 'كشف-درجات-' + filename) + '.pdf');
}


function rankGradeToppers(roster, items, scores) {
  const members = new Set(roster.map((student) => student.id));
  const byItem = new Map();
  for (const score of scores) {
    if (!members.has(score.student_id) || score.score === null) continue;
    if (!byItem.has(score.item_id)) byItem.set(score.item_id, new Map());
    byItem.get(score.item_id).set(score.student_id, Number(score.score));
  }
  const subjects = new Map();
  for (const item of items) {
    if (!byItem.has(item.id)) continue;
    if (!subjects.has(item.subject)) subjects.set(item.subject, { maximum: 0, scores: new Map() });
    const subject = subjects.get(item.subject);
    subject.maximum += Number(item.max_score);
    for (const [id, value] of byItem.get(item.id)) {
      subject.scores.set(id, (subject.scores.get(id) ?? 0) + value);
    }
  }
  if (!subjects.size) return [];
  const rows = roster.map((student) => {
    let sum = 0;
    for (const subject of subjects.values()) sum += (subject.scores.get(student.id) ?? 0) / subject.maximum;
    return { name: student.full_name, average: Math.round(sum * 10000 / subjects.size) / 100, subjects: subjects.size };
  });
  rows.sort((a, b) => b.average - a.average || a.name.localeCompare(b.name, 'ar'));
  let rank = 0;
  return rows.flatMap((row, index) => {
    if (!index || row.average !== rows[index - 1].average) rank = index + 1;
    return rank <= 3 ? [{ ...row, rank }] : [];
  });
}





