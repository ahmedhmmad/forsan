const visits = [
  { teacher: 'معلّم تجريبي ١', date: '2026-11-23', subject: 'الرياضيات', section: 'السابع (أ)', period: 'الثانية', lesson: 'جمع الكسور', supervisor: 'مشرف تجريبي', strengths: 'تدرّج واضح في عرض الأمثلة.', development: 'إتاحة وقت أطول للتدريب الفردي.', recommendations: 'مراجعة نتائج التدريب في الزيارة التالية.', status: 'للمتابعة' },
  { teacher: 'معلّمة تجريبية ٢', date: '2026-11-26', subject: 'العلوم', section: 'الثامن (أ)', period: 'الأولى', lesson: 'دورة الماء', supervisor: 'مشرفة تجريبية', strengths: 'مشاركة الطلاب في شرح مراحل الدورة.', development: 'تنويع أسئلة التقويم.', recommendations: 'إضافة سؤال تطبيقي في نهاية الدرس.', status: 'تمت المتابعة' },
];
const committees = [
  { name: 'لجنة الأنشطة', goal: 'تنظيم الأنشطة الصفية واللاصفية.', lead: 'معلّمة تجريبية ٢', staff: 'معلّم تجريبي ١', student: 'طالبة تجريبية ٢' },
  { name: 'لجنة الانضباط', goal: 'متابعة انتظام الدوام والإجراءات التربوية.', lead: 'معلّم تجريبي ١', staff: 'معلّمة تجريبية ٢', student: 'طالب تجريبي ١' },
];
const documents = [
  { code: 'أ/2026/0001', title: 'محضر اجتماع الكادر', category: 'محاضر الاجتماعات', date: '2026-11-22', status: 'بانتظار الاعتماد', note: 'مناقشة خطة المتابعة الصفية للشهر القادم.' },
  { code: 'أ/2026/0002', title: 'تعميم متابعة الدوام', category: 'التعاميم', date: '2026-11-25', status: 'معتمد', note: 'تذكير بإجراءات تسجيل الحضور والغياب.' },
];

const modules = {
  activities: {
    seed: [
      { title: 'معرض العلوم', category: 'علمي', date: '2026-12-07', group: 'الصف الثامن', lead: 'معلّمة تجريبية ٢', note: 'عرض نماذج الطلاب في القاعة.', status: 'مخطط' },
    ],
    columns: { title: 'النشاط', category: 'النوع', date: 'التاريخ', group: 'الفئة المستهدفة', lead: 'المسؤول', status: 'الحالة' },
    details: { note: 'الخطة أو ملاحظات التنفيذ' },
    filter: 'category',
    defaults: { status: 'مخطط' },
    transitions: { 'مخطط': ['تم التنفيذ', 'تسجيل التنفيذ'] },
  },
  'special-cases': {
    seed: [
      { student: 'طالب تجريبي ١', section: 'السابع (أ)', category: 'دعم تعليمي', date: '2026-12-01', lead: 'معلّم تجريبي ١', action: 'تخصيص جلسة مراجعة للمهارات الأساسية.', followup: '2026-12-10', status: 'للمتابعة' },
    ],
    columns: { student: 'الطالب', section: 'الشعبة', category: 'نوع الدعم', date: 'تاريخ التسجيل', lead: 'المسؤول', status: 'الحالة' },
    details: { action: 'إجراء الدعم', followup: 'موعد المراجعة' },
    filter: 'section',
    defaults: { status: 'للمتابعة' },
    transitions: { 'للمتابعة': ['تمت المتابعة', 'إتمام المتابعة'] },
  },
  'talents-initiatives': {
    seed: [
      { title: 'مجموعة القراءة', kind: 'مبادرة', student: 'طالبة تجريبية ٢', section: 'الثامن (أ)', date: '2026-12-02', lead: 'معلّمة تجريبية ٢', note: 'تجربة لقاء قراءة أسبوعي.', status: 'مقترح' },
    ],
    columns: { title: 'الموهبة أو المبادرة', kind: 'النوع', student: 'الطالب', section: 'الشعبة', date: 'التاريخ', lead: 'المشرف', status: 'الحالة' },
    details: { note: 'الوصف وخطوة الدعم التالية' },
    filter: 'kind',
    defaults: { status: 'مقترح' },
    transitions: { 'مقترح': ['قيد المتابعة', 'بدء المتابعة'] },
  },
  'substitution-schedule': {
    seed: [
      { date: '2026-12-03', shift: 'الفترة الثانية', period: 'الثانية', section: 'السابع (أ)', subject: 'الرياضيات', absent: 'معلّم تجريبي ١', substitute: 'معلّمة تجريبية ٢' },
    ],
    columns: { date: 'التاريخ', shift: 'الفترة', period: 'الحصة', section: 'الشعبة', subject: 'المادة', absent: 'المعلّم الغائب', substitute: 'المعلّم البديل' },
    filter: 'shift',
    validate(record, records) {
      if (record.absent === record.substitute) return 'اختر بديلًا مختلفًا عن المعلّم الغائب.';
      const sameSlot = records.filter((item) => item.date === record.date && item.shift === record.shift && item.period === record.period);
      if (sameSlot.some((item) => item.section === record.section)) return 'سُجّل احتياط لهذه الشعبة في الحصة نفسها.';
      if (sameSlot.some((item) => item.substitute === record.substitute || item.absent === record.substitute || item.substitute === record.absent)) {
        return 'يوجد تعارض بين المعلّم الغائب أو البديل وتكليف احتياط في الحصة نفسها.';
      }
      return '';
    },
  },
  'student-permissions': {
    seed: [
      { student: 'طالب تجريبي ١', section: 'السابع (أ)', date: '2026-11-23', time: '11:20', reason: 'موعد مسبق مع ولي الأمر.' },
      { student: 'طالبة تجريبية ٢', section: 'الثامن (أ)', date: '2026-11-24', time: '12:15', reason: 'حضور ولي الأمر لاستلامها.' },
    ],
    columns: { student: 'الطالب', section: 'الشعبة', date: 'التاريخ', time: 'ساعة الخروج', reason: 'سبب الخروج' },
    filter: 'section',
  },
  'teacher-permissions': {
    seed: [
      { teacher: 'معلّم تجريبي ١', date: '2026-11-23', time: '10:00', returnTime: '11:00', reason: 'موعد شخصي.', status: 'بانتظار الموافقة' },
    ],
    columns: { teacher: 'المعلّم', date: 'التاريخ', time: 'وقت الخروج', returnTime: 'العودة المتوقعة', status: 'الحالة' },
    details: { reason: 'سبب الاستئذان' },
    filter: 'teacher',
    defaults: { status: 'بانتظار الموافقة' },
    transitions: { 'بانتظار الموافقة': ['موافق عليه', 'الموافقة على الإذن'], 'موافق عليه': ['تمت العودة', 'تسجيل العودة'] },
  },
  'parent-visits': {
    seed: [
      { visitor: 'ولي أمر تجريبي', student: 'طالبة تجريبية ٢', section: 'الثامن (أ)', date: '2026-11-24', topic: 'متابعة التقدّم الدراسي', outcome: 'مراجعة التمارين ومتابعة التقدّم الأسبوع القادم.', followup: '2026-12-01', status: 'للمتابعة' },
    ],
    columns: { visitor: 'ولي الأمر', student: 'الطالب', section: 'الشعبة', date: 'تاريخ الزيارة', topic: 'الموضوع', status: 'الحالة' },
    details: { outcome: 'الإجراء المتفق عليه', followup: 'موعد المتابعة' },
    filter: 'section',
    defaults: { status: 'للمتابعة' },
    transitions: { 'للمتابعة': ['تمت المتابعة', 'إتمام المتابعة'] },
  },
  'discipline-log': {
    seed: [
      { student: 'طالب تجريبي ١', section: 'السابع (أ)', date: '2026-11-23', kind: 'مخالفة', incident: 'مغادرة الصف دون إذن.', action: 'مناقشة قواعد الاستئذان مع الطالب.' },
      { student: 'طالبة تجريبية ٢', section: 'الثامن (أ)', date: '2026-11-25', kind: 'إنذار', incident: 'تكرار التأخر عن الحصة.', action: 'متابعة الانتظام خلال الأسبوع التالي.' },
    ],
    columns: { student: 'الطالب', section: 'الشعبة', date: 'التاريخ', kind: 'النوع', incident: 'المخالفة أو سبب الإنذار', action: 'الإجراء المتخذ' },
    filter: 'section',
  },
  'lesson-preparation': {
    seed: [
      { teacher: 'معلّم تجريبي ١', date: '2026-11-23', subject: 'الرياضيات', section: 'السابع (أ)', lesson: 'جمع الكسور', status: 'مكتمل', supervisor: 'مشرف تجريبي', note: 'الأهداف والتقويم محددان في الخطة.' },
      { teacher: 'معلّمة تجريبية ٢', date: '2026-11-26', subject: 'العلوم', section: 'الثامن (أ)', lesson: 'دورة الماء', status: 'يحتاج استكمال', supervisor: 'مشرفة تجريبية', note: 'إضافة نشاط تطبيقي وأداة تقويم.' },
    ],
    columns: { teacher: 'المعلّم', date: 'التاريخ', subject: 'المادة', section: 'الشعبة', lesson: 'الدرس أو الوحدة', status: 'الحالة' },
    details: { supervisor: 'المشرف', note: 'الملاحظات والمتابعة' },
    filter: 'teacher',
    transitions: { 'يحتاج استكمال': ['مكتمل', 'تسجيل الاستكمال'], 'لم يُراجع': ['مكتمل', 'اعتماد التحضير بعد المراجعة'] },
  },
  'classroom-visits': {
    seed: visits,
    columns: { teacher: 'المعلّم', date: 'التاريخ', subject: 'المادة', section: 'الشعبة', status: 'الحالة' },
    details: { period: 'الحصة', lesson: 'عنوان الدرس', supervisor: 'المشرف', strengths: 'جوانب القوة', development: 'جوانب التطوير', recommendations: 'التوصيات' },
    filter: 'teacher',
    defaults: { status: 'للمتابعة' },
    transitions: { 'للمتابعة': ['تمت المتابعة', 'إتمام المتابعة'] },
  },
  committees: {
    seed: committees,
    columns: { name: 'اللجنة', goal: 'الهدف', lead: 'المسؤول' },
    details: { staff: 'عضو الكادر', student: 'عضو الطلاب' },
    filter: 'lead',
    unique: 'name',
  },
  'document-archive': {
    seed: documents,
    columns: { code: 'الرقم الأرشيفي', title: 'العنوان', category: 'التصنيف', date: 'التاريخ', status: 'الحالة' },
    details: { note: 'الملخص' },
    filter: 'category',
    defaults: { status: 'مسودة' },
    transitions: { 'مسودة': ['بانتظار الاعتماد', 'إرسال للاعتماد'], 'بانتظار الاعتماد': ['معتمد', 'اعتماد الوثيقة'] },
  },
};

function load(key) {
  return JSON.parse(localStorage.getItem('forsan:admin-preview:' + key) ?? 'null') ?? modules[key].seed;
}

function save(key, records) {
  localStorage.setItem('forsan:admin-preview:' + key, JSON.stringify(records));
}

const byId = (id) => document.getElementById(id);

function append(parent, tag, content = '') {
  const node = document.createElement(tag);
  node.textContent = content;
  parent.append(node);
  return node;
}

function showOverview() {
  const allVisits = load('classroom-visits');
  const followup = allVisits.filter((visit) => visit.status === 'للمتابعة');
  byId('supervision-visits').textContent = 'الزيارات المسجّلة: ' + allVisits.length + ' · للمتابعة: ' + followup.length;
  byId('supervision-committees').textContent = 'اللجان المسجّلة: ' + load('committees').length;
  byId('supervision-archive').textContent = 'الوثائق بانتظار الاعتماد: ' + load('document-archive').filter((doc) => doc.status === 'بانتظار الاعتماد').length;
  const list = byId('supervision-followup');
  for (const visit of followup) append(list, 'li', visit.teacher + ' — ' + visit.recommendations);
  if (!followup.length) append(list, 'li', 'لا توجد توصيات معلّقة.');
}

function showRegister(key) {
  const config = modules[key];
  const form = byId('record-form');
  const search = byId('record-search');
  const filter = byId('record-filter');
  const day = byId('record-day');
  const month = byId('record-month');
  const status = byId('record-status');
  const list = byId('record-list');
  function syncSubstitutionFields() {
    const { shift, period, section } = form.elements;
    const morning = shift.selectedIndex === 0;
    for (const option of period.options) option.disabled = morning && option.value === 'الخامسة';
    for (const option of section.options) option.disabled = morning !== option.value.startsWith('التوجيهي');
    for (const select of [period, section]) {
      if (select.selectedOptions[0].disabled) select.value = [...select.options].find((option) => !option.disabled).value;
    }
  }
  if (key === 'substitution-schedule') {
    form.elements.shift.addEventListener('change', syncSubstitutionFields);
    syncSubstitutionFields();
  }
  byId('filter-title').textContent = config.columns[config.filter];

  function render(message = '') {
    const records = load(key);
    const selected = filter.value;
    const options = [...new Set(records.map((record) => record[config.filter]))];
    filter.replaceChildren(new Option('الكل', ''), ...options.map((option) => new Option(option, option)));
    if (options.includes(selected)) filter.value = selected;
    const query = search.value.trim().toLocaleLowerCase();
    const matches = records.map((record, index) => ({ record, index })).filter(({ record }) =>
      (!filter.value || record[config.filter] === filter.value) &&
      (!day?.value || record.date === day.value) &&
      (!month?.value || record.date.startsWith(month.value + '-')) &&
      Object.values(record).some((value) => value.toLocaleLowerCase().includes(query)));
    list.replaceChildren();
    status.textContent = message || 'السجلات المعروضة: ' + matches.length;
    if (!matches.length) {
      append(list, 'p', 'لا توجد نتائج مطابقة.');
      return;
    }

    const table = append(list, 'table');
    const header = table.createTHead().insertRow();
    const labels = Object.values(config.columns);
    if (config.details) labels.push('التفاصيل');
    for (const label of labels) append(header, 'th', label).scope = 'col';
    const body = table.createTBody();
    for (const { record, index } of matches) {
      const row = body.insertRow();
      for (const field of Object.keys(config.columns)) append(row, 'td', record[field] || '—');
      if (!config.details) continue;
      const disclosure = append(append(row, 'td'), 'details');
      append(disclosure, 'summary', 'عرض التفاصيل');
      const details = append(disclosure, 'dl');
      for (const [field, label] of Object.entries(config.details)) {
        append(details, 'dt', label);
        append(details, 'dd', record[field] || '—');
      }
      const transition = config.transitions?.[record.status];
      if (transition) {
        const [next, caption] = transition;
        const action = append(disclosure, 'button', caption);
        action.addEventListener('click', () => {
          records[index].status = next;
          save(key, records);
          render('تم تحديث الحالة: ' + next);
        });
      }
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const records = load(key);
    const fields = Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, value.trim()]));
    const empty = [...form.querySelectorAll('[required]')].find((field) => !fields[field.name]);
    if (empty) {
      status.textContent = 'أكمل الحقول المطلوبة.';
      empty.focus();
      return;
    }
    if (config.unique && records.some((record) => record[config.unique] === fields[config.unique])) {
      status.textContent = 'يوجد سجل بهذا الاسم.';
      return;
    }
    if (fields.returnTime && fields.returnTime <= fields.time) {
      status.textContent = 'اختر وقت عودة بعد وقت الخروج.';
      form.elements.returnTime.focus();
      return;
    }
    const validation = config.validate?.(fields, records);
    if (validation) {
      status.textContent = validation;
      return;
    }
    if (key === 'document-archive') {
      fields.code = 'أ/' + fields.date.slice(0, 4) + '/' + String(records.length + 1).padStart(4, '0');
    }
    records.unshift({ ...fields, ...config.defaults });
    save(key, records);
    form.reset();
    if (key === 'substitution-schedule') syncSubstitutionFields();
    form.closest('details').open = false;
    search.value = '';
    filter.value = '';
    if (day) day.value = '';
    if (month) month.value = '';
    render('تم حفظ السجل التجريبي.');
  });

  search.addEventListener('input', () => render());
  filter.addEventListener('change', () => render());
  day?.addEventListener('change', () => {
    if (day.value) month.value = '';
    render();
  });
  month?.addEventListener('change', () => {
    if (month.value) day.value = '';
    render();
  });
  render();
}

function showMonthlyReport() {
  const form = byId('monthly-form');
  const month = form.elements.month;
  const status = byId('monthly-status');
  const seed = { days: '20', sections: '12', staff: '28', meetings: '1', visits: '2', notes: 'متابعة تنفيذ خطة الزيارات الصفية.', needs: 'مواد تعليمية للعلوم.', author: 'مشرف تجريبي' };
  const fields = [...form.querySelectorAll('fieldset [name]')];
  const key = () => 'forsan:monthly-preview:' + month.value;

  function render() {
    const saved = JSON.parse(localStorage.getItem(key()) ?? 'null');
    const report = saved ?? (month.value === '2026-11' ? seed : {});
    for (const field of fields) field.value = report[field.name] ?? '';
    status.textContent = saved ? 'تم عرض التقرير المحفوظ لهذا الشهر.' : '';
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const values = Object.fromEntries(fields.map((field) => [field.name, field.value]));
    localStorage.setItem(key(), JSON.stringify(values));
    status.textContent = 'تم حفظ تقرير ' + month.value + ' في المعاينة.';
  });
  month.addEventListener('change', render);
  form.querySelector('[data-preview-print]').addEventListener('click', () => {
    if (!form.reportValidity()) return;
    const sheet = append(form.parentElement, 'article');
    sheet.className = 'monthly-print-sheet';
    append(sheet, 'h2', 'شهر التقرير: ' + month.value);
    for (const block of form.querySelectorAll('fieldset')) {
      append(sheet, 'h3', block.querySelector('legend').textContent);
      const details = append(sheet, 'dl');
      for (const control of block.querySelectorAll('[name]')) {
        append(details, 'dt', control.labels[0].textContent.trim());
        append(details, 'dd', control.value || '—');
      }
    }
    window.print();
    sheet.remove();
  });
  render();
}

const page = document.body.dataset.preview;
if (page === 'supervision') showOverview();
else if (page === 'monthly-report') showMonthlyReport();
else {
  showRegister(page);
  document.querySelector('[data-preview-print]')?.addEventListener('click', () => {
    const closed = [...document.querySelectorAll('#record-list details:not([open])')];
    closed.forEach((detail) => { detail.open = true; });
    window.print();
    closed.forEach((detail) => { detail.open = false; });
  });
}
