import { assignments, sections, subjects, terms, students, storagePrefix, readScope, saveScope, scopeKey } from './exam-preview-data.mjs';

const isTeacher = document.body.dataset.examRole === 'teacher';
const filters = document.querySelector('#exam-filters');
const fields = filters.elements;
const workspace = document.querySelector('#exam-workspace');
const panel = document.querySelector('#exam-panel');
const heading = document.querySelector('#exam-panel-title');
const actions = document.querySelector('#exam-actions');
const status = document.querySelector('#exam-status');
const modes = [...document.querySelectorAll('[data-exam-mode]')];
const titles = { setup: 'توزيع الدرجات على بنود الاختبار', admin: 'كشف الرصد في الإدارة', teacher: 'كشف الرصد للمعلم' };
let mode = isTeacher ? 'teacher' : new URLSearchParams(location.search).get('view') === 'admin' ? 'admin' : 'setup';
let collect;

function add(parent, tag, text = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}

function fill(select, entries) {
  const previous = select.value;
  select.replaceChildren(...entries.map(([value, title]) => new Option(title, value)));
  if (entries.some(([value]) => value === previous)) select.value = previous;
}

function selectScope() {
  const available = sections.filter((section) => !isTeacher || assignments.some((item) => item.section === section.id));
  fill(fields.grade, [...new Set(available.map((section) => section.grade))].map((grade) => [grade, grade]));
  fill(fields.section, available.filter((section) => section.grade === fields.grade.value)
    .map((section) => [section.id, section.name]));
  const sectionAssignments = assignments.filter((item) => item.section === fields.section.value);
  const subjectOptions = isTeacher ? [...new Set(sectionAssignments.map((item) => item.subject))] : subjects;
  fill(fields.subject, subjectOptions.map((value) => [value, value]));
  const termOptions = isTeacher
    ? [...new Set(sectionAssignments.filter((item) => item.subject === fields.subject.value).map((item) => item.term))]
    : terms;
  fill(fields.term, termOptions.map((value) => [value, value]));
}

function planKey() {
  return scopeKey(fields.section.value, fields.subject.value, fields.term.value);
}



function table(headers) {
  const wrapper = add(panel, 'div');
  wrapper.className = 'admin-table';
  const grid = add(wrapper, 'table');
  for (const title of headers) add(addHeader(grid), 'th', title).scope = 'col';
  return add(grid, 'tbody');
}

function addHeader(grid) {
  const head = grid.tHead ?? grid.createTHead();
  return head.rows[0] ?? head.insertRow();
}

function numberInput(cell, label, value, min, max) {
  const input = add(cell, 'input');
  input.type = 'number';
  input.dir = 'ltr';
  input.min = String(min);
  if (max !== undefined) input.max = String(max);
  input.step = '0.01';
  input.value = value ?? '';
  input.setAttribute('aria-label', label);
  return input;
}

function button(label, type = 'button') {
  const control = add(actions, 'button', label);
  control.type = type;
  return control;
}

const sum = (values) => values.reduce((total, value) => total + Math.round(value * 100), 0) / 100;

function renderSetup(key, plan, entered) {
  const body = table(['بند الاختبار', 'الدرجة العظمى', 'الإجراء']);
  const total = add(panel, 'p');
  total.className = 'exam-total';
  const editors = new Map();
  function showTotal() {
    total.textContent = 'المجموع: ' + sum([...editors.values()].map(({ max }) => Number(max.value))) + ' درجة';
  }

  function addItem(item) {
    const row = add(body, 'tr');
    const name = add(add(row, 'td'), 'input');
    name.required = true;
    name.maxLength = 100;
    name.value = item.name;
    name.setAttribute('aria-label', 'اسم بند الاختبار');
    const recorded = [...entered.values()].filter((marks) => marks.has(item.id));
    const minimum = Math.max(0.01, ...recorded.map((marks) => marks.get(item.id)));
    const max = numberInput(add(row, 'td'), 'الدرجة العظمى', item.max, minimum);
    max.required = true;
    max.addEventListener('input', showTotal);
    const remove = add(add(row, 'td'), 'button', 'إزالة');
    remove.type = 'button';
    remove.disabled = recorded.length > 0;
    remove.addEventListener('click', () => {
      editors.delete(item.id);
      row.remove();
      showTotal();
    });
    editors.set(item.id, { name, max });
    return name;
  }

  plan.forEach(addItem);
  showTotal();
  button('إضافة بند').addEventListener('click', () => {
    addItem({ id: crypto.randomUUID(), name: '', max: 10 }).focus();
    showTotal();
  });
  button('اعتماد التوزيع في المعاينة', 'submit');
  collect = () => {
    const updated = [...editors].map(([id, { name, max }]) => ({ id, name: name.value.trim(), max: Number(max.value) }));
    if (!updated.length || updated.some((item) => !item.name)) return 'أضف بندًا واحدًا على الأقل وأكمل أسماء البنود.';
    if (new Set(updated.map((item) => item.name)).size !== updated.length) return 'استخدم اسمًا مختلفًا لكل بند.';
    const latest = readScope(key);
    const limits = new Map(updated.map((item) => [item.id, item.max]));
    if ([...latest.scores.values()].some((marks) => [...marks].some(([id, mark]) => !limits.has(id) || limits.get(id) < mark))) {
      return 'راجع التوزيع. توجد درجات محفوظة تتعارض مع التعديل.';
    }
    saveScope(key, updated, latest.scores);
    return 'تم اعتماد التوزيع في المعاينة. المجموع ' + sum(updated.map((item) => item.max)) + ' درجة.';
  };
}

function renderMarks(key, plan, entered) {
  const maximum = sum(plan.map((item) => item.max));
  const body = table(['الطالب', ...plan.map((item) => item.name + ' / ' + item.max), 'المجموع المرصود']);
  const editors = new Map();
  for (const student of students) {
    const row = add(body, 'tr');
    add(row, 'th', student).scope = 'row';
    const inputs = plan.map((item) => numberInput(add(row, 'td'), student + ' — ' + item.name,
      entered.get(student)?.get(item.id), 0, item.max));
    const total = add(row, 'td');
    total.dir = 'ltr';
    function update() {
      const marked = inputs.map((input, index) => ({ input, max: plan[index].max }))
        .filter(({ input }) => input.value !== '' && input.validity.valid);
      total.textContent = marked.length
        ? sum(marked.map(({ input }) => Number(input.value))) + ' / ' + sum(marked.map(({ max }) => max))
        : '—';
    }
    inputs.forEach((input) => input.addEventListener('input', update));
    update();
    editors.set(student, inputs);
  }
  add(panel, 'p', 'الدرجة العظمى لجميع البنود: ' + maximum + '. الخانة الفارغة تعني أن الدرجة لم تُرصد.');
  button('حفظ الدرجات في المعاينة', 'submit');
  collect = () => {
    const latest = readScope(key);
    if (JSON.stringify(latest.plan) !== JSON.stringify(plan)) {
      return 'تغيّر توزيع الدرجات. حدّث الصفحة لعرض البنود الجديدة قبل الحفظ.';
    }
    for (const [student, inputs] of editors) {
      const marks = latest.scores.get(student) ?? new Map();
      inputs.forEach((input, index) => {
        const id = plan[index].id;
        const value = input.value === '' ? undefined : Number(input.value);
        if (value === entered.get(student)?.get(id)) return;
        if (value === undefined) marks.delete(id);
        else marks.set(id, value);
      });
      latest.scores.set(student, marks);
    }
    saveScope(key, plan, latest.scores);
    return 'حُفظت الدرجات التجريبية في هذا المتصفح.';
  };
}

function render() {
  editing = false;
  heading.textContent = titles[mode];
  panel.replaceChildren();
  actions.replaceChildren();
  status.textContent = '';
  for (const button of modes) button.setAttribute('aria-pressed', String(button.dataset.examMode === mode));
  const key = planKey();
  const { plan, scores } = readScope(key);
  if (mode === 'setup') renderSetup(key, plan, scores);
  else renderMarks(key, plan, scores);
}

for (const button of modes) {
  button.addEventListener('click', () => {
    mode = button.dataset.examMode;
    selectScope();
    render();
  });
}
filters.addEventListener('change', () => { selectScope(); render(); });
workspace.addEventListener('submit', (event) => {
  event.preventDefault();
  const message = collect();
  if (message.startsWith('حُفظت') || message.startsWith('تم اعتماد')) render();
  status.textContent = message;
});
let editing = false;
workspace.addEventListener('input', () => { editing = true; });
workspace.addEventListener('click', (event) => {
  if (mode === 'setup' && event.target.closest('button[type="button"]')) editing = true;
});
window.addEventListener('storage', (event) => {
  if (event.key === storagePrefix + planKey() && !editing) render();
});
selectScope();
render();
