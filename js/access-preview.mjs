const storageKey = 'forsan:access-preview';
const screens = { students: 'الطلاب', attendance: 'الحضور', grades: 'الدرجات', archive: 'الأرشيف' };
const levels = { none: 'دون وصول', read: 'عرض', edit: 'عرض وتعديل' };
const accounts = { registrar: 'مسجّل تجريبي', supervisor: 'مشرف تجريبي', teacher: 'معلّم تجريبي' };
const defaults = {
  registrar: { students: 'edit', attendance: 'read' },
  supervisor: { students: 'read', attendance: 'edit', archive: 'read' },
  teacher: { grades: 'edit' },
};
const byId = (id) => document.getElementById(id);
const status = byId('access-status');
const read = () => JSON.parse(localStorage.getItem(storageKey) ?? 'null') ?? { access: defaults, log: [] };

function showAccess() {
  const account = byId('access-account');
  const fields = byId('access-fields');
  const form = byId('access-form');
  function render() {
    fields.replaceChildren();
    const selected = read().access[account.value];
    for (const [key, name] of Object.entries(screens)) {
      const label = document.createElement('label');
      const control = document.createElement('select');
      control.name = key;
      for (const [value, title] of Object.entries(levels)) control.add(new Option(title, value));
      control.value = selected[key] ?? 'none';
      label.append(name, control);
      fields.append(label);
    }
    status.textContent = '';
  }
  account.addEventListener('change', render);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = read();
    const before = data.access[account.value];
    const next = Object.fromEntries(new FormData(form));
    const changed = Object.entries(next).filter(([key, value]) => (before[key] ?? 'none') !== value);
    if (!changed.length) {
      status.textContent = 'لا توجد تغييرات لحفظها.';
      return;
    }
    const date = new Date().toISOString();
    const entries = changed.map(([key, value]) => ({
      date, account: account.value, screen: key, before: before[key] ?? 'none', after: value,
    }));
    data.access[account.value] = next;
    localStorage.setItem(storageKey, JSON.stringify({ access: data.access, log: [...entries, ...data.log] }));
    status.textContent = 'تم الحفظ وإضافة التغييرات إلى سجل التدقيق التجريبي.';
  });
  render();
}

function showAudit() {
  const search = byId('audit-search');
  const body = byId('audit-rows');
  function render() {
    const query = search.value.trim().toLocaleLowerCase();
    body.replaceChildren();
    let count = 0;
    for (const entry of read().log) {
      const cells = [new Date(entry.date).toLocaleString('ar'), accounts[entry.account], screens[entry.screen], levels[entry.before], levels[entry.after]];
      if (!cells.some((text) => text.toLocaleLowerCase().includes(query))) continue;
      const row = body.insertRow();
      for (const text of cells) row.insertCell().textContent = text;
      count++;
    }
    status.textContent = count ? 'عدد التغييرات المعروضة: ' + count : 'لا توجد تغييرات مطابقة.';
  }
  search.addEventListener('input', render);
  window.addEventListener('storage', (event) => {
    if (event.key === storageKey) render();
  });
  render();
}

if (document.body.dataset.preview === 'permissions-preview') showAccess();
else showAudit();
