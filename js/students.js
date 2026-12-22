// شاشة الطلاب: بحث وفلاتر وجدول وبطاقة تفاصيل وتصدير CSV.
(function () {
  var F = FG, esc = F.esc, n = F.n, PAGE = 50;
  var st = { q: '', stage: '', section: '', gender: '', status: 'نشط', flag: '', page: 1 };   // الموقوفون مخفيون افتراضيًا

  var FLAGS = { inferred: 'شعبة مستنتجة', nophone: 'بلا هاتف ولي أمر', nogender: 'بلا جنس' };
  function match(s) { return (!st.status || s.status === st.status) && matchRest(s); }
  function matchRest(s) {
    if (st.q) {
      var q = F.norm(st.q);
      if (F.norm(s.name).indexOf(q) < 0 && s.phone.indexOf(st.q.trim()) < 0) return false;
    }
    if (st.stage && s.stage !== st.stage) return false;
    if (st.section && s.sectionId !== st.section) return false;
    if (st.gender && s.gender !== st.gender) return false;
    if (st.flag === 'inferred' && !s.sectionInferred) return false;
    if (st.flag === 'nophone' && s.phone) return false;
    if (st.flag === 'nogender' && s.gender) return false;
    return true;
  }
  function opt(v, label, cur) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(label) + '</option>'; }

  function tag(s) { return '<span class="tag ' + (s.status === 'نشط' ? 'green' : 'red') + '">' + esc(s.status) + '</span>'; }

  // إيقاف الطالب أو إعادة تفعيله: تتغير الحالة فقط، وتبقى الشعبة والدرجات وكل البيانات
  function setStatus(s, status, btn, done) {
    var off = status === 'موقوف';
    if (!confirm(off ? 'إيقاف الطالب «' + s.name + '»؟\n\nلن يظهر في كشوف المعلمين والرصد والإحصاءات، وتبقى بياناته ودرجاته محفوظة، ويمكن إعادة تفعيله في أي وقت.'
      : 'إعادة تفعيل الطالب «' + s.name + '»؟\n\nسيعود إلى ' + (s.section ? 'شعبته (' + s.section + ')' : 'سجل النشطين (بلا شعبة)') + ' بدرجاته السابقة.')) return;
    btn.disabled = true;
    function fail(m) { btn.disabled = false; alert('لم تتغير حالة الطالب: ' + m); }
    F.S.sb.from('students').update({ status: status }).eq('id', s.id).select('id').then(function (r) {
      if (r.error) return fail(r.error.message);
      if (!r.data || !r.data.length) return fail('لا تملك الصلاحية؟');
      s.status = status; done(); refresh();
    }, function (e) { fail(e.message || String(e)); });
  }

  function detail(s) {
    var d = F.S.data, sec = d.secById[s.sectionId], hr = sec && d.staffById[sec.homeroomStaffId];
    var dlg = document.createElement('dialog');
    dlg.innerHTML = '<div class="dlg-head"><div><h3>' + esc(s.name) + '</h3><small>' + esc(s.section || 'بلا شعبة') + '</small></div><button class="dlg-x" aria-label="إغلاق">×</button></div><div class="dlg-body">' +
      '<div><span>المرحلة</span><b>' + esc(s.stage || '—') + '</b></div><div><span>الشعبة</span><b>' + esc(s.section || '—') + (s.sectionInferred ? ' <span class="tag amber">مستنتجة</span>' : '') + '</b></div>' +
      '<div><span>الجنس</span><b>' + esc(s.gender || '—') + '</b></div><div><span>الحالة</span><b>' + tag(s) + '</b></div>' +
      '<div class="full"><span>هاتف ولي الأمر</span><b>' + F.phoneCell(s.phone) + '</b></div>' +
      '<div class="full"><span>مربية الصف</span><b>' + esc(sec ? (hr ? hr.name : sec.homeroom) : '—') + '</b></div>' +
      (!F.S.local && F.S.role === 'superadmin' ? '<div class="full"><button class="btn primary" id="stu-edit">تعديل بيانات الطالب</button> <button class="btn' + (s.status === 'موقوف' ? '' : ' danger') + '" id="stu-status">' + (s.status === 'موقوف' ? 'إعادة تفعيل الطالب' : 'إيقاف الطالب') + '</button></div>' : '') + '</div>';
    document.body.appendChild(dlg);
    dlg.querySelector('.dlg-x').onclick = function () { dlg.close(); };
    dlg.addEventListener('close', function () { dlg.remove(); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    var eb = dlg.querySelector('#stu-edit');
    if (eb) eb.onclick = function () { dlg.close(); editStudent(s); };
    var sb = dlg.querySelector('#stu-status');
    if (sb) sb.onclick = function () { setStatus(s, s.status === 'موقوف' ? 'نشط' : 'موقوف', sb, function () { dlg.close(); }); };
    dlg.showModal();
  }

  var refresh = function () {};
  // إضافة طالب جديد (s = null) أو تعديل طالب قائم
  function editStudent(s) {
    var d = F.S.data, isNew = !s;
    if (isNew) s = { id: crypto.randomUUID(), name: '', gender: '', phone: '', status: 'نشط', sectionId: '', sectionInferred: false };
    F.openEditor({
      title: isNew ? 'إضافة طالب جديد' : 'تعديل بيانات الطالب', sub: isNew ? '' : s.name,
      values: { name: s.name, gender: s.gender, phone: s.phone, status: s.status, section_id: s.sectionId || '' },
      groups: [{ fields: [
        { k: 'name', label: 'اسم الطالب', required: true, full: true },
        { k: 'section_id', label: 'الشعبة', type: 'select', options: [['', '— بلا شعبة —']].concat(d.sections.map(function (x) { return [x.id, x.name]; })) },
        { k: 'status', label: 'الحالة', type: 'select', options: [['نشط', 'نشط'], ['موقوف', 'موقوف']] },
        { k: 'gender', label: 'الجنس', type: 'select', options: [['', '— غير محدد —'], ['ذكر', 'ذكر'], ['أنثى', 'أنثى']] },
        { k: 'phone', label: 'هاتف ولي الأمر', dir: 'ltr' },
      ] }],
      onSave: function (v) {
        var row = { name: v.name, gender: v.gender, phone: v.phone, status: v.status, section_id: v.section_id || null };
        if ((v.section_id || '') !== (s.sectionId || '')) row.section_inferred = false;   // الشعبة صارت مؤكدة يدويًا
        if (isNew) row = Object.assign({ id: s.id, section_inferred: false }, row);
        var q = isNew ? F.S.sb.from('students').insert(row).select('id') : F.S.sb.from('students').update(row).eq('id', s.id).select('id');
        return q.then(function (r) {
          if (r.error) return { error: r.error.message };
          if (!r.data || !r.data.length) return { error: 'لم يُحفظ (لا تملك الصلاحية؟)' };
          var sec = d.secById[row.section_id];
          s.name = row.name; s.gender = row.gender; s.phone = row.phone; s.status = row.status; s.sectionId = row.section_id;
          s.section = sec ? sec.name : ''; s.stage = sec ? sec.stage : '';
          if ('section_inferred' in row) s.sectionInferred = false;
          if (isNew) { d.students.push(s); alert('أُضيف الطالب «' + s.name + '» — ' + (s.section || 'بلا شعبة') + '.\nإن لم يظهر في القائمة فراجع الفلاتر (الشعبة/الحالة).'); }
          refresh();
        });
      },
    });
  }

  F.register('students', function (app, q) {
    var d = F.S.data;
    if (q && Object.keys(q).length) { st = { q: '', stage: q.stage || '', section: q.section || '', gender: q.gender || '', status: q.status || 'نشط', flag: q.flag || '', page: 1 }; }
    function view() {
      var rows = d.students.filter(match), pages = Math.max(1, Math.ceil(rows.length / PAGE));
      if (st.page > pages) st.page = pages;
      var from = (st.page - 1) * PAGE, slice = rows.slice(from, from + PAGE);
      F.el('stu-body').innerHTML = slice.length ? slice.map(function (s, i) {
        return '<tr class="click" data-id="' + esc(s.id) + '"><td class="n">' + n(from + i + 1) + '</td><td class="nm">' + esc(s.name) + '</td><td>' + esc(s.section || '—') + (s.sectionInferred ? ' <span class="tag amber" title="الشعبة غير مسجلة في الملف وتم استنتاجها">مستنتجة</span>' : '') + '</td><td>' + esc(s.stage || '—') + '</td>' +
          '<td>' + esc(s.gender || '—') + '</td><td>' + F.phoneCell(s.phone) + '</td><td>' + tag(s) + '</td></tr>';
      }).join('') : '<tr><td colspan="7" class="empty">لا يوجد طلاب مطابقون للبحث</td></tr>';
      var hidden = st.status === 'نشط' ? d.students.filter(function (s) { return s.status === 'موقوف' && matchRest(s); }).length : 0;
      F.el('stu-count').innerHTML = 'عرض ' + n(rows.length ? from + 1 : 0) + '–' + n(from + slice.length) + ' من ' + n(rows.length) + ' طالبًا' + (hidden ? ' · موقوفون مطابقون غير معروضين: ' + n(hidden) : '');
      F.el('stu-pager').innerHTML = pages > 1 ? '<button class="btn sm" id="pg-prev"' + (st.page <= 1 ? ' disabled' : '') + '>السابق</button><span>صفحة ' + n(st.page) + ' من ' + n(pages) + '</span><button class="btn sm" id="pg-next"' + (st.page >= pages ? ' disabled' : '') + '>التالي</button>' : '';
      if (pages > 1) { F.el('pg-prev').onclick = function () { st.page--; view(); }; F.el('pg-next').onclick = function () { st.page++; view(); }; }
      var chips = F.el('stu-chips'); chips.querySelectorAll('.chip').forEach(function (c) { c.setAttribute('aria-pressed', String(st.stage === c.dataset.stage)); c.querySelector('b').innerHTML = n(d.students.filter(function (s) { return (!st.status || s.status === st.status) && (!c.dataset.stage || s.stage === c.dataset.stage); }).length); });
      F.el('stu-active').innerHTML = n(d.students.filter(function (s) { return s.status === 'نشط'; }).length);
      F.el('stu-body').querySelectorAll('tr[data-id]').forEach(function (tr) { tr.onclick = function (e) { if (e.target.closest('a')) return; detail(d.students.find(function (s) { return s.id === tr.dataset.id; })); }; });
      view.rows = rows;
    }
    refresh = view;
    var stages = F.CFG.STAGES;
    app.innerHTML = '<div class="page-head"><div><h2>الطلاب</h2><p>سجل طلاب المركز وبيانات التواصل مع أولياء الأمور</p></div><div class="actions">' + (!F.S.local && F.S.role === 'superadmin' ? '<button class="btn primary" id="stu-new">+ طالب جديد</button>' : '') + '<button class="btn" id="stu-xlsx">' + F.svg('<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>', 18) + 'تصدير Excel</button><button class="btn" id="stu-pdf">' + F.svg('<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>', 18) + 'تصدير PDF</button></div></div>' +
      '<div class="alert" style="margin-bottom:14px"><span>هذا سجل الطلاب النشطين فعليًا (<span id="stu-active"></span>)، وهو يختلف عن الأعداد المعتمدة في ملف الصفوف (' + n(d.sections.reduce(function (a, x) { return a + x.planned.total; }, 0)) + '). مطابقة السجل ستكون في شاشة مخصّصة لاحقًا.</span></div>' +
      '<div class="chips" id="stu-chips"><button class="chip" data-stage="" aria-pressed="false">الكل<b></b></button>' +
      stages.map(function (g) { return '<button class="chip" data-stage="' + g + '" aria-pressed="false">' + g + '<b></b></button>'; }).join('') + '</div>' +
      '<div class="filters">' +
        '<label class="field grow"><span>بحث بالاسم أو الهاتف</span><input id="f-q" type="search" placeholder="اكتب جزءًا من الاسم…" value="' + esc(st.q) + '"></label>' +
        '<label class="field"><span>الشعبة</span><select id="f-section">' + opt('', 'كل الشعب', st.section) + d.sections.map(function (s) { return opt(s.id, s.name, st.section); }).join('') + '</select></label>' +
        '<label class="field"><span>الجنس</span><select id="f-gender">' + opt('', 'الكل', st.gender) + opt('ذكر', 'ذكور', st.gender) + opt('أنثى', 'إناث', st.gender) + '</select></label>' +
        '<label class="field"><span>الحالة</span><select id="f-status">' + opt('', 'الكل', st.status) + opt('نشط', 'نشط', st.status) + opt('موقوف', 'موقوف', st.status) + '</select></label>' +
        '<label class="field"><span>تنبيه بيانات</span><select id="f-flag">' + opt('', 'بدون', st.flag) + Object.keys(FLAGS).map(function (k) { return opt(k, FLAGS[k], st.flag); }).join('') + '</select></label>' +
      '</div>' +
      '<div class="table-wrap"><table class="t"><thead><tr><th>#</th><th>اسم الطالب</th><th>الشعبة</th><th>المرحلة</th><th>الجنس</th><th>هاتف ولي الأمر</th><th>الحالة</th></tr></thead><tbody id="stu-body"></tbody></table></div>' +
      '<div class="pager"><span id="stu-count"></span><div class="actions" id="stu-pager"></div></div>';
    var bind = function (id, key) { F.el(id).oninput = F.el(id).onchange = function (e) { st[key] = e.target.value; st.page = 1; view(); }; };
    bind('f-q', 'q'); bind('f-section', 'section'); bind('f-gender', 'gender'); bind('f-status', 'status'); bind('f-flag', 'flag');
    F.el('stu-chips').onclick = function (e) { var c = e.target.closest('.chip'); if (!c) return; st.stage = c.dataset.stage; st.page = 1; view(); };
    function stuRows() {
      var rows = d.students.filter(match);
      return [['الاسم', 'الشعبة', 'المرحلة', 'الجنس', 'هاتف ولي الأمر', 'الحالة']].concat(rows.map(function (s) { return [s.name, s.section, s.stage, s.gender, s.phone, s.status]; }));
    }
    if (F.el('stu-new')) F.el('stu-new').onclick = function () { editStudent(null); };
    F.el('stu-xlsx').onclick = function () { F.exportXlsx('students', 'سجل الطلاب', stuRows()); };
    F.el('stu-pdf').onclick = function () { F.exportPdf('سجل الطلاب', stuRows()); };
    view();
  });
})();
