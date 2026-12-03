const key = 'forsan:structure-preview';
const seed = {
  stages: [{ id: 'basic', name: 'الأساسية' }, { id: 'secondary', name: 'الثانوية' }],
  grades: [{ id: 'grade7', name: 'السابع', stage: 'basic' }, { id: 'tawjihi', name: 'التوجيهي', stage: 'secondary' }],
  sections: [{ id: '7a', name: 'أ', grade: 'grade7', room: 'r1', mentor: 'معلّم تجريبي ١', capacity: '25' }],
  rooms: [{ id: 'r1', name: 'قاعة ١', capacity: '30' }, { id: 'r2', name: 'قاعة ٢', capacity: '26' }],
};

const schemas = {
  stages: { title: 'المراحل', fields: { name: 'اسم المرحلة' } },
  grades: { title: 'الصفوف', fields: { stage: 'المرحلة', name: 'اسم الصف' }, group: 'stage' },
  sections: { title: 'الشعب', fields: { grade: 'الصف', name: 'اسم الشعبة', room: 'القاعة', capacity: 'السعة', mentor: 'مربّي الشعبة' }, group: 'grade' },
  rooms: { title: 'القاعات', fields: { name: 'اسم القاعة', capacity: 'السعة' } },
};
const relations = { stage: 'stages', grade: 'grades', room: 'rooms' };
const byId = (id) => document.getElementById(id);
const form = byId('structure-form');
const fields = byId('structure-fields');
const list = byId('structure-list');
const status = byId('structure-status');
const cancel = byId('structure-cancel');
const tabs = [...document.querySelectorAll('[data-structure]')];
const read = () => JSON.parse(localStorage.getItem(key) ?? 'null') ?? seed;
const save = (data) => localStorage.setItem(key, JSON.stringify(data));
let view = 'stages';
let editing = '';

function append(parent, tag, value = '') {
  const node = document.createElement(tag);
  node.textContent = value;
  parent.append(node);
  return node;
}

function relatedName(data, field, id) {
  const row = data[relations[field]].find((item) => item.id === id);
  if (!row) return '—';
  if (field === 'grade') return row.name + ' · ' + relatedName(data, 'stage', row.stage);
  return row.name;
}

function render(message = '') {
  const data = read();
  const schema = schemas[view];
  const current = data[view].find((item) => item.id === editing);
  const columns = Object.entries(schema.fields);
  for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.structure === view));
  byId('structure-title').textContent = schema.title;
  byId('structure-save').textContent = current ? 'حفظ التعديل' : 'إضافة';
  cancel.hidden = !current;
  fields.replaceChildren();
  for (const [field, label] of columns) {
    const wrapper = append(fields, 'label', label);
    if (relations[field]) {
      const control = append(wrapper, 'select');
      control.name = field;
      control.required = field !== 'room';
      control.append(new Option(field === 'room' ? 'دون قاعة' : 'اختر', ''));
      for (const item of data[relations[field]]) control.append(new Option(relatedName(data, field, item.id), item.id));
      control.value = current?.[field] ?? '';
    } else {
      const control = append(wrapper, 'input');
      control.name = field;
      control.value = current?.[field] ?? '';
      control.required = field !== 'mentor';
      control.maxLength = 100;
      if (field === 'capacity') {
        control.type = 'number';
        control.min = '1';
        control.step = '1';
      }
    }
  }

  status.textContent = message || 'عدد السجلات: ' + data[view].length;
  list.replaceChildren();
  if (!data[view].length) {
    append(list, 'p', 'لا توجد سجلات بعد.');
    return;
  }
  const table = append(list, 'table');
  const heading = table.createTHead().insertRow();
  for (const label of [...Object.values(schema.fields), 'الإجراءات']) append(heading, 'th', label).scope = 'col';
  const body = table.createTBody();
  for (const item of data[view]) {
    const row = body.insertRow();
    for (const [field] of columns) {
      append(row, 'td', relations[field] ? relatedName(data, field, item[field]) : item[field] || '—');
    }
    const actions = row.insertCell();
    const edit = append(actions, 'button', 'تعديل');
    edit.type = 'button';
    edit.setAttribute('aria-label', 'تعديل ' + item.name);
    edit.addEventListener('click', () => {
      editing = item.id;
      render();
      fields.querySelector('input, select').focus();
    });
    const remove = append(actions, 'button', 'إزالة');
    remove.type = 'button';
    remove.setAttribute('aria-label', 'إزالة ' + item.name);
    remove.addEventListener('click', () => removeRecord(item.id));
  }
}

function removeRecord(id) {
  const data = read();
  const dependency = Object.entries(relations).find(([, group]) => view === group);
  if (dependency && Object.values(data).some((records) => records.some((record) => record[dependency[0]] === id))) {
    status.textContent = 'هذا السجل مرتبط بسجلات أخرى. عدّل الروابط قبل إزالته.';
    return;
  }
  data[view] = data[view].filter((record) => record.id !== id);
  if (editing === id) editing = '';
  save(data);
  render('تمت إزالة السجل التجريبي.');
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const data = read();
  const value = Object.fromEntries([...new FormData(form)].map(([field, text]) => [field, text.trim()]));
  const group = schemas[view].group;
  if (!value.name || data[view].some((item) => item.id !== editing && item.name === value.name && (!group || item[group] === value[group]))) {
    status.textContent = 'أدخل اسمًا غير مكرر ضمن هذا القسم.';
    return;
  }
  for (const [field, related] of Object.entries(relations)) {
    if (value[field] && !data[related].some((item) => item.id === value[field])) {
      render('تغيّر أحد السجلات المرتبطة. اختره مرة أخرى.');
      return;
    }
  }
  if (view === 'sections' && value.room && Number(value.capacity) > Number(data.rooms.find((room) => room.id === value.room).capacity)) {
    status.textContent = 'سعة الشعبة أكبر من سعة القاعة المختارة.';
    return;
  }
  if (view === 'rooms' && editing && data.sections.some((section) => section.room === editing && Number(section.capacity) > Number(value.capacity))) {
    status.textContent = 'السعة الجديدة أقل من سعة إحدى الشعب المرتبطة بالقاعة.';
    return;
  }
  if (editing && !data[view].some((item) => item.id === editing)) {
    editing = '';
    render('تغيّر السجل في تبويب آخر. اختر السجل مرة أخرى.');
    return;
  }
  const record = { id: editing || crypto.randomUUID(), ...value };
  data[view] = editing ? data[view].map((item) => item.id === editing ? record : item) : [...data[view], record];
  save(data);
  editing = '';
  render('تم حفظ السجل التجريبي.');
});

for (const tab of tabs) {
  tab.addEventListener('click', () => {
    view = tab.dataset.structure;
    editing = '';
    render();
  });
}
cancel.addEventListener('click', () => {
  editing = '';
  render();
});
render();
