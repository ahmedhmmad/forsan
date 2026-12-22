// الطلاب: تبويب القائمة (بحث وفلاتر وتصدير)، وبطاقة بيانات الطالب ونموذج تعديلها. التبويبات وصفحة الطالب في js/affairs.js.
(function () {
  var F = FG, esc = F.esc, n = F.n, PAGE = 50;
  var st = { q: '', stage: '', section: '', gender: '', status: 'نشط', flag: '', page: 1 };   // الموقوفون مخفيون افتراضيًا

  var FLAGS = { inferred: 'شعبة مستنتجة', nophone: 'بلا هاتف ولي أمر', nogender: 'بلا جنس', review: 'مبدئي أو يحتاج مراجعة' };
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
    if (st.flag === 'review' && !F.STU.needsReview(s)) return false;
    return true;
  }
  function opt(v, label, cur) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(label) + '</option>'; }

  function tag(s) { return '<span class="tag ' + (s.status === 'نشط' ? 'green' : s.status === 'مبدئي' ? 'amber' : 'red') + '">' + esc(s.status) + '</span>'; }

  // إيقاف الطالب أو إعادة تفعيله: تتغير الحالة فقط، وتبقى الشعبة والدرجات وكل البيانات
  function setStatus(s, status, btn) {
    var off = status === 'موقوف';
    if (!confirm(off ? 'إيقاف الطالب «' + s.name + '»؟\n\nلن يظهر في كشوف المعلمين والرصد والإحصاءات، وتبقى بياناته ودرجاته محفوظة، ويمكن إعادة تفعيله في أي وقت.'
      : 'تحويل الطالب «' + s.name + '» إلى نشط؟\n\nسيظهر في ' + (s.section ? 'شعبته (' + s.section + ')' : 'سجل النشطين (بلا شعبة)') + ' بدرجاته السابقة.')) return;
    btn.disabled = true;
    function fail(m) { btn.disabled = false; alert('لم تتغير حالة الطالب: ' + m); }
    F.S.sb.from('students').update({ status: status }).eq('id', s.id).select('id').then(function (r) {
      if (r.error) return fail(r.error.message);
      if (!r.data || !r.data.length) return fail('لا تملك الصلاحية؟');
      s.status = status; refresh();
    }, function (e) { fail(e.message || String(e)); });
  }

  // ملف الطالب الكامل (الهوية والأسرة والصحة…) لمن يملك الاطلاع عليه: مطوي، ويبقى مفتوحًا أثناء التنقل بين الطلاب إن فتحه المستخدم
  var fileOpen = false;
  function fileHtml(box, s) {
    var x = F.STU.of(s.id), edit = !F.S.local && F.has('students.edit');
    box.innerHTML = (x.review_notes ? '<div class="alert"><span><b>يحتاج مراجعة:</b> ' + esc(x.review_notes) + '</span>' + (edit ? '<button class="btn sm" id="stu-reviewed">تمت المراجعة</button>' : '') + '</div>' : '') +
      '<details' + (fileOpen ? ' open' : '') + '><summary>ملف الطالب الكامل</summary><div class="stu-file">' + F.STU.GROUPS.map(function (g) {
      return '<h4>' + esc(g.title) + '</h4>' + g.fields.map(function (f) {
        var v = x[f.k]; v = v == null || v === '' ? '—' : f.type === 'date' ? v.split('-').reverse().join('/') : String(v);
        if (f.k === 'birth_date' && x[f.k]) v += ' (' + F.STU.age(x[f.k]) + ' سنة)';
        return '<div' + (f.full ? ' class="full"' : '') + '><span>' + esc(f.label) + '</span><b' + (f.dir ? ' dir="ltr"' : '') + '>' + esc(v) + '</b></div>';
      }).join('');
    }).join('') + '</div></details>';
    box.querySelector('details').ontoggle = function () { fileOpen = this.open; };
    var rb = box.querySelector('#stu-reviewed');
    if (rb) rb.onclick = function () {
      rb.disabled = true;
      F.S.sb.from('student_details').update({ review_notes: '' }).eq('student_id', s.id).select('student_id').then(function (r) {
        if (r.error || !r.data || !r.data.length) { rb.disabled = false; return alert('لم تُحفظ المراجعة: ' + (r.error ? r.error.message : 'لا تملك الصلاحية؟')); }
        x.review_notes = ''; fileHtml(box, s);
      }, function (e) { rb.disabled = false; alert('لم تُحفظ المراجعة: ' + (e.message || e)); });
    };
  }

  // بطاقة البيانات أعلى صفحة الطالب (js/affairs.js)، وتحتها سجل حضوره
  function card(box, s) {
    var d = F.S.data, sec = d.secById[s.sectionId], hr = sec && d.staffById[sec.homeroomStaffId], canEdit = !F.S.local && F.has('students.edit');
    function cell(label, html) { return '<div><span>' + label + '</span><b>' + html + '</b></div>'; }
    refresh = F.AFF.reload;
    box.innerHTML = '<div class="af-stu"><h3>' + esc(s.name) + ' ' + tag(s) + '</h3><div class="actions">' +
        (!F.S.local && F.AFF.can('messages') && s.phone && s.status === 'نشط' ? '<button type="button" class="btn" data-msg>رسالة لولي الأمر</button>' : '') +
        (canEdit ? '<button class="btn primary" id="stu-edit">تعديل البيانات</button>' +
          (s.status !== 'نشط' ? '<button class="btn" data-status="نشط">' + (s.status === 'موقوف' ? 'إعادة تفعيل الطالب' : 'تحويل إلى نشط') + '</button>' : '') +
          (s.status !== 'موقوف' ? '<button class="btn danger" data-status="موقوف">إيقاف الطالب</button>' : '') : '') + '</div></div>' +
      '<div class="stu-info">' + cell('الشعبة', esc(s.section || 'بلا شعبة') + (s.sectionInferred ? ' <span class="tag amber">مستنتجة</span>' : '')) + cell('المرحلة', esc(s.stage || '—')) + cell('الجنس', esc(s.gender || '—')) +
        cell('مربية الصف', esc(sec ? (hr ? hr.name : sec.homeroom) || '—' : '—')) + cell('هاتف ولي الأمر', F.phoneCell(s.phone)) + '</div>' +
      (F.STU.canView() ? '<div id="stu-file"><span class="save-state">جارٍ تحميل ملف الطالب…</span></div>' : '');
    var file = box.querySelector('#stu-file'), msg = box.querySelector('[data-msg]'), eb = box.querySelector('#stu-edit');
    if (file) F.STU.load().then(function () { fileHtml(file, s); }, function (e) { file.textContent = 'تعذّر تحميل ملف الطالب: ' + e.message; });
    if (msg) msg.onclick = function () { F.MSG.compose({ ids: [s.id] }); };
    if (eb) eb.onclick = function () { openEdit(s); };
    box.querySelectorAll('[data-status]').forEach(function (b) { b.onclick = function () { setStatus(s, b.dataset.status, b); }; });
  }

  var refresh = function () {};
  // لا يُفتح النموذج قبل تحميل ملفات الطلاب، كي لا يُحفظ فوق بيانات لم تظهر
  function openEdit(s) { F.STU.load().then(function () { editStudent(s); }, function (e) { alert('تعذّر تحميل ملف الطالب: ' + e.message); }); }
  function latin(v) { return String(v).replace(/[٠-٩]/g, function (c) { return c.charCodeAt(0) - 1632; }); }
  // مجموعات ملف الطالب بصيغة نافذة التحرير. القيمة القديمة خارج الخيارات تبقى خيارًا حتى لا تضيع عند الحفظ
  function fileGroups(x, isNew) {
    return F.STU.GROUPS.map(function (g) {
      return { title: g.title, fields: g.fields.map(function (f) {
        var o = Object.assign({}, f, { required: isNew && f.req });
        if (f.type === 'select') { var list = f.options.slice(); if (x[f.k] && list.indexOf(x[f.k]) < 0) list.push(x[f.k]); o.options = [['', '— غير محدد —']].concat(list.map(function (v) { return [v, v]; })); }
        return o;
      }) };
    });
  }
  function checkFile(v, x, id) {
    if (v.national_id !== (x.national_id || '')) {
      if (v.national_id && !/^\d{9}$/.test(v.national_id)) return 'رقم هوية الطالب يجب أن يكون 9 أرقام';
      var all = F.S.data.details, dup = v.national_id && Object.keys(all).find(function (k) { return k !== id && all[k].national_id === v.national_id; });
      if (dup) { var o = F.S.data.students.find(function (s) { return s.id === dup; }); return 'رقم الهوية مسجّل للطالب «' + (o ? o.name : dup) + '»'; }
    }
    var bad = F.STU.FIELDS.find(function (f) { return f.type === 'number' && v[f.k] != null && (v[f.k] > f.max || (f.int && v[f.k] % 1)); });
    if (bad) return bad.label + ': القيمة غير صحيحة';
    if (v.birth_date && v.birth_date > new Date().toISOString().slice(0, 10)) return 'تاريخ الميلاد في المستقبل';
    return '';
  }

  // إضافة طالب جديد (s = null) أو تعديل طالب قائم
  function editStudent(s) {
    var d = F.S.data, isNew = !s, added = '';   // added: ما حُفظ من السجل الأساسي للطالب الجديد إن فشل حفظ ملفه بعده
    if (isNew) s = { id: crypto.randomUUID(), name: '', gender: '', phone: '', status: 'نشط', sectionId: '', sectionInferred: false };
    var x = F.STU.of(s.id), vals = { name: s.name, gender: s.gender, phone: s.phone, status: s.status, section_id: s.sectionId || '' };
    F.STU.FIELDS.forEach(function (f) { vals[f.k] = x[f.k]; });
    F.openEditor({
      title: isNew ? 'إضافة طالب جديد' : 'تعديل بيانات الطالب', sub: isNew ? '' : s.name,
      values: vals,
      groups: [{ title: 'السجل الأساسي', fields: [
        { k: 'name', label: 'اسم الطالب', required: true, full: true },
        { k: 'section_id', label: 'الشعبة', type: 'select', required: isNew, options: [['', '— بلا شعبة —']].concat(d.sections.map(function (x) { return [x.id, x.name]; })) },
        { k: 'status', label: 'الحالة', type: 'select', options: [['نشط', 'نشط'], ['موقوف', 'موقوف'], ['مبدئي', 'مبدئي']] },
        { k: 'gender', label: 'الجنس', type: 'select', required: isNew, options: [['', '— غير محدد —'], ['ذكر', 'ذكر'], ['أنثى', 'أنثى']] },
        { k: 'phone', label: 'هاتف ولي الأمر', dir: 'ltr', required: isNew },
      ] }].concat(fileGroups(x, isNew)),
      onSave: function (v) {
        ['phone', 'national_id', 'student_phone', 'guardian_id', 'alt_phone', 'whatsapp'].forEach(function (k) { v[k] = latin(v[k]); });
        var err = checkFile(v, x, s.id); if (err) return { error: err };
        var file = {};   // الحقول التي تغيّرت فقط
        F.STU.FIELDS.forEach(function (f) { var old = x[f.k] == null ? (f.type === 'date' || f.type === 'number' ? null : '') : x[f.k]; if (v[f.k] !== old) file[f.k] = v[f.k]; });
        var row = { name: v.name, gender: v.gender, phone: v.phone, status: v.status, section_id: v.section_id || null };
        if ((v.section_id || '') !== (s.sectionId || '')) row.section_inferred = false;   // الشعبة صارت مؤكدة يدويًا
        if (isNew) row = Object.assign({ id: s.id, section_inferred: false }, row);
        // إعادة الحفظ بعد فشل الملف لا تكتب السجل الأساسي ثانيةً إن لم يتغير: من يضيف الطلاب قد لا يملك تعديلهم
        var q = isNew ? (added === JSON.stringify(row) ? Promise.resolve({ data: [row] }) : F.S.sb.from('students').upsert(row).select('id')) : F.S.sb.from('students').update(row).eq('id', s.id).select('id');
        // الطالب أولًا ثم ملفه. إن فشل الثاني تبقى النافذة مفتوحة، وإعادة الحفظ آمنة (نفس المعرّف)
        return q.then(function (r) {
          if (r.error) return { error: r.error.message };
          if (!r.data || !r.data.length) return { error: 'لم يُحفظ (لا تملك الصلاحية؟)' };
          var sec = d.secById[row.section_id];
          s.name = row.name; s.gender = row.gender; s.phone = row.phone; s.status = row.status; s.sectionId = row.section_id;
          s.section = sec ? sec.name : ''; s.stage = sec ? sec.stage : '';
          if ('section_inferred' in row) s.sectionInferred = false;
          if (isNew) added = JSON.stringify(row);
          if (isNew && d.students.indexOf(s) < 0) d.students.push(s);
          refresh();
          if (!Object.keys(file).length) return;
          return F.S.sb.from('student_details').upsert(Object.assign({ student_id: s.id }, file)).select('*').then(function (r2) {
            if (r2.error || !r2.data || !r2.data.length) return { error: 'حُفظ السجل الأساسي ولم يُحفظ ملف الطالب: ' + (r2.error ? r2.error.message : 'لا تملك الصلاحية؟') + ' — اضغط حفظ مرة أخرى.' };
            d.details[s.id] = r2.data[0];
          });
        }).then(function (res) {
          if (res && res.error) return res;
          if (isNew) { alert('أُضيف الطالب «' + s.name + '» — ' + (s.section || 'بلا شعبة') + '.\nإن لم يظهر في القائمة فراجع الفلاتر (الشعبة/الحالة).'); }
          refresh();
        });
      },
    });
  }

  function list(box, actions, q) {
    var d = F.S.data;
    if (Object.keys(q).some(function (k) { return k !== 'tab'; })) { st = { q: '', stage: q.stage || '', section: q.section || '', gender: q.gender || '', status: q.status || 'نشط', flag: q.flag || '', page: 1 }; }
    function view() {
      if (!F.el('stu-body')) return;   // حُفظ التعديل بعد ترك القائمة
      var rows = d.students.filter(match), pages = Math.max(1, Math.ceil(rows.length / PAGE));
      if (st.page > pages) st.page = pages;
      var from = (st.page - 1) * PAGE, slice = rows.slice(from, from + PAGE);
      F.el('stu-body').innerHTML = slice.length ? slice.map(function (s, i) {
        return '<tr class="click" data-id="' + esc(s.id) + '"><td class="n">' + n(from + i + 1) + '</td><td class="nm"><a href="#/students?tab=student&id=' + encodeURIComponent(s.id) + '" data-open>' + esc(s.name) + '</a>' + (F.STU.of(s.id).review_notes ? ' <span class="tag amber" title="' + esc(F.STU.of(s.id).review_notes) + '">مراجعة</span>' : '') + '</td><td>' + esc(s.section || '—') + (s.sectionInferred ? ' <span class="tag amber" title="الشعبة غير مسجلة في الملف وتم استنتاجها">مستنتجة</span>' : '') + '</td><td>' + esc(s.stage || '—') + '</td>' +
          '<td>' + esc(s.gender || '—') + '</td><td>' + F.phoneCell(s.phone) + '</td><td>' + tag(s) + '</td></tr>';
      }).join('') : '<tr><td colspan="7" class="empty">لا يوجد طلاب مطابقون للبحث</td></tr>';
      var hidden = st.status === 'نشط' ? d.students.filter(function (s) { return s.status !== 'نشط' && matchRest(s); }).length : 0;
      F.el('stu-count').innerHTML = 'عرض ' + n(rows.length ? from + 1 : 0) + '–' + n(from + slice.length) + ' من ' + n(rows.length) + ' طالبًا' + (hidden ? ' · موقوفون أو مبدئيون مطابقون غير معروضين: ' + n(hidden) : '');
      F.el('stu-pager').innerHTML = pages > 1 ? '<button class="btn sm" id="pg-prev"' + (st.page <= 1 ? ' disabled' : '') + '>السابق</button><span>صفحة ' + n(st.page) + ' من ' + n(pages) + '</span><button class="btn sm" id="pg-next"' + (st.page >= pages ? ' disabled' : '') + '>التالي</button>' : '';
      if (pages > 1) { F.el('pg-prev').onclick = function () { st.page--; view(); }; F.el('pg-next').onclick = function () { st.page++; view(); }; }
      var chips = F.el('stu-chips'); chips.querySelectorAll('.chip').forEach(function (c) { c.setAttribute('aria-pressed', String(st.stage === c.dataset.stage)); c.querySelector('b').innerHTML = n(d.students.filter(function (s) { return (!st.status || s.status === st.status) && (!c.dataset.stage || s.stage === c.dataset.stage); }).length); });
      F.el('stu-active').innerHTML = n(d.students.filter(function (s) { return s.status === 'نشط'; }).length);
      F.el('stu-body').querySelectorAll('tr[data-id]').forEach(function (tr) { tr.onclick = function (e) {
        var a = e.target.closest('a'); if ((a && !('open' in a.dataset)) || e.ctrlKey || e.metaKey || e.shiftKey) return;   // رابط الهاتف، أو فتح في نافذة أخرى
        st.y = window.scrollY; history.replaceState(null, '', '#/students');   // فيعيد الرجوع القائمة بفلاترها وموضعها
        if (!a) F.go('students', { tab: 'student', id: tr.dataset.id });
      }; });
      var rv = F.el('stu-review'), nr = d.details ? d.students.filter(F.STU.needsReview).length : 0;
      rv.hidden = !nr; rv.querySelector('b').innerHTML = n(nr);
      view.rows = rows;
    }
    refresh = view;
    var stages = F.CFG.STAGES;
    actions.innerHTML = (!F.S.local && F.has('students.add') ? '<button class="btn primary" id="stu-new">+ طالب جديد</button>' : '') + (!F.S.local && F.S.role === 'superadmin' ? '<button class="btn" id="stu-import">استيراد من Excel</button>' : '') + '<button class="btn" id="stu-xlsx">' + F.svg('<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>', 18) + 'تصدير Excel</button><button class="btn" id="stu-pdf">' + F.svg('<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>', 18) + 'تصدير PDF</button>';
    box.innerHTML = '<div class="alert" style="margin-bottom:14px"><span>هذا سجل الطلاب النشطين فعليًا (<span id="stu-active"></span>)، وهو يختلف عن الأعداد المعتمدة في ملف الصفوف (' + n(d.sections.reduce(function (a, x) { return a + x.planned.total; }, 0)) + '). مطابقة السجل ستكون في شاشة مخصّصة لاحقًا.</span></div>' +
      '<button type="button" class="alert" id="stu-review" hidden style="margin-bottom:14px;width:100%;text-align:start;cursor:pointer"><b class="num"></b><span>طالبًا مبدئيًا أو يحتاج مراجعة — اضغط لعرضهم وتصحيح بياناتهم</span></button>' +
      '<div class="chips" id="stu-chips"><button class="chip" data-stage="" aria-pressed="false">الكل<b></b></button>' +
      stages.map(function (g) { return '<button class="chip" data-stage="' + g + '" aria-pressed="false">' + g + '<b></b></button>'; }).join('') + '</div>' +
      '<div class="filters">' +
        '<label class="field grow"><span>بحث بالاسم أو الهاتف</span><input id="f-q" type="search" placeholder="اكتب جزءًا من الاسم…" value="' + esc(st.q) + '"></label>' +
        '<label class="field"><span>الشعبة</span><select id="f-section">' + opt('', 'كل الشعب', st.section) + d.sections.map(function (s) { return opt(s.id, s.name, st.section); }).join('') + '</select></label>' +
        '<label class="field"><span>الجنس</span><select id="f-gender">' + opt('', 'الكل', st.gender) + opt('ذكر', 'ذكور', st.gender) + opt('أنثى', 'إناث', st.gender) + '</select></label>' +
        '<label class="field"><span>الحالة</span><select id="f-status">' + opt('', 'الكل', st.status) + opt('نشط', 'نشط', st.status) + opt('موقوف', 'موقوف', st.status) + opt('مبدئي', 'مبدئي', st.status) + '</select></label>' +
        '<label class="field"><span>تنبيه بيانات</span><select id="f-flag">' + opt('', 'بدون', st.flag) + Object.keys(FLAGS).map(function (k) { return opt(k, FLAGS[k], st.flag); }).join('') + '</select></label>' +
      '</div>' +
      '<div class="table-wrap"><table class="t"><thead><tr><th>#</th><th>اسم الطالب</th><th>الشعبة</th><th>المرحلة</th><th>الجنس</th><th>هاتف ولي الأمر</th><th>الحالة</th></tr></thead><tbody id="stu-body"></tbody></table></div>' +
      '<div class="pager"><span id="stu-count"></span><div class="actions" id="stu-pager"></div></div>';
    var bind = function (id, key) { F.el(id).oninput = F.el(id).onchange = function (e) { if (st[key] === e.target.value) return; st[key] = e.target.value; st.page = 1; view(); }; };   // change عند ترك الحقل بلا تغيير: إعادة الرسم وقتها تُضيع الضغطة على الصف
    bind('f-q', 'q'); bind('f-section', 'section'); bind('f-gender', 'gender'); bind('f-status', 'status'); bind('f-flag', 'flag');
    F.el('stu-chips').onclick = function (e) { var c = e.target.closest('.chip'); if (!c) return; st.stage = c.dataset.stage; st.page = 1; view(); };
    function stuRows() {
      var rows = d.students.filter(match);
      return [['الاسم', 'الشعبة', 'المرحلة', 'الجنس', 'هاتف ولي الأمر', 'الحالة']].concat(rows.map(function (s) { return [s.name, s.section, s.stage, s.gender, s.phone, s.status]; }));
    }
    if (F.el('stu-new')) F.el('stu-new').onclick = function () { openEdit(null); };
    if (F.el('stu-import')) F.el('stu-import').onclick = F.importStudents;   // js/student-import.js
    F.el('stu-xlsx').onclick = function () { F.exportXlsx('students', 'سجل الطلاب', stuRows()); };
    F.el('stu-pdf').onclick = function () { F.exportPdf('سجل الطلاب', stuRows()); };
    F.el('stu-review').onclick = function () {
      st = { q: '', stage: '', section: '', gender: '', status: '', flag: 'review', page: 1 };
      ['q', 'section', 'gender', 'status', 'flag'].forEach(function (k) { F.el('f-' + k).value = st[k]; });
      view();
    };
    view();
    if (st.y) { var y = st.y; st.y = 0; setTimeout(function () { window.scrollTo(0, y); }); }   // بعد أن يرفع الموجّه الصفحة إلى أعلاها
    // قائمة المراجعة تحتاج ملفات الطلاب؛ إن تعذّر تحميلها يبقى الجدول يعمل بدونها
    if (F.STU.canView() && !d.details) F.STU.load().then(function () { view(); }, function () {});
  }

  F.STU.list = list; F.STU.card = card;
})();
