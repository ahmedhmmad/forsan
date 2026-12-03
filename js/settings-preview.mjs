const defaults = {
  center: {
    name: 'مركز فرسان الغد التعليمي', subtitle: 'الشؤون التعليمية',
    principal: 'مدير تجريبي', supervisor: 'مشرف تجريبي', address: 'عنوان تجريبي',
    contact: 'center@example.test',
  },
  year: {
    name: '2026/2027', start: '2026-09-01', end: '2027-06-30',
    firstStart: '2026-09-01', firstEnd: '2027-01-14',
    secondStart: '2027-02-01', secondEnd: '2027-06-30',
  },
  holidays: [
    { id: 'demo-1', name: 'عطلة تجريبية', start: '2027-01-01', end: '2027-01-01', note: 'مثال لعرض عطلة ليوم واحد.' },
  ],
};
const key = (section) => 'forsan:settings-preview:' + section;
const read = (section) => JSON.parse(localStorage.getItem(key(section)) ?? 'null') ?? defaults[section];
const save = (section, value) => localStorage.setItem(key(section), JSON.stringify(value));
const byId = (id) => document.getElementById(id);
const form = byId('settings-form');
const status = byId('settings-status');
const values = () => Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, value.trim()]));

function fill(data) {
  for (const [name, value] of Object.entries(data)) {
    const field = form.elements.namedItem(name);
    if (field) field.value = value;
  }
}

function showCenter() {
  fill(read('center'));
  function preview() {
    const center = values();
    byId('preview-name').textContent = center.name;
    byId('preview-subtitle').textContent = center.subtitle;
    byId('preview-year').textContent = 'العام الدراسي ' + read('year').name;
    byId('preview-staff').textContent = [center.principal, center.supervisor].filter(Boolean).join(' · ');
    byId('preview-contact').textContent = [center.address, center.contact].filter(Boolean).join(' · ');
  }
  form.addEventListener('input', preview);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const center = values();
    if (!center.name || !center.principal) {
      status.textContent = 'أدخل اسم المركز واسم المدير أو المديرة.';
      return;
    }
    save('center', center);
    status.textContent = 'حُفظت إعدادات المركز في هذا المتصفح.';
  });
  window.addEventListener('storage', (event) => {
    if (event.key === key('year')) preview();
  });
  preview();
}

function showYear() {
  fill(read('year'));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const year = values();
    if (!year.name) {
      status.textContent = 'أدخل اسم العام الدراسي.';
      return;
    }
    if (year.start >= year.end) {
      status.textContent = 'يجب أن تسبق بداية العام نهايته.';
      return;
    }
    if (!(year.start <= year.firstStart && year.firstStart <= year.firstEnd &&
        year.firstEnd < year.secondStart && year.secondStart <= year.secondEnd && year.secondEnd <= year.end)) {
      status.textContent = 'رتّب الفصلين ضمن حدود العام الدراسي مع فصل تواريخ كل منهما.';
      return;
    }
    save('year', year);
    status.textContent = 'حُفظ العام الدراسي. تُعرض العطل حسب المدة المحددة.';
  });
}

function showHolidays() {
  const list = byId('holiday-list');
  const cancel = byId('holiday-cancel');
  const heading = byId('holiday-form-title');
  let editing = '';

  function resetEditor() {
    editing = '';
    form.reset();
    cancel.hidden = true;
    heading.textContent = 'إضافة عطلة';
  }

  function render() {
    const year = read('year');
    const holidays = read('holidays').filter((holiday) => holiday.start >= year.start && holiday.end <= year.end)
      .sort((first, second) => first.start.localeCompare(second.start));
    byId('holiday-year').textContent = year.name + ' · ' + year.start + ' إلى ' + year.end;
    for (const field of ['start', 'end']) {
      form.elements[field].min = year.start;
      form.elements[field].max = year.end;
    }
    list.replaceChildren();
    for (const holiday of holidays) {
      const row = list.insertRow();
      for (const field of ['name', 'start', 'end', 'note']) row.insertCell().textContent = holiday[field] || '—';
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.textContent = 'تعديل';
      edit.setAttribute('aria-label', 'تعديل ' + holiday.name);
      row.insertCell().append(edit);
      edit.addEventListener('click', () => {
        editing = holiday.id;
        heading.textContent = 'تعديل عطلة';
        cancel.hidden = false;
        status.textContent = '';
        fill(holiday);
        form.elements.namedItem('name').focus();
      });
    }
    byId('holiday-count').textContent = holidays.length ? 'عدد العطل: ' + holidays.length : 'لا توجد عطل في نطاق العام الدراسي.';
  }

  cancel.addEventListener('click', () => {
    resetEditor();
    status.textContent = '';
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const holiday = values();
    holiday.end ||= holiday.start;
    const year = read('year');
    if (!holiday.name || holiday.start > holiday.end || holiday.start < year.start || holiday.end > year.end) {
      status.textContent = 'أدخل اسم العطلة وفترة صحيحة ضمن العام الدراسي.';
      return;
    }
    const records = read('holidays');
    if (records.some((item) => item.id !== editing && item.start <= holiday.end && item.end >= holiday.start)) {
      status.textContent = 'تتداخل هذه الفترة مع عطلة مسجّلة.';
      return;
    }
    holiday.id = editing || crypto.randomUUID();
    save('holidays', [...records.filter((item) => item.id !== holiday.id), holiday]);
    resetEditor();
    render();
    status.textContent = 'حُفظت العطلة في التقويم التجريبي.';
  });

  window.addEventListener('storage', (event) => {
    if (event.key === key('year') || event.key === key('holidays')) render();
  });
  render();
}

const pages = { 'center-settings': showCenter, 'academic-year': showYear, 'official-holidays': showHolidays };
pages[document.body.dataset.preview]();
