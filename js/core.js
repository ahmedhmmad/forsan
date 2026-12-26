// النواة: الحالة العامة، تحميل البيانات، أدوات مساعدة، التوجيه (hash router).
// كل الملفات تشترك في نطاق عام واحد؛ نستعمل كائنًا واحدًا FG لتفادي تعارض الأسماء.
window.FG = (function () {
  var CFG = window.APP_CONFIG;
  var NAV = [
    ['home', 'الرئيسية', '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'],
    ['students', 'الطلاب', '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5"/><path d="M22 9v6"/>'],
    ['forms', 'النماذج', '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h7"/>'],
    ['staff', 'العاملون', '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 14c2.8 0 4.6 1.8 4.6 4.5"/>'],
    ['grades', 'الدرجات', '<path d="M5 3h11l4 4v14H5z"/><path d="M15 3v5h5"/><path d="M8.5 13l2 2 4-4.5"/><path d="M8.5 18h7"/>'],
    ['reports', 'التقارير', '<path d="M4 20V4M4 20h16"/><path d="M8 16v-4M12.5 16V8M17 16v-6"/>'],
    ['supervision', 'الإشراف', '<path d="M9 4h6v3H9zM7 5H5v16h14V5h-2"/><path d="M8.5 14l2.3 2.3 4.7-5"/>'],
    ['psych', 'الدعم النفسي', '<path d="M12 20s-8-4.6-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15.4 12 20 12 20z"/>'],
    ['myeval', 'تقييمي', '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8z"/>'],
    ['myleave', 'إجازاتي', '<path d="M5 5h14v15H5z"/><path d="M8.5 3v4M15.5 3v4M5 10h14"/><path d="M9 15h6"/>'],
    ['homeroom', 'حضور شعبتي', '<path d="M5 5h14v15H5z"/><path d="M8.5 3v4M15.5 3v4M5 10h14"/><path d="M9 15l2 2 4-4"/>'],
    ['guardians', 'أولياء الأمور', '<circle cx="8" cy="7" r="3"/><circle cx="17" cy="10" r="2.2"/><path d="M2.5 20c0-3.6 2.4-6 5.5-6s5.5 2.4 5.5 6M14 20c0-2.6 1.2-4.2 3-4.2s3.5 1.6 3.5 4.2"/>'],
    ['users', 'المستخدمون', '<path d="M12 3l8 3v5c0 5-3.4 8.4-8 10-4.6-1.6-8-5-8-10V6z"/><path d="M9 12l2 2 4-4"/>'],
    ['settings', 'الإعدادات', '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'],
  ];
  var ROLES = { superadmin: 'مدير عام', manager: 'مدير', registrar: 'سكرتارية', teacher: 'معلم', supervisor: 'مشرف تربوي', pending: 'بانتظار التفعيل' };
  // الصلاحية التي تفتح كل شاشة (تكفي واحدة، و[] لكل حساب مفعّل). هذا للعرض فقط؛ الحماية الفعلية في supabase/17_permissions.sql
  // الدور مفتاح مجموعة: أساسية أو أنشأها المدير العام. قائمة الصلاحيات وأسماؤها في js/permissions.js
  var ACCESS = {
    home: [], homeroom: [], students: ['students.view'], forms: ['forms.view'], affairs: ['affairs.view'], staff: ['staff.view'], grades: ['grades.view', 'grades.own'], reports: ['reports.view'],
    supervision: ['supervision.view'], psych: ['psych.view'], myeval: ['supervision.own'], myleave: ['leave.own'], guardians: ['superadmin'], users: ['superadmin'], settings: ['superadmin'],   // affairs ليست شاشة: هي تبويبات الحضور وما بعده في «الطلاب». 'superadmin' ليست صلاحية تُمنح: للمدير العام وحده
  };
  var ICONS = {
    students: NAV[1][2], affairs: '<path d="M5 5h14v15H5z"/><path d="M8.5 3v4M15.5 3v4M5 10h14"/><path d="M9 15l2 2 4-4"/>', staff: NAV[3][2], sections: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/>',
    teacher: '<path d="M3 4h18v12H3z"/><path d="M8 20h8M12 16v4"/><circle cx="9" cy="9" r="1.6"/><path d="M13 8.5h5M13 12h4"/>',
    grades: NAV[4][2], visits: NAV[6][2],
  };
  // access: صلاحيات المستخدم في كل دور له { الدور: [مفاتيح] }. legacy: لم يُشغَّل الملف 17 بعد، فالصلاحيات هي الافتراضية
  var S = { data: null, pages: {}, current: null, sb: null, user: null, role: null, roles: [], access: {}, groups: [], legacy: false, profile: null, assign: [], local: false };
  function allows(role, page) {
    if (!ACCESS[page] || role === 'pending') return false;
    if (role === 'superadmin') return page !== 'myeval';
    return !ACCESS[page].length || ACCESS[page].some(function (k) { return (S.access[role] || []).indexOf(k) > -1; });
  }
  // «حضور شعبتي» تفتح لكل حساب، وتظهر في القائمة لمربي شعبة فقط (js/homeroom.js)
  // «إجازاتي» لمن حسابه مربوط بسجل عامل
  function shown(page) { if (page === 'forms') return !S.local; if (page === 'myleave') return !!(S.profile && S.profile.staff_id); return page !== 'homeroom' || !!(S.data && S.profile && S.profile.staff_id && S.data.sections.some(function (x) { return x.homeroomStaffId === S.profile.staff_id; })); }
  function has(perm) { return S.role === 'superadmin' || (S.access[S.role] || []).indexOf(perm) > -1; }
  function can(page) { return !!S.role && allows(S.role, page); }
  // لمن له أكثر من دور (profiles.extra_roles): يعمل بدور واحد في كل مرة هو S.role، وكل أدواره في S.roles.
  // القائمة تعرض شاشات كل الأدوار، وفتح شاشة ليست للدور الحالي ينقله تلقائيًا إلى الدور الذي يملكها.
  function roleFor(page) { return can(page) ? S.role : S.roles.filter(function (r) { return allows(r, page); })[0] || null; }
  var ROLE_KEY = 'fursan.role', savers = [];   // savers: {save, drop} من الشاشات ذات الحفظ التلقائي، تُستدعى قبل تبديل الدور
  function remember(role) { try { if (role) sessionStorage.setItem(ROLE_KEY, role); else sessionStorage.removeItem(ROLE_KEY); } catch (e) { /* التخزين ممنوع: يبدأ بالدور الأساسي */ } }
  function remembered() { try { return sessionStorage.getItem(ROLE_KEY); } catch (e) { return null; } }
  // يحفظ ما لم يُحفظ قبل ترك الشاشة، وإن تعذّر يسأل. ترجع Promise<bool>: هل نتابع؟
  function settle() {
    return Promise.all(savers.map(function (x) { return x.save(); })).then(function (r) {
      if (r.indexOf(false) < 0) return true;
      if (!confirm('لم يُحفظ آخر تعديل. الانتقال الآن يفقده. هل تريد المتابعة؟')) return false;
      savers.forEach(function (x) { x.drop(); }); return true;
    });
  }
  // إعادة تحميل كاملة كي لا تبقى بيانات الدور السابق في أي شاشة
  function switchRole(role) {
    if (S.switching) return;
    S.switching = true;
    settle().then(function (ok) {
      if (!ok) { S.switching = false; history.replaceState(null, '', S.hash || '#/home'); renderUser(); renderNav(S.current); return; }
      remember(role);
      if (!allows(role, parseHash().page)) history.replaceState(null, '', '#/home');
      location.reload();
    });
  }
  // الدور الإضافي يُرسل مع طلبات البيانات فقط، وmy_role() في القاعدة تتحقق أنه ممنوح فعلًا (01_foundation.sql)
  function roleFetch(input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || String(input);
    if (S.profile && S.role !== S.profile.role && url.indexOf('/rest/v1/') > -1) {
      init = Object.assign({}, init); init.headers = new Headers(init.headers || (input && input.headers) || {}); init.headers.set('x-act-role', S.role);
    }
    return fetch(input, init);
  }

  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function n(v) { return '<span class="num">' + Number(v).toLocaleString('en-US') + '</span>'; }
  function svg(path, size, extra) { return '<svg viewBox="0 0 24 24" width="' + (size || 22) + '" height="' + (size || 22) + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ' + (extra || '') + ' aria-hidden="true">' + path + '</svg>'; }
  function norm(s) {
    return String(s == null ? '' : s).replace(/[ً-ٟـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim().toLowerCase();
  }
  function fmtDate(iso) { return iso ? iso.split('-').reverse().join('/') : ''; }
  function plural(count, one, two, few, many) { return count === 1 ? one : count === 2 ? two : count <= 10 ? count + ' ' + few : count + ' ' + many; }
  function el(id) { return document.getElementById(id); }
  function download(name, text, type) {
    var blob = new Blob(['﻿' + text], { type: type || 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function csv(rows) {
    return rows.map(function (r) { return r.map(function (c) { c = String(c == null ? '' : c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(','); }).join('\r\n');
  }
  // رقم هاتف للعرض/الاتصال/واتساب (مصر)
  function phoneCell(p) {
    if (!p) return '<span class="tag gray">غير مسجّل</span>';
    return '<span style="white-space:nowrap"><a class="num" href="tel:' + esc(p) + '">' + esc(p) + '</a> <a class="tag green" target="_blank" rel="noopener" href="https://wa.me/2' + esc(p) + '" title="مراسلة عبر واتساب">واتساب</a></span>';
  }

  // ----- تحميل البيانات -----
  // محلي: ملف data/school.json (بلا تسجيل دخول). سحابي: جداول Supabase، بقدر الصلاحيات: المعلم لا يصله إلا طلاب شعبه (بلا هواتف).
  function finish(d) {
    var secById = {}, staffById = {};
    d.sections.forEach(function (x) { secById[x.id] = x; });
    d.staff.forEach(function (p) { staffById[p.id] = p; });
    d.students.forEach(function (st) { if (st.status === 'غير نشط') st.status = 'موقوف';   // الاسم القديم قبل ملف 12
      var x = secById[st.sectionId]; st.section = x ? x.name : ''; st.stage = x ? x.stage : ''; });
    d.secById = secById; d.staffById = staffById; d.center = CFG.CENTER;
    S.data = d; return d;
  }
  function rows(r) { if (r.error) throw new Error(r.error.message); return r.data || []; }
  function loadData() {
    if (S.local) {
      return fetch(CFG.DATA_URL + '?v=' + window.APP_BUILD).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(finish);
    }
    var q = S.sb, none = Promise.resolve({ data: [] }), own = has('grades.own') && S.role !== 'superadmin';
    return Promise.all([
      q.from('sections').select('*').order('sort'),
      has('students.view') ? q.from('students').select('*').order('name').range(0, 4999) : own ? q.rpc('my_students') : none,
      // جدول العاملين فيه أرقام الهويات، فمن لا يحق له ملف العامل يقرأ القائمة من supervisor_staff
      !has('staff.view') ? none : has('staff.private') || (S.legacy && S.role === 'registrar') ? q.from('staff').select('*').order('name').range(0, 999) : q.rpc('supervisor_staff'),
      own ? q.from('teacher_classes').select('section_id,subject').eq('user_id', S.user.id) : none,
    ]).then(function (r) {
      S.assign = rows(r[3]);
      return finish({
        sections: rows(r[0]).map(function (x) {
          return { id: x.id, order: x.sort, name: x.name, level: x.level, stage: x.stage, gender: x.gender, track: x.track, homeroom: x.homeroom, homeroomStaffId: x.homeroom_staff_id,
            planned: { total: x.planned_total, male: x.planned_male, female: x.planned_female } };
        }),
        students: rows(r[1]).map(function (x) { return { id: x.id, name: x.name, gender: x.gender || '', phone: x.phone || '', status: x.status, sectionId: x.section_id, sectionInferred: !!x.section_inferred }; }),
        staff: rows(r[2]).map(function (x) {
          return { id: x.id, name: x.name, category: x.category, isTeacher: x.is_teacher, job: x.job, specialty: x.specialty, subject: x.subject, qualification: x.qualification,
            phone: x.phone, status: x.status, start: x.start_date || '', end: x.end_date || '', homeroomSectionId: x.homeroom_section_id };
        }),
      });
    });
  }

  // ----- التوجيه -----
  function parseHash() {
    var h = location.hash.replace(/^#\/?/, ''), q = {}, i = h.indexOf('?');
    if (i > -1) { h.slice(i + 1).split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) q[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ''); }); h = h.slice(0, i); }
    if (h === 'affairs') { h = 'students'; q.tab = q.tab || 'today'; }   // رابط قديم: «شؤون الطلاب» صارت تبويبات في «الطلاب»
    return { page: h || 'home', q: q };
  }
  function go(page, q) {
    var qs = q ? '?' + Object.keys(q).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(q[k]); }).join('&') : '';
    location.hash = '#/' + page + qs;
  }
  function renderNav(cur) {
    el('nav').innerHTML = NAV.filter(function (x) { return !!roleFor(x[0]) && shown(x[0]); }).map(function (x) {
      return '<a href="#/' + x[0] + '"' + (x[0] === cur ? ' aria-current="page"' : '') + '>' + svg(x[2], 22) + '<span>' + x[1] + '</span></a>';
    }).join('');
  }
  function route() {
    if (!S.role || S.role === 'pending' || S.mustChange) return;   // قبل الدخول تتولى الشاشة showLogin/showPending
    var r = parseHash(), page = S.pages[r.page] ? r.page : 'home', role = roleFor(page);
    if (role && role !== S.role) return switchRole(role);
    S.hash = location.hash;
    S.current = page; renderNav(page); document.body.classList.remove('nav-open');
    var app = el('app'); app.onclick = null;
    if (!S.data) { app.innerHTML = '<div class="loading">جارٍ تحميل البيانات…</div>'; return; }
    if (!can(page)) { app.innerHTML = '<div class="card empty"><h3>لا تملك صلاحية لهذه الشاشة</h3><p><a href="#/home">العودة إلى الرئيسية</a></p></div>'; return; }
    try { S.pages[page](app, r.q); window.scrollTo(0, 0); }
    catch (e) { app.innerHTML = '<div class="card empty">تعذّر عرض الشاشة: ' + esc(e.message) + '</div>'; if (window.console) console.error(e); }
  }
  function register(name, fn) { S.pages[name] = fn; }

  // ----- الدخول -----
  function setAuthMode(on) { document.body.classList.toggle('auth-mode', on); }
  function renderUser() {
    var u = el('userbar'); if (!u) return;
    if (S.local) { u.innerHTML = '<span class="side-note">وضع محلي تجريبي: بلا تسجيل دخول، والدرجات تُحفظ في هذا المتصفح فقط.</span>'; return; }
    var name = (S.profile && S.profile.full_name) || (S.user && shownName(S.user.email)) || '';
    var roleHtml = S.roles.length > 1 && !S.mustChange ? '<label class="role-pick"><small>تعمل الآن بصفة</small><select id="role-sel">' + S.roles.map(function (r) { return '<option value="' + r + '"' + (r === S.role ? ' selected' : '') + '>' + esc(ROLES[r]) + '</option>'; }).join('') + '</select></label>' : '<small>' + esc(ROLES[S.role] || '') + '</small>';
    u.innerHTML = '<div class="who"><b>' + esc(name) + '</b>' + roleHtml + '</div><button type="button" class="btn sm" id="pw-open">كلمة المرور</button> <button type="button" class="btn sm" id="logout-btn">تسجيل الخروج</button>';
    el('logout-btn').onclick = function () { settle().then(function (ok) { if (ok) S.sb.auth.signOut(); }); };
    el('pw-open').onclick = function () { settle().then(function (ok) { if (ok) showChangePassword(false); }); };
    if (el('role-sel')) el('role-sel').onchange = function () { switchRole(this.value); };
  }
  // اسم المستخدم ⇄ البريد الداخلي. من كتب «@» يُعامل كبريد كامل، وإلا أُضيف نطاق LOGIN_DOMAIN.
  // قيمة احتياطية: لو بقيت نسخة قديمة من config.js في ذاكرة المتصفح بلا LOGIN_DOMAIN
  function loginDomain() { return CFG.LOGIN_DOMAIN || 'ahmedhmmad.github.io'; }
  function toEmail(u) {
    u = String(u || '').trim().toLowerCase().replace(/[٠-٩]/g, function (c) { return String(c.charCodeAt(0) - 1632); }).replace(/[۰-۹]/g, function (c) { return String(c.charCodeAt(0) - 1776); });
    return u.indexOf('@') > -1 ? u : u + '@' + loginDomain();
  }
  function shownName(email) { var suf = '@' + loginDomain(); email = String(email || ''); return email.slice(-suf.length) === suf ? email.slice(0, -suf.length) : email; }
  function validUser(u) { return /^[a-z0-9._-]+$/.test(u) || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(u); }
  function resetSession() { S.mustChange = false; S.user = S.profile = S.role = S.data = null; S.roles = []; S.access = {}; S.groups = []; S.assign = []; remember(null); el('userbar').innerHTML = ''; }
  function showLogin(msg) {
    resetSession(); setAuthMode(true);
    el('app').innerHTML = '<form class="card login" id="login-form"><h2>تسجيل الدخول</h2><p class="save-state">أدخل بيانات حسابك في لوحة إدارة المركز.</p>' +
      (msg ? '<div class="alert">' + esc(msg) + '</div>' : '') +
      '<label class="field"><span>اسم المستخدم</span><input id="lg-email" type="text" autocomplete="username" required dir="ltr" autocapitalize="none" spellcheck="false"></label>' +
      '<label class="field"><span>كلمة المرور</span><input id="lg-pass" type="password" autocomplete="current-password" required dir="ltr"></label>' +
      '<button class="btn primary" type="submit" id="lg-btn">دخول</button><a href="#/parents">دخول أولياء الأمور</a></form>';
    el('login-form').onsubmit = function (e) {
      e.preventDefault();
      var btn = el('lg-btn'); btn.disabled = true; btn.textContent = 'جارٍ الدخول…';
      S.sb.auth.signInWithPassword({ email: toEmail(el('lg-email').value), password: el('lg-pass').value }).then(function (r) {
        if (r.error || !r.data.session) { showLogin('البريد أو كلمة المرور غير صحيحة'); return; }
        afterLogin(r.data.session);
      }).catch(function () { showLogin('تعذّر الاتصال بالخادم'); });
    };
  }
  // تغيير كلمة المرور: إجباري عند أول دخول (profiles.must_change_password)، واختياري من شريط المستخدم.
  function showChangePassword(force) {
    S.mustChange = !!force; setAuthMode(true); renderUser();
    el('app').innerHTML = '<form class="card login" id="pw-form"><h2>' + (force ? 'غيّر كلمة المرور للمتابعة' : 'تغيير كلمة المرور') + '</h2>' +
      '<p class="save-state">' + (force ? 'دخلتَ بكلمة المرور المؤقتة. اختر كلمة مرور خاصة بك قبل استخدام الموقع.' : 'اختر كلمة مرور جديدة.') + '</p>' +
      '<div class="alert" id="pw-err" hidden></div>' +
      '<label class="field"><span>كلمة المرور الجديدة (8 أحرف على الأقل)</span><input id="pw1" type="password" autocomplete="new-password" required minlength="8" dir="ltr"></label>' +
      '<label class="field"><span>أعد كتابة كلمة المرور</span><input id="pw2" type="password" autocomplete="new-password" required minlength="8" dir="ltr"></label>' +
      '<button class="btn primary" type="submit" id="pw-btn">حفظ ومتابعة</button> ' + (force ? '' : '<button class="btn" type="button" id="pw-cancel">إلغاء</button> ') +
      '<button class="btn" type="button" id="pw-out">تسجيل الخروج</button></form>';
    el('pw1').focus();
    el('pw-out').onclick = function () { S.sb.auth.signOut(); };
    if (!force) el('pw-cancel').onclick = function () { start(); };
    function bad(t) { var b = el('pw-err'); b.textContent = t; b.hidden = false; el('pw-btn').disabled = false; el('pw-btn').textContent = 'حفظ ومتابعة'; }
    el('pw-form').onsubmit = function (e) {
      e.preventDefault();
      var p1 = el('pw1').value, p2 = el('pw2').value, uname = shownName(S.user.email);
      if (p1.length < 8) return bad('كلمة المرور 8 أحرف على الأقل');
      if (p1 !== p2) return bad('كلمتا المرور غير متطابقتين');
      if (p1 === '123456' || p1 === uname || p1.split('').every(function (c) { return c === p1[0]; })) return bad('كلمة المرور ضعيفة: اختر كلمة لا يسهل تخمينها');
      var btn = el('pw-btn'); btn.disabled = true; btn.textContent = 'جارٍ الحفظ…'; el('pw-err').hidden = true;
      S.sb.auth.updateUser({ password: p1 }).then(function (r) {
        if (r.error) return bad(/different from the old/i.test(r.error.message) ? 'يجب أن تختلف كلمة المرور الجديدة عن الحالية' : 'تعذّر تغيير كلمة المرور: ' + r.error.message);
        return S.sb.rpc('password_changed').then(function (r2) {
          if (r2.error) return bad('غُيّرت كلمة المرور لكن تعذّر حفظ ذلك: ' + r2.error.message);
          S.mustChange = false; if (S.profile) S.profile.must_change_password = false; start();
        });
      }).catch(function () { bad('تعذّر الاتصال بالخادم'); });
    };
  }
  function showPending() {
    setAuthMode(true); renderUser();
    el('app').innerHTML = '<div class="card login"><h2>حسابك بانتظار التفعيل</h2><p>تم إنشاء الحساب، لكن الإدارة لم تحدّد صلاحياتك بعد. تواصل مع مدير النظام ثم أعد تحميل الصفحة.</p><button class="btn" id="logout-btn2">تسجيل الخروج</button></div>';
    el('logout-btn2').onclick = function () { S.sb.auth.signOut(); };
  }
  // صلاحيات المستخدم وأسماء المجموعات. قبل تشغيل الملف 17 يعمل الموقع بالأدوار الأساسية وصلاحياتها المعتادة
  function loadAccess() {
    var base = Object.keys(FG.PERM_DEFAULTS).map(function (k) { return { key: k, name: ROLES[k], perms: FG.PERM_DEFAULTS[k], builtin: true }; });
    S.access = {}; S.groups = base; S.legacy = false;
    if (S.role === 'pending') return Promise.resolve();
    return Promise.all([S.sb.rpc('my_access'), S.sb.from('user_groups').select('key,name,builtin,sort').order('sort').order('name')]).then(function (r) {
      if (r[0].error && /PGRST202|42883/.test(r[0].error.code || '')) { S.legacy = true; S.access = FG.PERM_DEFAULTS; return; }
      S.access = r[0].error ? rows(r[0]) : r[0].data; S.groups = rows(r[1]);
      S.groups.forEach(function (g) { ROLES[g.key] = g.name; });
    });
  }
  // المجموعات بصيغة خيارات [مفتاح، اسم]، ثم المدير العام
  function groupOptions() { return S.groups.map(function (g) { return [g.key, g.name]; }).concat([['superadmin', ROLES.superadmin]]); }
  function afterLogin(session) {
    S.user = session.user; setAuthMode(true);
    el('app').innerHTML = '<div class="loading">جارٍ التحقق من الحساب…</div>';
    S.sb.from('profiles').select('*').eq('id', S.user.id).single().then(function (r) {
      if (r.error) throw new Error(r.error.message);
      S.profile = r.data; S.role = r.data.role;
      return loadAccess();
    }).then(function () {
      S.roles = [S.role].concat(S.role === 'pending' ? [] : (S.profile.extra_roles || []).filter(function (x) { return x !== S.role && S.access[x]; }));
      if (S.roles.indexOf(remembered()) > -1) S.role = remembered();
      S.role = roleFor(parseHash().page) || S.role;
      if (S.profile.must_change_password) return showChangePassword(true);
      if (S.role === 'pending') return showPending();
      return start();
    }).catch(function (e) { showLogin('تعذّر قراءة الحساب: ' + e.message); });
  }
  function start() {
    setAuthMode(false); renderUser(); renderNav(parseHash().page);
    el('app').innerHTML = '<div class="loading">جارٍ تحميل البيانات…</div>';
    return loadData().then(function () { route(); }).catch(function (e) {
      el('app').innerHTML = '<div class="card empty"><h3>تعذّر تحميل البيانات</h3><p>' + (S.local ? 'شغّل <b class="num">npm run data</b> لإنشاء ملف البيانات، وافتح الموقع عبر <b class="num">npm run serve</b>.' : 'تأكد من تشغيل ملفات SQL واستيراد البيانات (docs/SETUP.md).') + '</p><p class="num">' + esc(e.message) + '</p></div>';
    });
  }

  // الصفحات التي تعمل بلا حساب: رابط مربي الفصل، وصفحة ولي الأمر برمز أو بدونه. الانتقال منها أو إليها يعيد تحميل الصفحة
  function linkKey() { var r = parseHash(); return r.page === 'parents' || (r.page === 'homeroom' && r.q.k) ? r.page + '?' + (r.q.k || '') : ''; }
  function boot() {
    var now = new Date(), c = CFG.CENTER;
    el('side-year').textContent = CFG.SCHOOL_YEAR; el('mast-year').textContent = CFG.SCHOOL_YEAR;
    el('mast-date').textContent = now.toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    el('mast-sub').innerHTML = [c.place, 'الفترة ' + c.shift, c.days].map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('');
    el('menu-btn').onclick = function () { document.body.classList.toggle('nav-open'); };
    el('side-scrim').onclick = function () { document.body.classList.remove('nav-open'); };
    var link = linkKey();
    window.addEventListener('hashchange', function () { if (linkKey() !== link) location.reload(); else if (!link) route(); });
    if (!CFG.SUPABASE_URL || !CFG.SUPABASE_ANON_KEY) { S.local = true; S.role = 'superadmin'; S.roles = ['superadmin']; return start(); }
    if (!window.supabase) { el('app').innerHTML = '<div class="card empty">تعذّر تحميل مكتبة Supabase (تحقق من الاتصال بالإنترنت).</div>'; return; }
    if (link) {   // رابط مربي الفصل أو صفحة ولي الأمر: بلا حساب، ولا يمس دخولًا محفوظًا في المتصفح
      S.sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
      var pub = parseHash();
      setAuthMode(true); (pub.page === 'parents' ? FG.PARENTS : FG.HR).open(el('app'), pub.q.k || ''); return;
    }
    S.sb = FG.sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { global: { fetch: roleFetch } });
    S.sb.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_OUT') showLogin(); });
    S.sb.auth.getSession().then(function (r) { if (r.data.session) afterLogin(r.data.session); else showLogin(); });
  }

  return { toEmail: toEmail, shownName: shownName, validUser: validUser, CFG: CFG, S: S, can: can, has: has, shown: shown, NAV: NAV, groupOptions: groupOptions, savers: savers, ROLES: ROLES, esc: esc, n: n, svg: svg, ICONS: ICONS, norm: norm, fmtDate: fmtDate, el: el, download: download, csv: csv, phoneCell: phoneCell, register: register, go: go, boot: boot, plural: plural };
})();
