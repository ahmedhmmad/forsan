import { renderGrades } from './grades.mjs?v=teacher-grades';
import { renderAttendance, renderStaffAttendance } from './attendance.mjs';
import { supabaseUrl, supabasePublicKey } from './admin-connection.mjs';

const roles = {
  pending: 'بانتظار التفعيل', superadmin: 'المدير العام', manager: 'مدير',
  registrar: 'مسؤول التسجيل', supervisor: 'مشرف', teacher: 'معلم',
  parent: 'ولي أمر', student: 'طالب',
};
const usernameSuffix = '@ahmedhmmad.github.io';
const workerCategories = { administrative: 'إداري', teacher: 'معلم', support: 'خدمات مساندة' };
const workerCategory = (worker) => worker.job_category || (worker.is_teacher ? 'teacher' : 'administrative');

function authIdentifier(login) {
  const value = login.trim().toLowerCase();
  if (value.includes('@')) return value.endsWith(usernameSuffix) ? '' : value;
  const normalized = value.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15));
  if (!/^[a-z0-9](?:[a-z0-9_.-]{0,62}[a-z0-9])?$/.test(normalized) || normalized.includes('..')) return '';
  return normalized + usernameSuffix;
}

function displayIdentifier(email = '') {
  return email.endsWith(usernameSuffix) ? email.slice(0, -usernameSuffix.length) : email;
}
const datasets = {
  overview: { label: 'لوحة الإحصائيات' },
  students: {
    label: 'الطلاب', singular: 'طالب',
    fields: [
      ['full_name', 'اسم الطالب', 160, true], ['grade', 'الصف', 80, true],
      ['class_name', 'الشعبة', 80], ['phone', 'هاتف ولي الأمر', 32],
    ],
  },
  teachers: {
    label: 'العاملون', singular: 'عامل جديد',
    fields: [['full_name', 'اسم العامل', 160, true], ['specialty', 'التخصص', 100],
      ['teaching_subject', 'المادة التي يدرسها', 100], ['job_category', 'تصنيف الوظيفة', 0, true], ['phone', 'الهاتف', 32]],
  },
  attendance: { label: 'الحضور والغياب' },
  staffAttendance: { label: 'دوام الموظفين' },
  sections: { label: 'الصفوف والشعب' },
  grades: { label: 'الدرجات' },
  admission_requests: {
    label: 'طلبات التسجيل',
    fields: [
      ['guardian_name', 'ولي الأمر'], ['student_name', 'الطالب'], ['phone', 'الهاتف'],
      ['stage', 'المرحلة'], ['notes', 'الملاحظات'], ['created_at', 'تاريخ الطلب'],
    ],
  },
  profiles: { label: 'الصلاحيات', fields: [['display_name', 'الاسم', 160]] },
};
const pageSize = 30;
const admissionStatus = { pending: 'قيد المراجعة', accepted: 'مقبول', rejected: 'مرفوض' };
const login = document.querySelector('#login');
const passwordChange = document.querySelector('#worker-password-change');
const workspace = document.querySelector('#workspace');
const sections = document.querySelector('#sections');
const records = document.querySelector('#records');
const status = document.querySelector('#admin-status');
const logout = document.querySelector('#logout');
let db;
let profile;
let identityVersion = 0;
let viewVersion = 0;

function add(parent, tag, text = '') {
  const el = document.createElement(tag);
  el.textContent = text;
  parent.append(el);
  return el;
}

function button(parent, title, action) {
  const control = add(parent, 'button', title);
  control.type = 'button';
  control.addEventListener('click', action);
  return control;
}

function field(form, key, label, maxLength, required = false) {
  const input = add(add(form, 'label', label), 'input');
  input.name = key;
  input.maxLength = maxLength;
  input.required = required;
  if (key === 'phone') {
    input.type = 'tel';
    input.dir = 'ltr';
  }
  return input;
}

function allowed(resource, editing = false) {
  if (resource === 'overview') return !editing && ['superadmin', 'manager'].includes(profile?.role);
  if (resource === 'admission_requests') {
    return !editing && ['superadmin', 'manager', 'registrar'].includes(profile?.role);
  }
  if (profile?.role === 'superadmin') return true;
  if (resource === 'grades') return profile?.role === 'teacher';
  if (resource === 'staffAttendance') return Boolean(profile?.[editing ? 'teachers_write' : 'teachers_read']);
  if (resource === 'attendance') return Boolean(profile?.[editing ? 'students_write' : 'students_read']);
  if (resource === 'sections') return !editing && Boolean(profile?.students_read);
  return resource !== 'profiles' && Boolean(profile?.[resource + (editing ? '_write' : '_read')]);
}

async function loadIdentity(session) {
  const version = ++identityVersion;
  ++viewVersion;
  profile = null;
  records.replaceChildren();
  sections.replaceChildren();
  workspace.hidden = true;
  passwordChange.hidden = true;
  document.body.classList.toggle('staff-signin', !session);
  if (session) workspace.before(status);
  else document.querySelector('#signin-body').prepend(status);
  login.hidden = Boolean(session);
  status.textContent = session ? 'جارٍ التحقق من الصلاحيات…' : '';
  if (!session) return;

  const state = await db.rpc('worker_account_state');
  if (version !== identityVersion) return;
  if (state.error || state.data !== 'ready') {
    document.body.classList.add('staff-signin');
    document.querySelector('#signin-body').prepend(status);
    if (state.data === 'password_required') {
      passwordChange.reset();
      passwordChange.hidden = false;
      status.textContent = 'عيّن كلمة المرور الدائمة للمتابعة.';
      passwordChange.elements.nextPassword.focus();
    } else {
      await db.auth.signOut({ scope: 'local' });
      if (version === identityVersion) await loadIdentity(null);
      status.textContent = state.error ? 'تعذّر التحقق من صلاحية الجلسة. سجّل الدخول مجددًا.' : 'الحساب موقوف أو انتهت الجلسة.';
    }
    return;
  }
  const result = await db.from('profiles').select().eq('id', session.user.id).maybeSingle();
  if (version !== identityVersion) return;
  profile = result.data;
  workspace.hidden = false;
  document.querySelector('#identity').textContent = displayIdentifier(session.user.email);
  if (result.error || !profile) {
    status.textContent = 'تعذر تحميل ملف الحساب. تحقق من إعداد قاعدة البيانات.';
    return;
  }

  document.querySelector('#identity').textContent = (profile.display_name || displayIdentifier(session.user.email)) + ' · ' + roles[profile.role];
  const resources = Object.keys(datasets).filter((resource) => allowed(resource));
  status.textContent = profile.role === 'pending'
    ? 'الحساب بانتظار منح الصلاحيات من المدير العام.'
    : resources.length ? '' : 'لم تُمنح صلاحية للوحدات المتاحة بعد.';
  for (const resource of resources) {
    const tab = button(sections, resource === 'grades' && profile.role === 'teacher' ? 'رصد الدرجات' : datasets[resource].label, () => openSection(resource));
    tab.dataset.resource = resource;
  }
  if (resources.length) openSection(profile.role === 'teacher' && resources.includes('grades') ? 'grades' : resources[0]);
}

function openSection(resource, selectedClass) {
  if (!allowed(resource)) return;
  ++viewVersion;
  for (const tab of sections.children) {
    if (tab.dataset.resource === resource) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  records.replaceChildren();
  const schema = datasets[resource];
  const section = add(records, 'section');
  section.className = 'period';
  add(section, 'h2', resource === 'grades' && profile.role === 'teacher' ? 'رصد درجات صفوفي' : schema.label);
  if (resource === 'overview') {
    renderOverview(section);
    return;
  }
  if (resource === 'grades') {
    renderGrades(section, db, profile.role === 'superadmin');
    return;
  }
  if (resource === 'staffAttendance') {
    renderStaffAttendance(section, db, allowed(resource, true));
    return;
  }
  if (resource === 'attendance') {
    renderAttendance(section, db, allowed(resource, true));
    return;
  }
  if (resource === 'sections') {
    renderSections(section);
    return;
  }
  const tools = add(section, 'form');
  tools.className = 'admin-toolbar';
  if (resource === 'students' && selectedClass) {
    add(tools, 'span', 'الطلاب النشطون في ' + selectedClass.name);
    button(tools, 'كل الطلاب', () => openSection('students'));
  }
  const search = add(add(tools, 'label', 'البحث بالاسم'), 'input');
  search.type = 'search';
  search.maxLength = 160;
  const submit = add(tools, 'button', 'بحث');
  submit.type = 'submit';

  const editor = add(section, 'div');
  const listing = add(section, 'div');
  let page = 0;
  let filter = '';
  let request = 0;
  let saving = false;
  if (resource !== 'profiles' && allowed(resource, true) && !selectedClass) {
    button(tools, 'إضافة ' + schema.singular, () => showEditor());
  }

  async function refresh() {
    const currentRequest = ++request;
    listing.replaceChildren();
    const message = add(listing, 'p', 'جارٍ تحميل السجلات…');
    message.setAttribute('role', 'status');
    const nameKey = schema.fields[0][0];
    const admissions = resource === 'admission_requests';
    let query = db.from(resource).select('*', { count: 'exact' });
    query = admissions ? query.order('created_at', { ascending: false }) : query.order(nameKey);
    query = query.order('id');
    if (resource === 'students' && selectedClass) {
      query = query.eq('grade', selectedClass.grade).eq('class_name', selectedClass.name).eq('active', true);
    }
    if (filter) query = query.ilike(nameKey, '%' + filter.replace(/[\\%_*]/g, (char) => '\\' + char) + '%');
    const result = await query.range(page * pageSize, (page + 1) * pageSize - 1);
    if (!section.isConnected || currentRequest !== request) return;
    if (result.error) {
      message.textContent = 'تعذر تحميل السجلات.';
      button(listing, 'إعادة المحاولة', refresh);
      return;
    }
    if (!result.data.length) {
      message.textContent = 'لا توجد سجلات مطابقة.';
      return;
    }
    message.textContent = 'إجمالي السجلات ' + result.count;
    const scroll = add(listing, 'div');
    scroll.className = 'admin-table';
    const table = add(scroll, 'table');
    table.setAttribute('aria-label', schema.label);
    const header = add(add(table, 'thead'), 'tr');
    for (const [, label] of schema.fields) add(header, 'th', label).scope = 'col';
    add(header, 'th', resource === 'profiles' ? 'الدور' : 'الحالة').scope = 'col';
    if (admissions) add(header, 'th', 'المراجعة').scope = 'col';
    const editable = allowed(resource, true);
    if (editable) add(header, 'th', 'الإجراء').scope = 'col';
    const body = add(table, 'tbody');
    for (const item of result.data) {
      const row = add(body, 'tr');
      for (const [key] of schema.fields) {
        const value = key === 'created_at'
          ? new Date(item[key]).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' })
          : key === 'job_category' ? workerCategories[workerCategory(item)] : item[key];
        const cell = add(row, 'td', value || '—');
        if (key === 'phone') cell.dir = 'ltr';
      }
      if (admissions) {
        add(row, 'td', admissionStatus[item.status] || '—');
        const cell = add(row, 'td');
        if (item.status === 'pending') {
          button(cell, 'مراجعة الطلب', () => showAdmissionReview(item))
            .setAttribute('aria-label', 'مراجعة طلب ' + item.student_name);
        } else {
          add(cell, 'span', item.review_note || '—');
        }
        const reference = add(cell, 'details');
        add(reference, 'summary', 'الرقم المرجعي');
        add(reference, 'bdi', item.id).dir = 'ltr';
      } else {
        add(row, 'td', resource === 'profiles' ? roles[item.role] : item.active ? 'نشط' : 'غير نشط');
      }
      if (editable) {
        const cell = add(row, 'td');
        if (item.role !== 'superadmin') {
          const edit = button(cell, 'تعديل', () => showEditor(item));
          edit.setAttribute('aria-label', 'تعديل ' + (item.full_name || item.display_name || item.id));
          if (resource === 'profiles' && !item.display_name) cell.append(' ' + item.id);
        }
      }
    }
    const pagination = add(listing, 'div');
    pagination.className = 'admin-toolbar';
    button(pagination, 'السابق', () => { page--; refresh(); }).disabled = page === 0;
    add(pagination, 'span', 'صفحة ' + (page + 1));
    button(pagination, 'التالي', () => { page++; refresh(); }).disabled = (page + 1) * pageSize >= result.count;
  }

  function showAdmissionReview(item) {
    if (saving) return;
    editor.replaceChildren();
    const form = add(editor, 'form');
    form.className = 'admin-form admin-editor';
    add(form, 'h3', 'مراجعة طلب ' + item.student_name);
    add(form, 'p', 'المرحلة المطلوبة: ' + item.stage);
    const grade = field(form, 'grade', 'الصف الدراسي عند القبول', 80);
    const note = field(form, 'note', 'ملاحظة المراجعة (اختياري)', 500);
    const actions = add(form, 'div');
    actions.className = 'admin-toolbar';
    const accept = button(actions, 'قبول الطلب', () => review('accepted'));
    const reject = button(actions, 'رفض الطلب', () => review('rejected'));
    const cancel = button(actions, 'إلغاء', () => editor.replaceChildren());
    const feedback = add(form, 'p');
    feedback.setAttribute('role', 'status');
    form.addEventListener('submit', (event) => event.preventDefault());
    grade.focus();

    async function review(decision) {
      if (saving) return;
      grade.required = decision === 'accepted';
      if (grade.required && !grade.value.trim()) {
        feedback.textContent = 'أدخل الصف الدراسي لقبول الطلب.';
        grade.focus();
        return;
      }
      if (!form.reportValidity()) return;
      saving = true;
      const controls = [grade, note, accept, reject, cancel];
      controls.forEach((control) => { control.disabled = true; });
      feedback.textContent = 'جارٍ حفظ القرار…';
      try {
        const { error } = await db.rpc('review_admission_request', {
          request_id: item.id, decision, student_grade: grade.value.trim(), decision_note: note.value.trim(),
        });
        if (!section.isConnected) return;
        if (error?.message === 'admission_already_reviewed') {
          feedback.textContent = 'سبق البت في الطلب. تم تحديث القائمة.';
          await refresh();
          return;
        }
        if (error?.message === 'admission_multiple_students') {
          feedback.textContent = 'يوجد أكثر من سجل مطابق. راجع السجلات المكررة في قائمة الطلاب قبل القبول.';
          return;
        }
        if (error) throw error;
        editor.replaceChildren();
        const outcome = add(editor, 'p', decision === 'accepted'
          ? 'تم قبول الطلب وربطه بسجل الطالب.'
          : 'تم رفض الطلب.');
        outcome.setAttribute('role', 'status');
        await refresh();
      } catch {
        feedback.textContent = 'تعذر تأكيد حفظ القرار. حاول مجددًا.';
      } finally {
        saving = false;
        controls.forEach((control) => { control.disabled = false; });
      }
    }
  }

  async function showEditor(item) {
    if (saving) return;
    if (resource === 'teachers') {
      showWorkerEditor(editor, item, refresh);
      return;
    }
    editor.replaceChildren();
    let sectionOptions = [];
    if (resource === 'students') {
      const pending = add(editor, 'p', 'جارٍ تحميل الصفوف والشعب…');
      const result = await db.from('class_sections').select('grade,name').order('sort_order');
      if (!pending.isConnected) return;
      if (result.error || !result.data.length) {
        pending.textContent = 'تعذر تحميل إعدادات الصفوف والشعب.';
        return;
      }
      sectionOptions = result.data;
      editor.replaceChildren();
    }
    const form = add(editor, 'form');
    form.className = 'admin-form admin-editor';
    add(form, 'h3', item ? 'تعديل السجل' : 'إضافة ' + schema.singular);
    for (const [key, label, size, required] of schema.fields) {
      if (resource === 'students' && ['grade', 'class_name'].includes(key)) {
        const select = add(add(form, 'label', label), 'select');
        select.name = key;
        select.required = required;
      } else {
        field(form, key, label, size, required).value = item?.[key] || '';
      }
    }
    if (resource === 'students') {
      const grade = form.elements.grade;
      const section = form.elements.class_name;
      const gradeNames = ['التمهيدي', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس',
        'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر'];
      add(grade, 'option', 'اختر الصف').value = '';
      for (const code of new Set(sectionOptions.map((entry) => entry.grade))) {
        const title = gradeNames[code] ?? code.replace(/^11 /, 'الحادي عشر ');
        add(grade, 'option', title).value = code;
      }
      grade.value = item?.grade ?? '';
      function updateSections(selected = '') {
        section.replaceChildren();
        add(section, 'option', 'بلا شعبة').value = '';
        for (const entry of sectionOptions.filter((entry) => entry.grade === grade.value)) {
          add(section, 'option', entry.name).value = entry.name;
        }
        section.value = selected;
      }
      grade.addEventListener('change', () => updateSections());
      updateSections(item?.class_name);
    }
    if (resource === 'profiles') {
      const role = add(add(form, 'label', 'الدور'), 'select');
      role.name = 'role';
      for (const [key, label] of Object.entries(roles)) {
        if (key !== 'superadmin') add(role, 'option', label).value = key;
      }
      role.value = item.role;
      for (const [key, label] of Object.entries({ students: 'الطلاب', teachers: 'العاملون' })) {
        const permission = add(add(form, 'label', 'صلاحية ' + label), 'select');
        permission.name = key;
        for (const [value, text] of [['none', 'بلا صلاحية'], ['read', 'قراءة'], ['write', 'قراءة وتعديل']]) {
          add(permission, 'option', text).value = value;
        }
        permission.value = item[key + '_write'] ? 'write' : item[key + '_read'] ? 'read' : 'none';
      }
      const updatePermissionInputs = () => {
        const restricted = ['pending', 'parent', 'student'].includes(role.value);
        for (const key of ['students', 'teachers']) {
          form.elements[key].disabled = restricted;
          if (restricted) form.elements[key].value = 'none';
        }
      };
      role.addEventListener('change', updatePermissionInputs);
      updatePermissionInputs();
    } else {
      const active = add(add(form, 'label', 'الحالة'), 'select');
      active.name = 'active';
      add(active, 'option', 'نشط').value = 'true';
      add(active, 'option', 'غير نشط').value = 'false';
      active.value = String(item?.active ?? true);
    }
    const actions = add(form, 'div');
    actions.className = 'admin-toolbar';
    const save = add(actions, 'button', 'حفظ');
    save.type = 'submit';
    const cancel = button(actions, 'إلغاء', () => editor.replaceChildren());
    const message = add(form, 'p');
    message.setAttribute('role', 'status');
    form.elements[schema.fields[0][0]].focus();

    const version = viewVersion;
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (saving) return;
      const values = Object.fromEntries(schema.fields.map(([key]) => [key, form.elements[key].value.trim()]));
      if (schema.fields.some(([key, , , required]) => required && !values[key])) {
        message.textContent = 'أكمل الحقول المطلوبة.';
        return;
      }
      if (resource === 'profiles') {
        values.role = form.elements.role.value;
        for (const key of ['students', 'teachers']) {
          values[key + '_read'] = form.elements[key].value !== 'none';
          values[key + '_write'] = form.elements[key].value === 'write';
        }
      } else {
        values.active = form.elements.active.value === 'true';
      }
      saving = save.disabled = cancel.disabled = true;
      message.textContent = 'جارٍ الحفظ…';
      const mutation = item ? db.from(resource).update(values).eq('id', item.id) : db.from(resource).insert(values);
      const result = await mutation.select('id').single();
      if (version !== viewVersion) return;
      saving = save.disabled = cancel.disabled = false;
      if (result.error) {
        message.textContent = 'تعذر الحفظ. تحقق من البيانات والصلاحية.';
        return;
      }
      editor.replaceChildren();
      add(editor, 'p', 'تم الحفظ.').setAttribute('role', 'status');
      refresh();
    });
  }

  tools.addEventListener('submit', (event) => {
    event.preventDefault();
    filter = search.value.trim();
    page = 0;
    refresh();
  });
  refresh();
}

async function renderOverview(section) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Cairo' }).format(new Date());
  const grid = add(section, 'div');
  grid.className = 'home-grid live-statistics';
  const metrics = [
    ['الطلاب النشطون', 'students', () => db.from('students').select('id', { count: 'exact', head: true }).eq('active', true)],
    ['العاملون النشطون', 'teachers', () => db.from('teachers').select('id', { count: 'exact', head: true }).eq('active', true)],
    ['الصفوف والشعب', 'sections', () => db.from('class_sections').select('name', { count: 'exact', head: true })],
    ['غياب الطلاب اليوم', 'attendance', () => db.from('student_attendance').select('id', { count: 'exact', head: true }).eq('attendance_date', today).eq('status', 'absent')],
    ['طلبات التسجيل قيد المراجعة', 'admission_requests', () => db.from('admission_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending')],
  ];
  for (const [label, resource, fetchCount] of metrics) {
    if (!allowed(resource)) continue;
    const card = button(grid, label, () => openSection(resource));
    card.className = 'home-card live-stat-card';
    const value = add(card, 'strong', '…');
    value.setAttribute('aria-live', 'polite');
    Promise.resolve().then(fetchCount).then(({ count, error }) => {
      value.textContent = error || count === null ? 'غير متاح' : count.toLocaleString('ar-EG');
    }).catch(() => { value.textContent = 'غير متاح'; });
  }
}

function showWorkerEditor(editor, worker, refresh) {
  editor.replaceChildren();
  const form = add(editor, 'form');
  form.className = 'admin-form admin-editor';
  add(form, 'h3', worker ? 'تعديل بيانات العامل' : 'إضافة عامل جديد');
  const name = field(form, 'worker_name', 'اسم العامل', 160, true);
  name.value = worker?.full_name ?? '';
  const specialty = field(form, 'specialty', 'التخصص', 100);
  specialty.value = worker?.specialty ?? '';
  const category = add(add(form, 'label', 'تصنيف الوظيفة'), 'select');
  category.required = true;
  add(category, 'option', 'اختر التصنيف').value = '';
  for (const [value, label] of Object.entries(workerCategories)) add(category, 'option', label).value = value;
  category.value = worker ? workerCategory(worker) : '';
  const subject = field(form, 'subject', 'المادة التي يدرسها', 100);
  subject.value = worker?.teaching_subject ?? '';
  const phone = field(form, 'phone', 'الهاتف', 32);
  phone.value = worker?.phone ?? '';
  const active = add(add(form, 'label', 'الحالة'), 'select');
  add(active, 'option', 'نشط').value = 'true';
  add(active, 'option', 'غير نشط').value = 'false';
  active.value = String(worker?.active ?? true);
  let account;
  let username;
  if (profile.role === 'superadmin' && !worker?.account_id) {
    const label = add(form, 'label');
    account = add(label, 'input');
    account.type = 'checkbox';
    label.append(' إنشاء حساب دخول');
    username = field(form, 'account_login', 'اسم المستخدم أو رقم الهوية', 64);
    username.dir = 'ltr';
    username.autocomplete = 'off';
    add(form, 'p', 'عند إنشاء حساب، تظهر كلمة مرور مؤقتة خاصة بالعامل لتسليمها له. يغيّرها عند أول دخول.');
  } else if (worker?.account_id) {
    add(form, 'p', 'يوجد حساب دخول مرتبط بهذا العامل.');
  }

  function sync() {
    subject.disabled = category.value !== 'teacher';
    subject.parentElement.hidden = subject.disabled;
    if (account) {
      account.disabled = active.value !== 'true';
      if (account.disabled) account.checked = false;
      username.disabled = !account.checked;
      username.required = account.checked;
      username.parentElement.hidden = username.disabled;
    }
  }
  category.addEventListener('change', sync);
  active.addEventListener('change', sync);
  account?.addEventListener('change', sync);
  sync();

  const actions = add(form, 'div');
  actions.className = 'admin-toolbar';
  const save = add(actions, 'button', 'حفظ العامل');
  save.type = 'submit';
  const cancel = button(actions, 'إلغاء', () => editor.replaceChildren());
  const message = add(form, 'p');
  message.setAttribute('role', 'status');
  const code = add(form, 'output');
  code.dir = 'ltr';
  code.hidden = true;
  if (worker?.account_id && worker.active && profile.role === 'superadmin') {
    const reissue = button(actions, 'إصدار كلمة مرور مؤقتة جديدة', async () => {
      reissue.disabled = save.disabled = true;
      code.hidden = true;
      try {
        const { data, error } = await db.rpc('issue_worker_password', { p_id: worker.id });
        if (error) {
          message.textContent = 'تعذّر إصدار كلمة المرور المؤقتة.';
          return;
        }
        code.textContent = data;
        code.hidden = false;
        message.textContent = 'أُلغيت جلسات الحساب. سلّم العامل كلمة المرور الجديدة على نحو خاص.';
      } catch {
        message.textContent = 'تعذّر الاتصال أثناء إصدار كلمة المرور.';
      } finally {
        reissue.disabled = save.disabled = false;
      }
    });
  }

  name.focus();

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (save.disabled) return;
    const alias = account?.checked && !username.value.includes('@') ? authIdentifier(username.value) : '';
    if (!name.value.trim() || !category.value || (account?.checked && !alias)) {
      message.textContent = 'تحقق من الاسم والتصنيف واسم المستخدم.';
      return;
    }
    save.disabled = cancel.disabled = true;
    try {
      const { data, error } = await db.rpc('save_worker', {
        p_id: worker?.id ?? null, p_name: name.value.trim(), p_specialty: specialty.value.trim(),
        p_subject: subject.value.trim(), p_category: category.value, p_phone: phone.value.trim(),
        p_active: active.value === 'true', p_login: alias ? displayIdentifier(alias) : null,
      });
      if (error) {
        message.textContent = error.code === '23505' ? 'اسم المستخدم أو رقم الهوية مستخدم بالفعل.' : 'تعذّر حفظ بيانات العامل.';
        return;
      }
      form.querySelectorAll('input, select').forEach((input) => { input.disabled = true; });
      actions.removeChild(save);
      cancel.textContent = 'إغلاق';
      message.textContent = data.temporary_password
        ? 'تم الحفظ. سلّم العامل كلمة المرور المؤقتة التالية على نحو خاص.'
        : 'تم حفظ بيانات العامل.';
      code.textContent = data.temporary_password ?? '';
      code.hidden = !data.temporary_password;
      await refresh();
    } catch {
      message.textContent = 'تعذّر الاتصال. افحص قائمة العاملين قبل إعادة المحاولة.';
    } finally {
      save.disabled = cancel.disabled = false;
    }
  });
}

function isEasyPassword(value) {
  const numeric = value.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15));
  return !numeric || numeric === '123456' || /^[0-9]{1,3}$/.test(numeric) ||
    /^([0-9]{1,3})\1+$/.test(numeric) || '01234567890123456789'.includes(numeric) ||
    '98765432109876543210'.includes(numeric);
}

async function renderSections(section) {
  const status = add(section, 'p', 'جارٍ تحميل الصفوف والشعب…');
  status.setAttribute('role', 'status');
  const result = await db.from('class_section_totals').select('*').order('sort_order');
  if (!section.isConnected) return;
  if (result.error || !result.data.length) {
    status.textContent = result.error ? 'تعذر تحميل الصفوف والشعب.' : 'لا توجد شعب معرّفة.';
    return;
  }
  const total = result.data.reduce((sum, item) => sum + Number(item.assigned_count), 0);
  status.textContent = result.data.length + ' شعبة · ' + total + ' طالبًا نشطًا موزعًا';
  const wrapper = add(section, 'div');
  wrapper.className = 'admin-table';
  const table = add(wrapper, 'table');
  table.setAttribute('aria-label', 'أعداد الطلاب حسب الشعبة');
  const header = add(add(table, 'thead'), 'tr');
  for (const label of ['الشعبة', 'عدد الطلاب النشطين', 'العدد في ملف المركز', 'الفرق', 'الكشف']) {
    add(header, 'th', label).scope = 'col';
  }
  const body = add(table, 'tbody');
  for (const item of result.data) {
    const row = add(body, 'tr');
    add(row, 'th', item.name).scope = 'row';
    add(row, 'td', String(item.assigned_count));
    add(row, 'td', String(item.expected_count));
    add(row, 'td', String(item.assigned_count - item.expected_count));
    const roster = button(add(row, 'td'), 'عرض الطلاب', () => openSection('students', item));
    roster.setAttribute('aria-label', 'عرض طلاب ' + item.name);
  }
}

async function start() {
  const retiredDemoKeys = /^(?:forsan:(?:access-preview|directory-preview:v1|structure-preview|student-attendance-preview:v1|system-preview:settings|message-preview:(?:templates|log))$|forsan:(?:admin-preview|monthly-preview|exam-preview:v1|settings-preview):)/;
  try {
    for (const key of Object.keys(localStorage)) if (retiredDemoKeys.test(key)) localStorage.removeItem(key);
  } catch {
    // The live sign-in can proceed when browser storage is restricted.
  }
  if (!supabaseUrl || !supabasePublicKey) {
    status.textContent = 'يلزم ربط مشروع Supabase الخاص بالمركز لتفعيل الدخول والإدارة.';
    return;
  }
  if (typeof globalThis.supabase?.createClient !== 'function') {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js';
      script.integrity = 'sha384-52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV';
      script.crossOrigin = 'anonymous';
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
  }
  db = globalThis.supabase.createClient(supabaseUrl, supabasePublicKey, {
    auth: { storage: sessionStorage, storageKey: 'forsan-admin-session', detectSessionInUrl: false },
  });
  db.auth.onAuthStateChange((event) => {
    if (['INITIAL_SESSION', 'SIGNED_IN', 'SIGNED_OUT'].includes(event)) {
      setTimeout(async () => {
        // Supabase broadcasts events across tabs. Render the session stored in this tab.
        const { data } = await db.auth.getSession();
        if (event === 'INITIAL_SESSION' || data.session?.user.id !== profile?.id || (!data.session && !workspace.hidden)) {
          await loadIdentity(data.session);

        }
      }, 0);
    }
  });

  document.querySelector('#cancel-password-change').addEventListener('click', () => {
    logout.click();
  });
  passwordChange.addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = passwordChange.elements.nextPassword;
    const submit = passwordChange.querySelector('[type="submit"]');
    if (isEasyPassword(input.value) || new TextEncoder().encode(input.value).length > 72) {
      status.textContent = 'اختر كلمة مرور غير 123456 أو تسلسل رقمي سهل التخمين.';
      return;
    }
    submit.disabled = true;
    try {
      const { error } = await db.rpc('finish_worker_password_change', { p_password: input.value });
      if (error) {
        status.textContent = error.code === '22023' ? 'اختر كلمة مرور مختلفة عن المؤقتة.' : 'تعذّر تغيير كلمة المرور. تحقق من الجلسة.';
        return;
      }
      await db.auth.signOut({ scope: 'local' });
      await loadIdentity(null);
      status.textContent = 'تم تغيير كلمة المرور. سجّل الدخول بكلمة المرور الدائمة.';
    } catch {
      status.textContent = 'تعذّر الاتصال. تحقق من الجلسة وحاول مرة أخرى.';
    } finally {
      input.value = '';
      submit.disabled = false;
    }
  });

  async function checkWorkerSession() {
    if (workspace.hidden && passwordChange.hidden) return;
    const version = identityVersion;
    const { data, error } = await db.rpc('worker_account_state');
    if (version !== identityVersion || error || data !== 'disabled') return;
    await loadIdentity(null);
    status.textContent = 'الحساب موقوف أو انتهت الجلسة.';
    await db.auth.signOut({ scope: 'local' });
  }
  const checkSession = () => checkWorkerSession().catch(() => {});
  window.addEventListener('focus', checkSession);
  window.setInterval(checkSession, 20000);

  login.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = authIdentifier(login.elements.login.value);
    if (!email) {
      status.textContent = 'أدخل اسم المستخدم أو رقم الهوية كما عيّنه المركز.';
      return;
    }
    const submit = login.querySelector('button');
    submit.disabled = true;
    status.textContent = 'جارٍ تسجيل الدخول…';
    try {
      const result = await db.auth.signInWithPassword({ email, password: login.elements.password.value });
      if (result.error) status.textContent = 'تعذر تسجيل الدخول. تحقق من بيانات الدخول والاتصال.';
    } catch {
      status.textContent = 'تعذر الاتصال بخدمة تسجيل الدخول. حاول مرة أخرى.';
    } finally {
      login.elements.password.value = '';
      submit.disabled = false;
    }
  });
  logout.addEventListener('click', async () => {
    logout.disabled = true;
    const result = await db.auth.signOut({ scope: 'local' });
    logout.disabled = false;
    if (result.error) status.textContent = 'تعذر تسجيل الخروج. حاول مجددًا.';
  });
}

start().catch(() => {
  status.textContent = 'تعذر تهيئة الإدارة. تحقق من إعداد الاتصال وأعد تحميل الصفحة.';
});








