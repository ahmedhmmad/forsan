const templateKey = 'forsan:message-preview:templates';
const logKey = 'forsan:message-preview:log';
const examples = [
  { id: 'absence', title: 'غياب اليوم', body: 'ولي الأمر {ولي_الأمر}، نسجّل غياب {الاسم} من {الشعبة} بتاريخ {التاريخ}. يرجى التواصل مع {الأكاديمية}.' },
  { id: 'repeat', title: 'متابعة تكرار الغياب', body: 'ولي الأمر {ولي_الأمر}، نرجو مراجعة حضور {الاسم} والتواصل مع {الأكاديمية} للمتابعة.' },
  { id: 'announcement', title: 'تنبيه من المركز', body: 'ولي الأمر {ولي_الأمر}، يرجى من {الاسم} إحضار دفتر المتابعة في الحصة القادمة.' },
];
const students = [
  { id: 's1', family: 'f1', parent: 'ولي الأمر التجريبي ١', name: 'أحمد التجريبي', first: 'أحمد', section: 'السابع (أ)' },
  { id: 's2', family: 'f1', parent: 'ولي الأمر التجريبي ١', name: 'سارة التجريبية', first: 'سارة', section: 'الثامن (أ)' },
  { id: 's3', family: 'f2', parent: 'ولي الأمر التجريبي ٢', name: 'عمر التجريبي', first: 'عمر', section: 'السابع (أ)' },
];
const statusLabel = 'محاكاة فقط';
const demoLog = [
  { day: '2026-12-02', title: examples[2].title, parent: students[2].parent, body: 'يرجى من عمر التجريبي إحضار دفتر المتابعة في الحصة القادمة.' },
];
const tokenNames = ['الاسم', 'الاسم_الأول', 'ولي_الأمر', 'الشعبة', 'التاريخ', 'الأكاديمية'];

const byId = (id) => document.getElementById(id);
const read = (key, fallback) => JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback;
const save = (key, value) => localStorage.setItem(key, JSON.stringify(value));

function add(parent, tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  parent.append(node);
  return node;
}

function localDay() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function mergeText(body, family, day) {
  const join = (field) => [...new Set(family.map((student) => student[field]))].join('، ');
  const values = {
    الاسم: join('name'),
    الاسم_الأول: join('first'),
    ولي_الأمر: family[0].parent,
    الشعبة: join('section'),
    التاريخ: day,
    الأكاديمية: 'مركز فرسان الغد التعليمي',
  };
  return body.replace(/\{([^{}]+)\}/g, (token, name) => Object.hasOwn(values, name) ? values[name] : token);
}

function invalidTokens(body) {
  return [...body.matchAll(/\{([^{}]+)\}/g)].some(([, name]) => !tokenNames.includes(name));
}

function showTemplates() {
  const form = byId('template-form');
  const choice = byId('template-choice');
  const { title, body } = form.elements;
  const status = byId('message-status');
  const preview = byId('message-preview');

  function renderPreview() {
    preview.textContent = mergeText(body.value, [students[0]], localDay()) || 'اكتب نص القالب لمعاينته.';
  }

  function loadSelection() {
    const current = read(templateKey, examples).find((item) => item.id === choice.value);
    title.value = current?.title ?? '';
    body.value = current?.body ?? '';
    status.textContent = '';
    renderPreview();
  }

  function fillOptions(id) {
    choice.replaceChildren(new Option('قالب جديد', ''), ...read(templateKey, examples).map((item) => new Option(item.title, item.id)));
    choice.value = id;
    loadSelection();
  }

  for (const name of tokenNames) {
    const button = add(byId('template-tokens'), 'button', '{' + name + '}');
    button.type = 'button';
    button.addEventListener('click', () => {
      body.setRangeText(button.textContent, body.selectionStart, body.selectionEnd, 'end');
      body.focus();
      renderPreview();
    });
  }

  choice.addEventListener('change', loadSelection);
  body.addEventListener('input', renderPreview);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = title.value.trim();
    const text = body.value.trim();
    if (!name || !text || invalidTokens(text)) {
      status.textContent = 'أكمل الاسم والنص واستخدم الحقول المعروضة في الصفحة.';
      return;
    }
    const templates = read(templateKey, examples);
    if (templates.some((item) => item.title === name && item.id !== choice.value)) {
      status.textContent = 'يوجد قالب بهذا الاسم.';
      return;
    }
    const id = choice.value || crypto.randomUUID();
    const updated = { id, title: name, body: text };
    const index = templates.findIndex((item) => item.id === id);
    if (index === -1) templates.push(updated);
    else templates[index] = updated;
    save(templateKey, templates);
    fillOptions(id);
    status.textContent = 'تم حفظ القالب. يمكنك اختياره من صفحة الإشعارات.';
  });
  fillOptions(examples[0].id);
}

function showNotifications() {
  const form = byId('notification-form');
  const { template, section, body } = form.elements;
  const roster = byId('message-recipients');
  const preview = byId('message-preview');
  const results = byId('notification-results');
  const saveButton = byId('notification-save');
  const status = byId('message-status');
  const templates = read(templateKey, examples);
  const selection = new Set();
  let pending = [];
  template.replaceChildren(...templates.map((item) => new Option(item.title, item.id)));

  function invalidate() {
    pending = [];
    saveButton.disabled = true;
    results.hidden = true;
    status.textContent = '';
  }

  function applyTemplate() {
    body.value = templates.find((item) => item.id === template.value).body;
    invalidate();
  }

  function renderRoster() {
    roster.replaceChildren();
    for (const student of students.filter((item) => !section.value || item.section === section.value)) {
      const label = add(roster, 'label', '');
      const checkbox = add(label, 'input', '');
      checkbox.type = 'checkbox';
      checkbox.checked = selection.has(student.id);
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) selection.add(student.id);
        else selection.delete(student.id);
        invalidate();
      });
      label.append(' ' + student.name + ' — ' + student.section);
    }
  }

  byId('notification-preview').addEventListener('click', () => {
    invalidate();
    const selected = students.filter((student) => selection.has(student.id));
    if (!selected.length || !body.value.trim() || invalidTokens(body.value)) {
      status.textContent = 'اختر طالبًا واحدًا على الأقل وأدخل نصًا بحقول معروفة.';
      return;
    }
    const day = localDay();
    const title = templates.find((item) => item.id === template.value).title;
    const families = new Map();
    for (const student of selected) {
      if (!families.has(student.family)) families.set(student.family, []);
      families.get(student.family).push(student);
    }
    pending = [...families.values()].map((family) => ({
      day, title, parent: family[0].parent, body: mergeText(body.value.trim(), family, day),
    }));
    preview.replaceChildren();
    for (const message of pending) {
      const article = add(preview, 'article', '');
      add(article, 'h3', message.parent);
      add(article, 'p', message.body).className = 'message-body';
    }
    results.hidden = false;
    saveButton.disabled = false;
    status.textContent = 'عدد الطلاب: ' + selected.length + ' · عدد الرسائل بعد تجميع الإخوة: ' + pending.length;
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!pending.length) return;
    save(logKey, [...pending, ...read(logKey, demoLog)]);
    invalidate();
    status.textContent = 'تم تسجيل المحاكاة محليًا. ستظهر في سجل الرسائل.';
  });
  template.addEventListener('change', applyTemplate);
  section.addEventListener('change', () => {
    selection.clear();
    renderRoster();
    invalidate();
  });
  body.addEventListener('input', invalidate);
  applyTemplate();
  renderRoster();
}

function showLog() {
  const records = read(logKey, demoLog);
  const grid = byId('message-log');
  const search = byId('message-search');
  const filter = byId('message-filter');
  const from = byId('message-from');
  const to = byId('message-to');
  filter.replaceChildren(new Option('كل القوالب', ''), ...[...new Set(records.map((record) => record.title))].map((title) => new Option(title, title)));
  function render() {
    const query = search.value.trim().toLocaleLowerCase();
    const matches = records.filter((record) =>
      (!filter.value || record.title === filter.value) &&
      (!from.value || record.day >= from.value) &&
      (!to.value || record.day <= to.value) &&
      [record.title, record.parent, record.body].some((value) => value.toLocaleLowerCase().includes(query)));
    grid.replaceChildren();
    for (const record of matches) {
      const row = grid.insertRow();
      for (const text of [record.day, record.title, record.parent, statusLabel, record.body]) add(row, 'td', text);
      row.lastElementChild.className = 'message-body';
    }
    byId('message-status').textContent = matches.length ? 'عدد الرسائل المعروضة: ' + matches.length : 'لا توجد رسائل مطابقة.';
  }
  search.addEventListener('input', render);
  for (const field of [filter, from, to]) field.addEventListener('change', render);
  render();
}

const pages = { 'message-templates': showTemplates, 'parent-notifications': showNotifications, 'message-log': showLog };
pages[document.body.dataset.preview]();
