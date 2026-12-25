// شاشة العاملين: الكادر الإداري والتعليمي مع مربّيات الصفوف وتواريخ التعيين.
(function () {
  var F = FG, esc = F.esc, n = F.n;
  var st = { q: '', category: '', status: 'نشط', flag: '' };
  var CATS = ['الإدارة', 'معلمون'];

  function match(p) {
    if (st.q && F.norm(p.name + ' ' + p.job + ' ' + p.subject).indexOf(F.norm(st.q)) < 0) return false;
    if (st.category && p.category !== st.category) return false;
    if (st.status && p.status !== st.status) return false;
    if (st.flag === 'nophone' && p.phone) return false;
    return true;
  }
  function opt(v, label, cur) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(label) + '</option>'; }

  F.register('staff', function (app, q) {
    // acc: حسابات الدخول للمدير العام وحده، مهما كانت صلاحيات العاملين
    var d = F.S.data, on = !F.S.local, canAdd = on && F.has('staff.add'), canEdit = on && F.has('staff.edit'), canView = on && F.has('staff.private'), acc = on && F.S.role === 'superadmin', accounts = {};
    var att = on && F.has('staff.att_view'), lv = on && F.has('leave.approve'), tab = q && ((att && q.tab === 'attendance') || (lv && q.tab === 'leave') || (acc && q.tab === 'homeroom')) ? q.tab : '';
    var tabs = [['', 'قائمة العاملين']].concat(att ? [['attendance', 'الحضور والغياب']] : [], lv ? [['leave', 'طلبات الإجازة']] : [], acc ? [['homeroom', 'مربو الصفوف']] : []);
    var TABS = tabs.length < 2 ? '' : '<div class="tabs af-tabs no-print" role="tablist">' + tabs.map(function (t) {
      return '<a class="tab" role="tab" href="#/staff' + (t[0] ? '?tab=' + t[0] : '') + '" aria-selected="' + (t[0] === tab) + '"' + (t[0] === 'leave' ? ' data-leave' : '') + '>' + t[1] + '</a>'; }).join('') + '</div>';
    // العدد المنتظر على التبويب (بعد رسم الشاشة)
    if (lv && TABS) F.LEAVE.pending().then(function (k) { var a = app.querySelector('[data-leave]'); if (a && k) a.textContent = 'طلبات الإجازة (' + k + ')'; }).catch(function () {});
    if (tab === 'attendance') {   // التبويب في js/staff-attendance.js
      app.innerHTML = '<div class="page-head no-print"><div><h2>العاملون</h2><p>حضور العاملين وغيابهم وتأخيرهم</p></div></div>' + TABS + '<div id="stf-att"></div>';
      return F.SATT.tab(F.el('stf-att'), q);
    }
    if (tab === 'leave') {   // التبويب في js/leave.js
      app.innerHTML = '<div class="page-head"><div><h2>العاملون</h2><p>طلبات الإجازة وإذن الحصص</p></div></div>' + TABS + '<div id="stf-lv"></div>';
      return F.LEAVE.adminTab(F.el('stf-lv'));
    }
    if (tab === 'homeroom') {   // التبويب في js/homeroom.js
      app.innerHTML = '<div class="page-head"><div><h2>العاملون</h2><p>اختر المعلم وعلّم صفوفه، فيسجّل حضور طلابها وحدها.</p></div></div>' + TABS + '<div id="stf-hr"></div>';
      return F.HR.adminTab(F.el('stf-hr'));
    }
    if (q && Object.keys(q).length) st = { q: '', category: q.category || '', status: q.status || '', flag: q.flag || '' };
    function accountCell(p) {
      var a = accounts[p.id];
      if (a) return '<td><span class="tag green" title="' + esc(F.shownName(a.email)) + '">' + esc([a.role].concat(a.extra_roles || []).map(function (r) { return F.ROLES[r] || r; }).join(' + ')) + '</span> <small class="num">' + esc(F.shownName(a.email)) + '</small></td>';
      return '<td><button class="btn sm stf-acc" data-id="' + esc(p.id) + '">إنشاء حساب</button></td>';
    }
    function editCell(p) { return '<td><button class="btn sm stf-edit" data-id="' + esc(p.id) + '">' + (canEdit ? 'تعديل' : 'عرض') + '</button></td>';
    }
    function view() {
      var rows = d.staff.filter(match);
      F.el('stf-body').innerHTML = rows.length ? rows.map(function (p, i) {
        var secs = d.sections.filter(function (s) { return s.homeroomStaffId === p.id; }).map(function (s) { return s.name; }).join('، ') || (d.secById[p.homeroomSectionId] || {}).name;
        return '<tr><td class="n">' + n(i + 1) + '</td><td class="nm">' + esc(p.name) + '</td><td>' + esc(p.job || '—') + '</td><td>' + esc(p.subject || p.specialty || '—') + '</td>' +
          '<td><span class="tag ' + (p.category === 'معلمون' ? '' : 'gray') + '">' + esc(p.category) + '</span></td><td>' + esc(secs || '—') + '</td><td>' + F.phoneCell(p.phone) + '</td>' +
          '<td class="num">' + esc(F.fmtDate(p.start) || '—') + '</td><td><span class="tag ' + (p.status === 'نشط' ? 'green' : 'gray') + '">' + esc(p.status) + '</span></td>' + (acc ? accountCell(p) : '') + (canView ? editCell(p) : '') + '</tr>';
      }).join('') : '<tr><td colspan="' + (9 + (acc ? 1 : 0) + (canView ? 1 : 0)) + '" class="empty">لا يوجد عاملون مطابقون للبحث</td></tr>';
      F.el('stf-count').innerHTML = 'عرض ' + n(rows.length) + ' من ' + n(d.staff.length) + ' عاملًا';
      F.el('stf-chips').querySelectorAll('.chip').forEach(function (c) { c.setAttribute('aria-pressed', String(st.category === c.dataset.cat)); });
    }
    app.innerHTML = '<div class="page-head"><div><h2>العاملون</h2><p>الإدارة والمعلمون والإداريون في المركز</p></div><div class="actions">' + (canAdd ? '<button class="btn primary" id="stf-new">+ عامل جديد</button>' : '') + '<button class="btn" id="stf-xlsx">' + F.svg('<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>', 18) + 'تصدير Excel</button><button class="btn" id="stf-pdf">' + F.svg('<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>', 18) + 'تصدير PDF</button></div></div>' +
      TABS + '<div id="stf-form-box"></div>' +
      '<div class="chips" id="stf-chips"><button class="chip" data-cat="" aria-pressed="false">الكل<b>' + n(d.staff.length) + '</b></button>' +
      CATS.map(function (c) { return '<button class="chip" data-cat="' + c + '" aria-pressed="false">' + c + '<b>' + n(d.staff.filter(function (p) { return p.category === c; }).length) + '</b></button>'; }).join('') + '</div>' +
      '<div class="filters">' +
        '<label class="field grow"><span>بحث بالاسم أو الوظيفة</span><input id="s-q" type="search" placeholder="اكتب جزءًا من الاسم…" value="' + esc(st.q) + '"></label>' +
        '<label class="field"><span>الحالة</span><select id="s-status">' + opt('', 'الكل', st.status) + opt('نشط', 'نشط', st.status) + opt('غير نشط', 'غير نشط', st.status) + '</select></label>' +
        '<label class="field"><span>تنبيه بيانات</span><select id="s-flag">' + opt('', 'بدون', st.flag) + opt('nophone', 'بلا هاتف', st.flag) + '</select></label>' +
      '</div>' +
      '<div class="table-wrap"><table class="t"><thead><tr><th>#</th><th>الاسم</th><th>الوظيفة</th><th>المادة / التخصص</th><th>الفئة</th><th>مربي صف</th><th>الهاتف</th><th>بداية العمل</th><th>الحالة</th>' + (acc ? '<th>رقم الهوية</th>' : '') + (canView ? '<th></th>' : '') + '</tr></thead><tbody id="stf-body"></tbody></table></div>' +
      '<div class="pager"><span id="stf-count"></span></div>';
    var bind = function (id, key) { F.el(id).oninput = F.el(id).onchange = function (e) { st[key] = e.target.value; view(); }; };
    bind('s-q', 'q'); bind('s-status', 'status'); bind('s-flag', 'flag');
    F.el('stf-chips').onclick = function (e) { var c = e.target.closest('.chip'); if (!c) return; st.category = c.dataset.cat; view(); };
    function stfRows() {
      return [['الاسم', 'الوظيفة', 'المادة/التخصص', 'الفئة', 'الهاتف', 'بداية العمل', 'الحالة']].concat(d.staff.filter(match).map(function (p) { return [p.name, p.job, p.subject || p.specialty, p.category, p.phone, p.start, p.status]; }));
    }
    F.el('stf-xlsx').onclick = function () { F.exportXlsx('staff', 'سجل العاملين', stfRows()); };
    F.el('stf-pdf').onclick = function () { F.exportPdf('سجل العاملين', stfRows()); };
    function field(id, label, extra) { return '<label class="field"><span>' + label + '</span><input id="' + id + '" ' + (extra || '') + '></label>'; }
    function fnError(r, done) {
      var res = r.error.context;   // الاستجابة الأصلية تحمل رسالة الدالة بالعربية
      if (res && res.json) res.json().then(function (j) { done(j.error || r.error.message); }, function () { done(r.error.message); });
      else done(r.error.message);
    }
    var DETAIL_KEYS = ['whatsapp', 'housing_rent', 'prev_work_gaza', 'prev_work_egypt', 'experience_years', 'prev_grades', 'talents', 'committee', 'marital_status', 'children_count', 'supports_family', 'health_condition', 'martyr_in_family', 'financial_status', 'feedback'];
    var DEFAULT_PASS = '123456';   // كلمة مؤقتة: يُجبر صاحب الحساب على تغييرها عند أول دخول
    // إضافة عامل (isNew) أو تعديل بياناته أو عرضها، كلٌّ بصلاحيته: بيانات staff + التفاصيل الشخصية staff_details
    function openStaffEditor(p, isNew) {
      var sb = F.S.sb, ro = !isNew && !canEdit;
      if (isNew) { p = { id: crypto.randomUUID(), name: '' }; return build({ category: 'معلمون', status: 'نشط', account_password: DEFAULT_PASS }); }
      Promise.all([sb.from('staff').select('*').eq('id', p.id).single(), sb.from('staff_details').select('*').eq('staff_id', p.id).maybeSingle()]).then(function (r) {
        if (r[0].error) return alert('تعذّر تحميل بيانات العامل: ' + r[0].error.message);
        if (r[1].error) return alert('تعذّر تحميل التفاصيل: ' + r[1].error.message);
        build(Object.assign({}, r[0].data, r[1].data || {}));
      });
      function build(v) {
        var groups = [
          { title: 'البيانات الأساسية', fields: [
            { k: 'name', label: 'الاسم رباعي', required: true, full: true },
            { k: 'category', label: 'الفئة', type: 'select', options: CATS.map(function (c) { return [c, c]; }) },
            { k: 'status', label: 'الحالة', type: 'select', options: [['نشط', 'نشط'], ['غير نشط', 'غير نشط']] },
            { k: 'job', label: 'المسمى في مدرسة فرسان الغد' }, { k: 'subject', label: 'المادة' },
            { k: 'qualification', label: 'المؤهل العلمي' }, { k: 'specialty', label: 'التخصص في الشهادة' },
            { k: 'start_date', label: 'بداية العمل', type: 'date', dir: 'ltr' }, { k: 'end_date', label: 'نهاية العمل', type: 'date', dir: 'ltr' },
          ] },
          { title: 'الهوية والتواصل', fields: [
            { k: 'national_id', label: 'رقم الهوية (اسم المستخدم)', dir: 'ltr', pattern: /^[0-9]{8,14}$/, patternMsg: 'رقم الهوية: أرقام فقط (من 8 إلى 14 رقمًا)' },
            { k: 'birth_date', label: 'تاريخ الميلاد', type: 'date', dir: 'ltr' },
            { k: 'phone', label: 'جوال اتصال', dir: 'ltr' }, { k: 'whatsapp', label: 'واتساب يبدأ ب00', dir: 'ltr' },
            { k: 'address', label: 'العنوان بالتفصيل', full: true },
          ] },
          { title: 'الخبرة والاهتمامات', fields: [
            { k: 'prev_work_gaza', label: 'العمل السابق في غزة', type: 'textarea', full: true },
            { k: 'prev_work_egypt', label: 'العمل السابق في مصر', type: 'textarea', full: true },
            { k: 'experience_years', label: 'عدد سنوات الخبرة', type: 'number' }, { k: 'prev_grades', label: 'الصفوف التي درستها قبل ذلك؟' },
            { k: 'talents', label: 'الجوانب التي تبدع فيها إلى جانب التدريس', type: 'textarea', full: true },
            { k: 'committee', label: 'اللجنة التي ترغب في الانضمام إليها في المدرسة', full: true },
          ] },
          { title: 'الحالة الاجتماعية والمعيشية', fields: [
            { k: 'housing_rent', label: 'ايجار السكن' }, { k: 'marital_status', label: 'الحالة الاجتماعية' },
            { k: 'children_count', label: 'عدد الأولاد في مصر', type: 'number' },
            { k: 'supports_family', label: 'هل أنت معيل لأسرتك في مصر؟' },
            { k: 'health_condition', label: 'هل تعاني من مرض معين أو أحد أفراد أسرتك؟', type: 'textarea', full: true },
            { k: 'martyr_in_family', label: 'هل عندك شهيد من الدرجة الأولى (أب-أم-إخوة-أبناء)؟', full: true },
            { k: 'financial_status', label: 'الوضع المادي الحالي في مصر', type: 'textarea', full: true },
          ] },
          { title: 'الملاحظات', fields: [
            { k: 'feedback', label: 'رأيك في وضع المدرسة وهل عندك ملاحظات أو مقترحات تودّ إيصالها للإدارة؟', type: 'textarea', full: true },
          ] },
        ];
        if (isNew && acc) groups.push({ title: 'حساب الدخول (اختياري)', fields: [
          { k: 'account_role', label: 'إنشاء حساب في مجموعة', type: 'select', options: [['', '— بلا حساب —']].concat(F.groupOptions()) },
          { k: 'account_password', label: 'كلمة المرور المؤقتة (8 أحرف على الأقل)', dir: 'ltr' },
        ] });
        F.openEditor({
          title: isNew ? 'إضافة عامل جديد' : ro ? 'بيانات العامل' : 'تعديل بيانات العامل', sub: !isNew ? p.name : acc ? 'اسم المستخدم للدخول = رقم الهوية، وتُطلب كلمة مرور جديدة عند أول دخول' : 'حساب الدخول ينشئه المدير العام', readonly: ro, values: v, groups: groups,
          onSave: function (x) {
            var base = { name: x.name, category: x.category, is_teacher: x.category === 'معلمون', status: x.status, job: x.job, subject: x.subject, qualification: x.qualification, specialty: x.specialty,
              start_date: x.start_date, end_date: x.end_date, national_id: x.national_id, birth_date: x.birth_date, phone: x.phone, address: x.address };
            var det = { staff_id: p.id }; DETAIL_KEYS.forEach(function (k) { det[k] = x[k]; });
            function msg(e) { return /staff_national_id_uq|duplicate key/i.test(e.message) ? 'رقم الهوية مسجّل لعامل آخر' : e.message; }
            if (isNew && x.account_role) {
              if (!x.national_id) return { error: 'رقم الهوية مطلوب لإنشاء الحساب (هو اسم المستخدم)' };
              if ((x.account_password || '').length < 8) return { error: 'كلمة المرور المؤقتة 8 أحرف على الأقل' };
            }
            var q = isNew ? sb.from('staff').insert(Object.assign({ id: p.id }, base)).select('id') : sb.from('staff').update(base).eq('id', p.id).select('id');
            return q.then(function (u) {
              if (u.error) return { error: msg(u.error) };
              if (!u.data || !u.data.length) return { error: 'لم يُحفظ (لا تملك الصلاحية؟)' };
              return sb.from('staff_details').upsert(det, { onConflict: 'staff_id' }).select('staff_id').then(function (w) {
                var detErr = w.error ? 'حُفظت البيانات الأساسية لكن تعذّر حفظ التفاصيل: ' + w.error.message : '';
                if (isNew) {
                  d.staff.push({ id: p.id, name: base.name, category: base.category, isTeacher: base.is_teacher, job: base.job, specialty: base.specialty, subject: base.subject,
                    qualification: base.qualification, phone: base.phone, status: base.status, start: base.start_date || '', end: base.end_date || '', homeroomSectionId: null });
                  d.staffById[p.id] = d.staff[d.staff.length - 1];
                  st.q = ''; st.category = ''; st.status = 'نشط'; F.el('s-q').value = ''; F.el('s-status').value = 'نشط';
                } else {
                  p.name = base.name; p.category = base.category; p.isTeacher = base.is_teacher; p.status = base.status; p.job = base.job; p.subject = base.subject;
                  p.qualification = base.qualification; p.specialty = base.specialty; p.start = base.start_date || ''; p.end = base.end_date || ''; p.phone = base.phone;
                }
                view();
                if (detErr) { alert(detErr); return; }
                if (!(isNew && x.account_role)) return;
                var email = F.toEmail(x.national_id);
                return F.createAccount({ email: email, password: x.account_password, full_name: x.name, role: x.account_role, staff_id: p.id }).then(function (r2) {
                  if (!r2.error || r2.error.created) { accounts[p.id] = { email: email, role: r2.error ? 'pending' : x.account_role }; view(); if (r2.error) alert('أُضيف العامل. ' + r2.error.message); return; }
                  return new Promise(function (done) { fnError(r2, function (t) { alert('أُضيف العامل لكن تعذّر إنشاء الحساب: ' + t + '\nيمكنك إنشاؤه من زر «إنشاء حساب» في الجدول.'); done(); }); });
                });
              });
            });
          },
        });
      }
    }
    function openAccountForm(p) {
      F.el('stf-form-box').innerHTML = '<form class="card" id="acc-form" style="margin-bottom:14px"><h3 style="margin-top:0">إنشاء حساب دخول: ' + esc(p.name) + '</h3><div class="filters" style="margin:0 0 8px">' +
        field('a-email', 'اسم المستخدم (رقم الهوية)', 'type="text" dir="ltr" required autocapitalize="none" spellcheck="false"') + field('a-pass', 'كلمة المرور (8 أحرف على الأقل)', 'type="text" minlength="8" dir="ltr" autocomplete="off" required') +
        '<label class="field"><span>المجموعة</span><select id="a-role">' + F.groupOptions().map(function (r) { return opt(r[0], r[1], p.category === 'معلمون' ? 'teacher' : 'registrar'); }).join('') + '</select></label></div>' +
        '<button class="btn primary" type="submit" id="a-save">إنشاء الحساب</button> <button class="btn" type="button" id="a-cancel">إلغاء</button> <span class="save-state" id="a-msg"></span></form>';
      F.el('acc-form').scrollIntoView({ block: 'nearest' }); F.el('a-email').focus();
      F.el('a-cancel').onclick = function () { F.el('stf-form-box').innerHTML = ''; };
      F.el('acc-form').onsubmit = function (e) {
        e.preventDefault();
        var btn = F.el('a-save'), email = F.toEmail(F.el('a-email').value), role = F.el('a-role').value; btn.disabled = true; F.el('a-msg').textContent = 'جارٍ الإنشاء…';
        F.createAccount({ email: email, password: F.el('a-pass').value, full_name: p.name, role: role, staff_id: p.id }).then(function (r) {
          if (!r.error || r.error.created) { accounts[p.id] = { email: email, role: r.error ? 'pending' : role }; F.el('stf-form-box').innerHTML = ''; view(); if (r.error) alert(r.error.message); return; }
          fnError(r, function (t) { btn.disabled = false; F.el('a-msg').textContent = ''; alert('تعذّر التنفيذ: ' + t); });
        });
      };
    }
    if (canAdd) F.el('stf-new').onclick = function () { openStaffEditor(null, true); };
    F.el('stf-body').onclick = function (e) {
      var b = e.target.closest('.stf-acc, .stf-edit'); if (!b) return;
      var p = d.staffById[b.dataset.id]; if (!p) return;
      if (b.classList.contains('stf-edit')) openStaffEditor(p); else openAccountForm(p);
    };
    if (acc) {
      F.S.sb.from('profiles').select('*').not('staff_id', 'is', null).then(function (r) {
        if (r.error || !F.el('stf-body')) return;   // غادر الشاشة، أو تعذّر معرفة الحسابات القائمة: ستظهر أزرار «إنشاء حساب» لكل العاملين
        r.data.forEach(function (x) { accounts[x.staff_id] = x; });
        view();
      });
    }
    view();
  });
})();
