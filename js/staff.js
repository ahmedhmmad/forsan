// شاشة العاملين: الكادر الإداري والتعليمي مع مربّيات الصفوف وتواريخ التعيين.
(function () {
  var F = FG, esc = F.esc, n = F.n;
  var st = { q: '', category: '', status: 'نشط', flag: '' };
  var CATS = ['الإدارة', 'معلمون'];
  var ACC_ROLES = [['teacher', 'معلم'], ['registrar', 'سكرتارية'], ['manager', 'مدير'], ['superadmin', 'مدير عام']];

  function match(p) {
    if (st.q && F.norm(p.name + ' ' + p.job + ' ' + p.subject).indexOf(F.norm(st.q)) < 0) return false;
    if (st.category && p.category !== st.category) return false;
    if (st.status && p.status !== st.status) return false;
    if (st.flag === 'nophone' && p.phone) return false;
    return true;
  }
  function opt(v, label, cur) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(label) + '</option>'; }

  F.register('staff', function (app, q) {
    var d = F.S.data, canAdd = !F.S.local && F.S.role === 'superadmin', accounts = {}, canView = !F.S.local && (F.S.role === 'superadmin' || F.S.role === 'manager');
    if (q && Object.keys(q).length) st = { q: '', category: q.category || '', status: q.status || '', flag: q.flag || '' };
    function accountCell(p) {
      var a = accounts[p.id];
      if (a) return '<td><span class="tag green" title="' + esc(F.shownName(a.email)) + '">' + esc(F.ROLES[a.role] || a.role) + '</span> <small class="num">' + esc(F.shownName(a.email)) + '</small></td>';
      return '<td><button class="btn sm stf-acc" data-id="' + esc(p.id) + '">إنشاء حساب</button></td>';
    }
    function editCell(p) { return '<td><button class="btn sm stf-edit" data-id="' + esc(p.id) + '">' + (canAdd ? 'تعديل' : 'عرض') + '</button></td>';
    }
    function view() {
      var rows = d.staff.filter(match);
      F.el('stf-body').innerHTML = rows.length ? rows.map(function (p, i) {
        var sec = d.secById[p.homeroomSectionId];
        return '<tr><td class="n">' + n(i + 1) + '</td><td class="nm">' + esc(p.name) + '</td><td>' + esc(p.job || '—') + '</td><td>' + esc(p.subject || p.specialty || '—') + '</td>' +
          '<td><span class="tag ' + (p.category === 'معلمون' ? '' : 'gray') + '">' + esc(p.category) + '</span></td><td>' + (sec ? esc(sec.name) : '—') + '</td><td>' + F.phoneCell(p.phone) + '</td>' +
          '<td class="num">' + esc(F.fmtDate(p.start) || '—') + '</td><td><span class="tag ' + (p.status === 'نشط' ? 'green' : 'gray') + '">' + esc(p.status) + '</span></td>' + (canAdd ? accountCell(p) : '') + (canView ? editCell(p) : '') + '</tr>';
      }).join('') : '<tr><td colspan="' + (9 + (canAdd ? 1 : 0) + (canView ? 1 : 0)) + '" class="empty">لا يوجد عاملون مطابقون للبحث</td></tr>';
      F.el('stf-count').innerHTML = 'عرض ' + n(rows.length) + ' من ' + n(d.staff.length) + ' عاملًا';
      F.el('stf-chips').querySelectorAll('.chip').forEach(function (c) { c.setAttribute('aria-pressed', String(st.category === c.dataset.cat)); });
    }
    app.innerHTML = '<div class="page-head"><div><h2>العاملون</h2><p>الإدارة والمعلمون والإداريون في المركز</p></div><div class="actions">' + (canAdd ? '<button class="btn primary" id="stf-new">+ عامل جديد</button>' : '') + '<button class="btn" id="stf-xlsx">' + F.svg('<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>', 18) + 'تصدير Excel</button><button class="btn" id="stf-pdf">' + F.svg('<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>', 18) + 'تصدير PDF</button></div></div>' +
      '<div id="stf-form-box"></div>' +
      '<div class="chips" id="stf-chips"><button class="chip" data-cat="" aria-pressed="false">الكل<b>' + n(d.staff.length) + '</b></button>' +
      CATS.map(function (c) { return '<button class="chip" data-cat="' + c + '" aria-pressed="false">' + c + '<b>' + n(d.staff.filter(function (p) { return p.category === c; }).length) + '</b></button>'; }).join('') + '</div>' +
      '<div class="filters">' +
        '<label class="field grow"><span>بحث بالاسم أو الوظيفة</span><input id="s-q" type="search" placeholder="اكتب جزءًا من الاسم…" value="' + esc(st.q) + '"></label>' +
        '<label class="field"><span>الحالة</span><select id="s-status">' + opt('', 'الكل', st.status) + opt('نشط', 'نشط', st.status) + opt('غير نشط', 'غير نشط', st.status) + '</select></label>' +
        '<label class="field"><span>تنبيه بيانات</span><select id="s-flag">' + opt('', 'بدون', st.flag) + opt('nophone', 'بلا هاتف', st.flag) + '</select></label>' +
      '</div>' +
      '<div class="table-wrap"><table class="t"><thead><tr><th>#</th><th>الاسم</th><th>الوظيفة</th><th>المادة / التخصص</th><th>الفئة</th><th>مربية صف</th><th>الهاتف</th><th>بداية العمل</th><th>الحالة</th>' + (canAdd ? '<th>رقم الهوية</th>' : '') + (canView ? '<th></th>' : '') + '</tr></thead><tbody id="stf-body"></tbody></table></div>' +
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
    function formHtml() {
      return '<form class="card" id="stf-form" style="margin-bottom:14px"><h3 style="margin-top:0">عامل جديد</h3><div class="filters" style="margin:0 0 8px">' +
        field('f-name', 'الاسم', 'required') +
        '<label class="field"><span>الفئة</span><select id="f-cat">' + CATS.map(function (c) { return opt(c, c, 'معلمون'); }).join('') + '</select></label>' +
        field('f-job', 'الوظيفة', 'placeholder="مثال: معلمة رياضيات"') +
        field('f-subject', 'المادة') + field('f-spec', 'التخصص') + field('f-qual', 'المؤهل') +
        field('f-phone', 'الهاتف', 'dir="ltr" inputmode="tel"') + field('f-start', 'بداية العمل', 'type="date" dir="ltr"') +
        '</div><label style="display:flex;gap:8px;align-items:center;margin:8px 0"><input type="checkbox" id="f-acc"> إنشاء حساب دخول لهذا العامل</label>' +
        '<div class="filters" id="f-acc-box" hidden style="margin:0 0 8px">' + field('f-email', 'اسم المستخدم (رقم الهوية)', 'type="text" dir="ltr" autocapitalize="none" spellcheck="false"') +
        field('f-pass', 'كلمة المرور (8 أحرف على الأقل)', 'type="text" minlength="8" dir="ltr" autocomplete="off"') +
        '<label class="field"><span>الدور</span><select id="f-role">' + ACC_ROLES.map(function (r) { return opt(r[0], r[1], 'teacher'); }).join('') + '</select></label></div>' +
        '<button class="btn primary" type="submit" id="f-save">حفظ</button> <button class="btn" type="button" id="f-cancel">إلغاء</button> <span class="save-state" id="f-msg"></span></form>';
    }
    function fnError(r, done) {
      var res = r.error.context;   // الاستجابة الأصلية تحمل رسالة الدالة بالعربية
      if (res && res.json) res.json().then(function (j) { done(j.error || r.error.message); }, function () { done(r.error.message); });
      else done(r.error.message);
    }
    function openForm() {
      F.el('stf-form-box').innerHTML = formHtml();
      F.el('f-name').focus();
      F.el('f-acc').onchange = function () {
        var on = F.el('f-acc').checked; F.el('f-acc-box').hidden = !on;
        F.el('f-email').required = F.el('f-pass').required = on;
      };
      F.el('f-cancel').onclick = function () { F.el('stf-form-box').innerHTML = ''; };
      F.el('stf-form').onsubmit = function (e) {
        e.preventDefault();
        var btn = F.el('f-save'), msg = F.el('f-msg'), name = F.el('f-name').value.trim(), cat = F.el('f-cat').value, wantAcc = F.el('f-acc').checked;
        var row = { id: crypto.randomUUID(), name: name, category: cat, is_teacher: cat === 'معلمون', job: F.el('f-job').value.trim(), specialty: F.el('f-spec').value.trim(),
          subject: F.el('f-subject').value.trim(), qualification: F.el('f-qual').value.trim(), phone: F.el('f-phone').value.trim(), status: 'نشط', start_date: F.el('f-start').value || null };
        function fail(t) { btn.disabled = false; msg.textContent = ''; alert('تعذّر التنفيذ: ' + t); }
        function added(note) {
          d.staff.push({ id: row.id, name: row.name, category: row.category, isTeacher: row.is_teacher, job: row.job, specialty: row.specialty, subject: row.subject,
            qualification: row.qualification, phone: row.phone, status: row.status, start: row.start_date || '', end: '', homeroomSectionId: null });
          d.staffById[row.id] = d.staff[d.staff.length - 1];
          if (wantAcc && !note) accounts[row.id] = { email: F.toEmail(F.el('f-email').value), role: F.el('f-role').value };
          F.el('stf-form-box').innerHTML = ''; st.q = ''; st.category = ''; st.status = 'نشط'; F.el('s-q').value = ''; F.el('s-status').value = 'نشط'; view();
          if (note) alert(note);
        }
        btn.disabled = true; msg.textContent = 'جارٍ الحفظ…';
        F.S.sb.from('staff').insert(row).then(function (r) {
          if (r.error) return fail(r.error.message);
          if (!wantAcc) return added();
          msg.textContent = 'جارٍ إنشاء الحساب…';
          F.S.sb.functions.invoke('create-user', { body: { email: F.toEmail(F.el('f-email').value), password: F.el('f-pass').value, full_name: name, role: F.el('f-role').value, staff_id: row.id } }).then(function (r2) {
            if (!r2.error) return added();
            fnError(r2, function (t) { added('أُضيف العامل لكن تعذّر إنشاء الحساب: ' + t + '\nيمكنك إنشاء حسابه من شاشة المستخدمين وربطه بسجله.'); });
          });
        });
      };
    }
    // تعديل بيانات العامل (المدير العام) أو عرضها (المدير): بيانات staff + التفاصيل الشخصية staff_details
    var DETAIL_KEYS = ['whatsapp', 'housing_rent', 'prev_work_gaza', 'prev_work_egypt', 'experience_years', 'prev_grades', 'talents', 'committee', 'marital_status', 'children_count', 'supports_family', 'health_condition', 'martyr_in_family', 'financial_status', 'feedback'];
    function openStaffEditor(p) {
      var sb = F.S.sb, ro = !canAdd;
      Promise.all([sb.from('staff').select('*').eq('id', p.id).single(), sb.from('staff_details').select('*').eq('staff_id', p.id).maybeSingle()]).then(function (r) {
        if (r[0].error) return alert('تعذّر تحميل بيانات العامل: ' + r[0].error.message);
        if (r[1].error) return alert('تعذّر تحميل التفاصيل: ' + r[1].error.message);
        var v = Object.assign({}, r[0].data, r[1].data || {});
        var yn = [['', '—'], ['نعم', 'نعم'], ['لا', 'لا']];
        F.openEditor({
          title: ro ? 'بيانات العامل' : 'تعديل بيانات العامل', sub: p.name, readonly: ro, values: v,
          groups: [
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
          ],
          onSave: function (x) {
            var base = { name: x.name, category: x.category, is_teacher: x.category === 'معلمون', status: x.status, job: x.job, subject: x.subject, qualification: x.qualification, specialty: x.specialty,
              start_date: x.start_date, end_date: x.end_date, national_id: x.national_id, birth_date: x.birth_date, phone: x.phone, address: x.address };
            var det = { staff_id: p.id }; DETAIL_KEYS.forEach(function (k) { det[k] = x[k]; });
            function msg(e) { return /staff_national_id_uq|duplicate key/i.test(e.message) ? 'رقم الهوية مسجّل لعامل آخر' : e.message; }
            return sb.from('staff').update(base).eq('id', p.id).select('id').then(function (u) {
              if (u.error) return { error: msg(u.error) };
              if (!u.data || !u.data.length) return { error: 'لم يُحفظ التعديل (لا تملك الصلاحية؟)' };
              return sb.from('staff_details').upsert(det, { onConflict: 'staff_id' }).select('staff_id').then(function (w) {
                if (w.error) return { error: 'حُفظت البيانات الأساسية لكن تعذّر حفظ التفاصيل: ' + w.error.message };
                p.name = base.name; p.category = base.category; p.isTeacher = base.is_teacher; p.status = base.status; p.job = base.job; p.subject = base.subject;
                p.qualification = base.qualification; p.specialty = base.specialty; p.start = base.start_date || ''; p.end = base.end_date || ''; p.phone = base.phone;
                view();
              });
            });
          },
        });
      });
    }
    function openAccountForm(p) {
      F.el('stf-form-box').innerHTML = '<form class="card" id="acc-form" style="margin-bottom:14px"><h3 style="margin-top:0">إنشاء حساب دخول: ' + esc(p.name) + '</h3><div class="filters" style="margin:0 0 8px">' +
        field('a-email', 'اسم المستخدم (رقم الهوية)', 'type="text" dir="ltr" required autocapitalize="none" spellcheck="false"') + field('a-pass', 'كلمة المرور (8 أحرف على الأقل)', 'type="text" minlength="8" dir="ltr" autocomplete="off" required') +
        '<label class="field"><span>الدور</span><select id="a-role">' + ACC_ROLES.map(function (r) { return opt(r[0], r[1], p.category === 'معلمون' ? 'teacher' : 'registrar'); }).join('') + '</select></label></div>' +
        '<button class="btn primary" type="submit" id="a-save">إنشاء الحساب</button> <button class="btn" type="button" id="a-cancel">إلغاء</button> <span class="save-state" id="a-msg"></span></form>';
      F.el('acc-form').scrollIntoView({ block: 'nearest' }); F.el('a-email').focus();
      F.el('a-cancel').onclick = function () { F.el('stf-form-box').innerHTML = ''; };
      F.el('acc-form').onsubmit = function (e) {
        e.preventDefault();
        var btn = F.el('a-save'), email = F.toEmail(F.el('a-email').value), role = F.el('a-role').value; btn.disabled = true; F.el('a-msg').textContent = 'جارٍ الإنشاء…';
        F.S.sb.functions.invoke('create-user', { body: { email: email, password: F.el('a-pass').value, full_name: p.name, role: role, staff_id: p.id } }).then(function (r) {
          if (!r.error) { accounts[p.id] = { email: email, role: role }; F.el('stf-form-box').innerHTML = ''; return view(); }
          fnError(r, function (t) { btn.disabled = false; F.el('a-msg').textContent = ''; alert('تعذّر التنفيذ: ' + t); });
        });
      };
    }
    if (canAdd) {
      F.el('stf-new').onclick = openForm;
      F.el('stf-body').onclick = function (e) {
        var b = e.target.closest('.stf-acc, .stf-edit'); if (!b) return;
        var p = d.staffById[b.dataset.id]; if (!p) return;
        if (b.classList.contains('stf-edit')) openStaffEditor(p); else openAccountForm(p);
      };
      F.S.sb.from('profiles').select('email,role,staff_id').not('staff_id', 'is', null).then(function (r) {
        if (r.error) return;   // تعذّر معرفة الحسابات القائمة: ستظهر أزرار «إنشاء حساب» لكل العاملين
        r.data.forEach(function (x) { accounts[x.staff_id] = x; });
        view();
      });
    } else if (canView) {
      F.el('stf-body').onclick = function (e) {
        var b = e.target.closest('.stf-edit'); if (!b) return;
        var p = d.staffById[b.dataset.id]; if (p) openStaffEditor(p);
      };
    }
    view();
  });
})();
