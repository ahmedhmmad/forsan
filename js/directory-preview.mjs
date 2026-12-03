const key = 'forsan:directory-preview:v1';
const sample = {
  students: [
    { id: 's1', code: 'ST-101', name: 'طالب تجريبي ١', section: 'السابع (أ)', status: 'منتظم' },
    { id: 's2', code: 'ST-102', name: 'طالبة تجريبية ٢', section: 'الثامن (أ)', status: 'منتظم' },
    { id: 's3', code: 'ST-103', name: 'طالب تجريبي ٣', section: 'التوجيهي (أ)', status: 'بانتظار الاعتماد' },
  ],
  teachers: [
    { id: 't1', code: 'TR-101', name: 'معلّم تجريبي ١', subject: 'الرياضيات', section: 'السابع (أ)', status: 'على رأس العمل' },
    { id: 't2', code: 'TR-102', name: 'معلّمة تجريبية ٢', subject: 'العلوم', section: 'الثامن (أ)', status: 'على رأس العمل' },
  ],
  attendance: {
    '2026-12-03': {
      t1: { state: 'حاضر', note: '' },
      t2: { state: 'متأخر', note: 'تأخر ١٠ دقائق.' },
      'staff-1': { state: 'إجازة', note: '' },
    },
  },
};
const otherStaff = [{ id: 'staff-1', name: 'موظف تجريبي ١', role: 'الإدارة' }];
const sections = ['السابع (أ)', 'الثامن (أ)', 'التوجيهي (أ)'];
const states = ['حاضر', 'غائب', 'متأخر', 'إجازة'];
const schema = {
  students: { code: 'رمز الطالب', name: 'اسم الطالب', section: 'الشعبة', status: 'حالة القيد' },
  teachers: { code: 'رمز المعلّم', name: 'اسم المعلّم', subject: 'المادة', section: 'الشعبة', status: 'حالة العمل' },
};
const recordStates = { students: ['منتظم', 'بانتظار الاعتماد', 'موقوف'], teachers: ['على رأس العمل', 'متوقف'] };
const byId = (id) => document.getElementById(id);
const read = () => JSON.parse(localStorage.getItem(key) ?? 'null') ?? structuredClone(sample);
const save = (data) => localStorage.setItem(key, JSON.stringify(data));

function put(parent, tag, text = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}

function table(container, headers) {
  container.replaceChildren();
  const grid = put(container, 'table');
  const row = grid.createTHead().insertRow();
  for (const label of headers) put(row, 'th', label).scope = 'col';
  return grid.createTBody();
}

function options(select, values, placeholder = '') {
  if (placeholder) select.add(new Option(placeholder, ''));
  for (const value of values) select.add(new Option(value, value));
}

function showDirectory(kind) {
  const form = byId('directory-form');
  const fields = byId('directory-fields');
  const status = byId('directory-status');
  const filter = byId('directory-filter');
  const search = byId('directory-search');
  const cancel = byId('directory-cancel');
  const columns = Object.entries(schema[kind]);
  let editing = '';
  options(filter, sections, 'كل الشعب');

  for (const [name, title] of columns) {
    const label = put(fields, 'label', title);
    const choices = name === 'section' ? sections : name === 'status' ? recordStates[kind] : null;
    const input = put(label, choices ? 'select' : 'input');
    input.name = name;
    input.required = true;
    if (choices) options(input, choices, 'اختر');
    else input.maxLength = 100;
  }

  function render(message = '') {
    const data = read();
    const query = search.value.trim().toLocaleLowerCase();
    const matches = data[kind].filter((record) => (!filter.value || record.section === filter.value) &&
      columns.some(([field]) => record[field].toLocaleLowerCase().includes(query)));
    const grid = table(byId('directory-list'), [...Object.values(schema[kind]), 'الإجراء']);
    for (const record of matches) {
      const row = grid.insertRow();
      for (const [field] of columns) put(row, 'td', record[field]);
      const button = put(row.insertCell(), 'button', 'تعديل');
      button.type = 'button';
      button.setAttribute('aria-label', 'تعديل ' + record.name);
      button.addEventListener('click', () => {
        editing = record.id;
        for (const [field] of columns) form.elements.namedItem(field).value = record[field];
        cancel.hidden = false;
        byId('directory-save').textContent = 'حفظ التعديل';
        form.elements.namedItem('name').focus();
        status.textContent = 'تعديل سجل ' + record.name;
      });
    }
    status.textContent = message || (matches.length ? 'السجلات المعروضة: ' + matches.length : 'لا توجد سجلات مطابقة.');
  }

  function reset() {
    editing = '';
    form.reset();
    cancel.hidden = true;
    byId('directory-save').textContent = 'إضافة سجل';
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const fields = Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, value.trim()]));
    const data = read();
    fields.code = fields.code.toUpperCase();
    if (Object.values(fields).some((value) => !value)) {
      status.textContent = 'أكمل الحقول المطلوبة.';
      return;
    }
    if (data[kind].some((record) => record.id !== editing && record.code === fields.code)) {
      status.textContent = 'الرمز مستخدم لسجل آخر.';
      return;
    }
    if (editing && !data[kind].some((record) => record.id === editing)) {
      reset();
      render('تغيّر السجل. اختره من القائمة وأعد المحاولة.');
      return;
    }
    const record = { id: editing || crypto.randomUUID(), ...fields };
    data[kind] = editing ? data[kind].map((item) => item.id === editing ? record : item) : [...data[kind], record];
    save(data);
    reset();
    filter.value = '';
    search.value = '';
    render('تم حفظ السجل التجريبي.');
  });
  filter.addEventListener('change', () => render());
  search.addEventListener('input', () => render());
  cancel.addEventListener('click', () => { reset(); render(); });
  render();
}

function roster(data, activeOnly = false) {
  return [
    ...data.teachers.filter((teacher) => !activeOnly || teacher.status === 'على رأس العمل')
      .map(({ id, name }) => ({ id, name, role: 'التدريس' })),
    ...otherStaff,
  ];
}

function showAttendance() {
  const form = byId('attendance-form');
  const day = byId('attendance-day');
  const report = byId('attendance-report');
  const status = byId('attendance-status');
  const editors = new Map();
  const initialDay = '2026-12-03';
  day.value = initialDay;
  report.elements.from.value = initialDay;
  report.elements.to.value = initialDay;

  function renderDay() {
    const data = read();
    const entries = data.attendance[day.value] ?? {};
    const all = roster(data);
    const active = new Set(roster(data, true).map(({ id }) => id));
    const tableBody = table(byId('attendance-list'), ['الموظف', 'الكادر', 'الحالة', 'ملاحظات']);
    editors.clear();
    for (const person of all.filter(({ id }) => active.has(id) || Object.hasOwn(entries, id))) {
      const row = tableBody.insertRow();
      put(row, 'th', person.name).scope = 'row';
      put(row, 'td', person.role);
      const control = put(row.insertCell(), 'select');
      control.setAttribute('aria-label', 'حالة دوام ' + person.name);
      options(control, states, 'غير مسجّل');
      control.value = entries[person.id]?.state ?? '';
      const note = put(row.insertCell(), 'input');
      note.setAttribute('aria-label', 'ملاحظات دوام ' + person.name);
      note.maxLength = 150;
      note.value = entries[person.id]?.note ?? '';
      editors.set(person.id, { control, note });
    }
    status.textContent = '';
  }

  function renderReport() {
    const { from, to } = report.elements;
    const output = byId('attendance-report-list');
    const result = byId('attendance-report-status');
    output.replaceChildren();
    if (!from.value || !to.value || from.value > to.value) {
      result.textContent = 'اختر فترة صحيحة.';
      return;
    }
    const data = read();
    const dates = Object.entries(data.attendance).filter(([date]) => date >= from.value && date <= to.value);
    const grid = table(output, ['الموظف', 'الكادر', ...states, 'إجمالي الأيام المسجّلة']);
    for (const person of roster(data)) {
      const entries = dates.map(([, rows]) => rows[person.id]?.state).filter(Boolean);
      const row = grid.insertRow();
      put(row, 'th', person.name).scope = 'row';
      put(row, 'td', person.role);
      for (const state of states) put(row, 'td', entries.filter((entry) => entry === state).length);
      put(row, 'td', entries.length);
    }
    result.textContent = dates.length ? 'عدد التواريخ التي تضم سجلات دوام: ' + dates.length : 'لا توجد سجلات دوام للفترة المحددة.';
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = read();
    const entries = { ...data.attendance[day.value] };
    for (const [id, { control, note }] of editors) {
      if (control.value) entries[id] = { state: control.value, note: note.value.trim() };
      else delete entries[id];
    }
    if (Object.keys(entries).length) data.attendance[day.value] = entries;
    else delete data.attendance[day.value];
    save(data);
    status.textContent = 'تم حفظ كشف الدوام التجريبي.';
    renderReport();
  });
  report.addEventListener('submit', (event) => { event.preventDefault(); renderReport(); });
  day.addEventListener('change', renderDay);
  renderDay();
  renderReport();
}

function showCounts() {
  const data = read();
  byId('demo-student-count').textContent = data.students.length;
  byId('demo-teacher-count').textContent = data.teachers.length;
  byId('demo-staff-count').textContent = roster(data, true).length;
}

const page = document.body.dataset.preview;
if (page === 'students-preview') showDirectory('students');
else if (page === 'teachers-preview') showDirectory('teachers');
else if (page === 'staff-attendance-preview') showAttendance();
else if (byId('demo-student-count')) {
  showCounts();
  window.addEventListener('storage', (event) => { if (event.key === key) showCounts(); });
}

export function readStudentDirectory() {
  return read().students;
}
