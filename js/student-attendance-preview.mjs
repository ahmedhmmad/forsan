import { readStudentDirectory } from './directory-preview.mjs';

const storageKey = 'forsan:student-attendance-preview:v1';
const initialDay = '2026-12-03';
const sample = [
  { day: initialDay, section: 'السابع (أ)', studentId: 's1', name: 'طالب تجريبي ١', state: 'غائب' },
  { day: initialDay, section: 'الثامن (أ)', studentId: 's2', name: 'طالبة تجريبية ٢', state: 'حاضر' },
];
const states = ['حاضر', 'غائب', 'مأذون'];
const byId = (id) => document.getElementById(id);
const read = () => JSON.parse(localStorage.getItem(storageKey) ?? 'null') ?? sample;
const gradeOf = (section) => section.split(' (')[0];

function cairoToday() {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts();
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return [values.year, values.month, values.day].join('-');
}

function put(parent, tag, text = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}

function table(id, headers) {
  const container = byId(id);
  container.replaceChildren();
  const grid = put(container, 'table');
  const row = grid.createTHead().insertRow();
  for (const title of headers) put(row, 'th', title).scope = 'col';
  return grid.createTBody();
}

function addRow(body, values) {
  const row = body.insertRow();
  for (const value of values) put(row, 'td', value);
  return row;
}

function choices(field, values, allLabel) {
  const previous = field.value;
  field.replaceChildren(...(allLabel ? [new Option(allLabel, '')] : []), ...values.map((value) => new Option(value, value)));
  if (values.includes(previous) || (allLabel && previous === '')) field.value = previous;
}

function scope(form, includeAll) {
  const { grade, section } = form.elements;
  const sections = [...new Set([...readStudentDirectory().map((student) => student.section), ...read().map((entry) => entry.section)])];
  choices(grade, [...new Set(sections.map(gradeOf))], includeAll ? 'كل الصفوف' : '');
  choices(section, sections.filter((item) => !grade.value || gradeOf(item) === grade.value), includeAll ? 'كل الشعب' : '');
}

function counts(entries) {
  return states.map((state) => entries.filter((entry) => entry.state === state).length);
}

function groupBy(entries, group) {
  const groups = new Map();
  for (const entry of entries) {
    const key = group(entry);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }
  return [...groups.values()];
}

function showAttendance() {
  const form = byId('student-attendance-form');
  const report = byId('student-report-form');
  const { grade, section, day } = form.elements;
  const { from, to } = report.elements;
  const status = byId('student-attendance-status');
  let editors = [];
  day.value = cairoToday();
  from.value = initialDay < day.value ? initialDay : day.value;
  to.value = day.value;

  function renderDay() {
    scope(form, false);
    const entries = read().filter((entry) => entry.day === day.value && entry.section === section.value);
    const recorded = new Map(entries.map((entry) => [entry.studentId, entry]));
    const students = new Map(entries.map((entry) => [entry.studentId, { id: entry.studentId, name: entry.name }]));
    for (const student of readStudentDirectory()) {
      if (student.section === section.value && student.status === 'منتظم') students.set(student.id, student);
    }
    const body = table('student-daily-list', ['الطالب', 'حالة الحضور']);
    editors = [];
    for (const student of students.values()) {
      const row = addRow(body, [student.name]);
      const input = put(row.insertCell(), 'select');
      input.setAttribute('aria-label', 'حضور ' + student.name);
      choices(input, states, 'غير مسجّل');
      input.value = recorded.get(student.id)?.state ?? '';
      editors.push({ student, input });
    }
    form.querySelector('button[type="submit"]').disabled = !editors.length;
    status.textContent = editors.length ? 'عدد الطلاب في الكشف: ' + editors.length : 'لا يوجد طلاب منتظمون أو سجلات سابقة لهذه الشعبة.';
  }

  function renderReports() {
    const filter = report.elements;
    const reportStatus = byId('student-report-status');
    const summaries = table('student-section-summary', ['الصف', 'الشعبة', ...states, 'نسبة الحضور', 'نسبة الغياب']);
    const students = table('student-individual-summary', ['الطالب', 'الصف', 'الشعبة', ...states]);
    const absences = table('student-absence-report', ['التاريخ', 'الصف', 'الشعبة', 'الطالب']);
    if (!from.value || !to.value || from.value > to.value) {
      reportStatus.textContent = 'اختر مدة صحيحة.';
      return;
    }
    const selected = read().filter((entry) => entry.day >= from.value && entry.day <= to.value &&
      (!filter.grade.value || gradeOf(entry.section) === filter.grade.value) &&
      (!filter.section.value || entry.section === filter.section.value));
    const percentage = (part, total) => new Intl.NumberFormat('ar-EG', { style: 'percent', maximumFractionDigits: 1 }).format(part / total);
    for (const group of groupBy(selected, (entry) => entry.section)) {
      const { section } = group[0];
      const totals = counts(group);
      addRow(summaries, [gradeOf(section), section, ...totals, percentage(totals[0], group.length), percentage(totals[1], group.length)]);
    }
    for (const group of groupBy(selected, (entry) => JSON.stringify([entry.studentId, entry.section]))) {
      const { name, section } = group[0];
      addRow(students, [name, gradeOf(section), section, ...counts(group)]);
    }
    const absent = selected.filter((entry) => entry.state === 'غائب').sort((a, b) => a.day.localeCompare(b.day));
    for (const entry of absent) addRow(absences, [entry.day, gradeOf(entry.section), entry.section, entry.name]);
    reportStatus.textContent = selected.length
      ? 'حالات مسجّلة: ' + selected.length + ' · حالات غياب: ' + absent.length + ' · النسب من الحالات المسجّلة.'
      : 'لا توجد سجلات حضور ضمن الفلاتر المحددة.';
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const current = read();
    const editedIds = new Set(editors.map(({ student }) => student.id));
    const remaining = current.filter((entry) => !(entry.day === day.value && editedIds.has(entry.studentId) &&
      (entry.section === section.value || editors.some(({ student, input }) => student.id === entry.studentId && input.value))));
    const updated = editors.filter(({ input }) => input.value).map(({ student, input }) => ({
      day: day.value, section: section.value, studentId: student.id, name: student.name, state: input.value,
    }));
    localStorage.setItem(storageKey, JSON.stringify([...remaining, ...updated]));
    status.textContent = 'تم حفظ كشف ' + section.value + ' بتاريخ ' + day.value + '.';
    renderReports();
  });
  for (const field of [grade, section, day]) field.addEventListener('change', renderDay);
  report.elements.grade.addEventListener('change', () => scope(report, true));
  report.addEventListener('submit', (event) => { event.preventDefault(); renderReports(); });
  scope(report, true);
  renderDay();
  renderReports();
}

function showCard() {
  const entries = read().filter((entry) => entry.day === cairoToday());
  byId('student-absence-count').textContent = entries.length ? counts(entries)[1] : '—';
  byId('student-absence-caption').textContent = entries.length
    ? 'من ' + entries.length + ' حالة حضور مسجّلة اليوم'
    : 'لم يُسجّل الحضور اليوم في المعاينة';
}

if (byId('student-attendance-form')) showAttendance();
else if (byId('student-absence-count')) {
  showCard();
  window.addEventListener('storage', (event) => { if (event.key === storageKey) showCard(); });
}
