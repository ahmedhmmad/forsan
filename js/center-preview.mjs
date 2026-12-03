const byId = (id) => document.getElementById(id);

function showParentPreview() {
  const students = {
    first: ['١٨ يوم حضور · يوم غياب', 'الرياضيات ٨ من ١٠ · العلوم ١٧ من ٢٠', 'مراجعة الرياضيات في الحصة القادمة.'],
    second: ['١٩ يوم حضور · دون غياب', 'اللغة العربية ١٨ من ٢٠', 'إحضار دفتر القراءة في الحصة القادمة.'],
  };
  const select = byId('parent-student');
  function render() {
    const [attendance, marks, message] = students[select.value];
    byId('parent-attendance').textContent = attendance;
    byId('parent-marks').textContent = marks;
    byId('parent-message').textContent = message;
  }
  select.addEventListener('change', render);
  render();
}

function showAbsencePreview() {
  const form = byId('absence-form');
  const list = byId('absence-students');
  const status = byId('absence-status');
  const records = new Map();
  const rosters = ['١٢٣', '٤٥٦'];
  const key = () => JSON.stringify(['section', 'day', 'period'].map((name) => form.elements.namedItem(name).value));
  const today = new Date();
  form.elements.day.value = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  function render() {
    const selected = records.get(key()) ?? [];
    list.replaceChildren();
    for (const number of rosters[form.elements.section.selectedIndex]) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.name = 'absent';
      input.value = number;
      input.checked = selected.includes(number);
      label.append(input, ' طالب تجريبي ' + number);
      list.append(label);
    }
    status.textContent = '';
  }
  form.querySelector('.exam-filters').addEventListener('change', render);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const names = new FormData(form).getAll('absent');
    records.set(key(), names);
    status.textContent = names.length ? 'حُفظ غياب ' + names.length + ' من الطلاب في هذه المعاينة.' : 'حُفظت الحصة دون حالات غياب في هذه المعاينة.';
  });
  render();
}

function showVerificationPreview() {
  const form = byId('verify-form');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const code = form.elements.code.value.trim().toUpperCase();
    byId('verify-result').textContent = code === 'FGD-001'
      ? 'رمز مطابق في المعاينة · إفادة قيد تجريبية · مركز فرسان الغد التعليمي'
      : 'لم يُعثر على وثيقة بهذا الرمز في بيانات المعاينة.';
  });
}

const previews = {
  parent: showParentPreview,
  absence: showAbsencePreview,
  verify: showVerificationPreview,
  cv: () => byId('cv-print').addEventListener('click', () => window.print()),
};
previews[document.body.dataset.preview]();
