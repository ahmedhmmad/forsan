// شاشة التقارير: كشوفات من أي حقول في ملف الطالب (شروط + أعمدة + ترتيب) مع معاينة وتصدير Excel و PDF.
(function () {
  var F = FG, esc = F.esc, n = F.n, U = F.STU, SHOW = 100;
  var BASE = [
    { k: 'name', label: 'اسم الطالب' }, { k: 'section', label: 'الشعبة', type: 'select' }, { k: 'stage', label: 'المرحلة', type: 'select' },
    { k: 'gender', label: 'الجنس', type: 'select' }, { k: 'phone', label: 'هاتف ولي الأمر' }, { k: 'status', label: 'الحالة', type: 'select' },
    { k: 'age', label: 'العمر', type: 'number', get: function (s, d) { return U.age(d.birth_date); } },
    { k: 'health_any', label: 'له حالة صحية أو إصابة', type: 'select', get: function (s, d) { return [d.war_injury, d.illness, d.disability].some(U.has) ? 'نعم' : 'لا'; } },
    { k: 'file_state', label: 'اكتمال الملف', type: 'select', get: function (s, d) { return s.phone && s.gender && s.sectionId && U.FIELDS.every(function (f) { return !f.req || d[f.k]; }) ? 'مكتمل' : 'ناقص'; } },
  ];
  BASE.forEach(function (f) { f.base = true; });
  var GROUPS = [{ title: 'السجل الأساسي', fields: BASE }].concat(U.GROUPS), BY = {};
  GROUPS.forEach(function (g) { g.fields.forEach(function (f) { BY[f.k] = f; }); });

  var OPS = {
    text: [['contains', 'يحتوي'], ['has', 'يوجد'], ['none', 'لا يوجد أو غير مسجّل'], ['empty', 'غير مسجّل']],
    select: [['in', 'إحدى القيم'], ['empty', 'غير مسجّل']],
    number: [['gte', 'أكبر من أو يساوي'], ['lte', 'أصغر من أو يساوي'], ['eq', 'يساوي'], ['empty', 'غير مسجّل']],
    date: [['gte', 'من تاريخ'], ['lte', 'حتى تاريخ'], ['empty', 'غير مسجّل']],
  };
  var PRESETS = [
    { t: 'كشف الطلاب', cols: ['name', 'section', 'gender', 'national_id', 'birth_date', 'phone'], conds: [], sort: 'section' },
    { t: 'الأيتام وأبناء الشهداء', cols: ['name', 'section', 'father_status', 'guardian_name', 'guardian_relation', 'phone'], conds: [{ k: 'father_status', op: 'in', v: ['شهيد', 'متوفى'] }], sort: 'section' },
    { t: 'أسر الشهداء', cols: ['name', 'section', 'martyr_relation', 'guardian_name', 'phone'], conds: [{ k: 'martyr_relation', op: 'has', v: '' }], sort: 'section' },
    { t: 'الحالات الصحية', cols: ['name', 'section', 'war_injury', 'illness', 'disability', 'phone'], conds: [{ k: 'health_any', op: 'in', v: ['نعم'] }], sort: 'section' },
    { t: 'المستفيدون من كفالة', cols: ['name', 'section', 'sponsorship', 'financial_status', 'guardian_name', 'phone'], conds: [{ k: 'sponsorship', op: 'in', v: ['نعم', 'أحيانا'] }], sort: 'section' },
    { t: 'السكن حسب المجاورة', cols: ['neighborhood', 'name', 'section', 'address', 'phone'], conds: [], sort: 'neighborhood' },
    { t: 'بحاجة إلى مراجعة', cols: ['name', 'section', 'status', 'review_notes', 'phone'], conds: [{ k: 'review_notes', op: 'has', v: '' }], sort: 'section', status: '' },
    { t: 'ملفات ناقصة', cols: ['name', 'section', 'national_id', 'birth_date', 'guardian_name', 'phone'], conds: [{ k: 'file_state', op: 'in', v: ['ناقص'] }], sort: 'section' },
  ];
  var st = null;
  function apply(p) { st = { title: p.t, cols: p.cols.slice(), conds: p.conds.map(function (c) { return { k: c.k, op: c.op, v: Array.isArray(c.v) ? c.v.slice() : c.v }; }), sort: p.sort, section: '', status: p.status == null ? 'نشط' : p.status }; }

  function val(s, k) { var f = BY[k], v = f.get ? f.get(s, U.of(s.id)) : f.base ? s[k] : U.of(s.id)[k]; return v == null ? '' : v; }
  function show(s, k) { var v = val(s, k); return v !== '' && BY[k].type === 'date' ? v.split('-').reverse().join('/') : v; }
  function blank(c) { return c.op === 'in' ? !c.v.length : ['has', 'none', 'empty'].indexOf(c.op) < 0 && String(c.v).trim() === ''; }
  function test(s, c) {
    if (blank(c)) return true;   // شرط لم يكتمل بعد
    var v = val(s, c.k);
    if (c.op === 'empty') return v === '';
    if (c.op === 'has') return U.has(v);
    if (c.op === 'none') return !U.has(v);
    if (c.op === 'in') return c.v.indexOf(v) > -1;
    if (c.op === 'contains') return F.norm(v).indexOf(F.norm(c.v)) > -1;
    if (v === '') return false;
    var a = BY[c.k].type === 'number' ? Number(v) : v, b = BY[c.k].type === 'number' ? Number(c.v) : c.v;
    return c.op === 'gte' ? a >= b : c.op === 'lte' ? a <= b : a === b;
  }
  function order(k) { var o = F.S.data.secById; return function (s) { return k === 'section' ? (o[s.sectionId] ? o[s.sectionId].order : 9999) : val(s, k); }; }
  function run() {
    var get = order(st.sort);
    return F.S.data.students.filter(function (s) {
      return (!st.section || s.sectionId === st.section) && (!st.status || s.status === st.status) && st.conds.every(function (c) { return test(s, c); });
    }).sort(function (a, b) {
      var x = get(a), y = get(b), r = 0;
      if (x !== y) r = x === '' ? 1 : y === '' ? -1 : typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'ar', { numeric: true });
      return r || a.name.localeCompare(b.name, 'ar');
    });
  }
  function opt(v, l, cur) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(l) + '</option>'; }
  function fieldOpts(cur) { return GROUPS.map(function (g) { return '<optgroup label="' + esc(g.title) + '">' + g.fields.map(function (f) { return opt(f.k, f.label, cur); }).join('') + '</optgroup>'; }).join(''); }
  function choices(k) {   // خيارات الحقل + أي قيمة أخرى موجودة فعلًا في البيانات
    var out = (BY[k].options || []).slice();
    if (k === 'section') return F.S.data.sections.map(function (x) { return x.name; });
    F.S.data.students.forEach(function (s) { var v = val(s, k); if (v !== '' && out.indexOf(v) < 0) out.push(v); });
    return out;
  }
  function condHtml(c, i) {
    var f = BY[c.k], t = OPS[f.type] ? f.type : 'text', v = '';
    if (c.op === 'in') v = '<div class="rp-vals">' + choices(c.k).map(function (x) { return '<label><input type="checkbox" data-in="' + i + '" value="' + esc(x) + '"' + (c.v.indexOf(x) > -1 ? ' checked' : '') + '> ' + esc(x) + '</label>'; }).join('') + '</div>';
    else if (['has', 'none', 'empty'].indexOf(c.op) < 0) v = '<input data-val="' + i + '" aria-label="القيمة" type="' + (t === 'text' ? 'text' : t) + '" value="' + esc(c.v) + '">';
    return '<div class="rp-cond"><select data-fld="' + i + '" aria-label="الحقل">' + fieldOpts(c.k) + '</select><select data-op="' + i + '" aria-label="الشرط">' + OPS[t].map(function (o) { return opt(o[0], o[1], c.op); }).join('') + '</select>' + v +
      '<button type="button" class="btn sm danger" data-del="' + i + '">حذف</button></div>';
  }
  function newCond(k) { var t = OPS[BY[k].type] ? BY[k].type : 'text', op = OPS[t][0][0]; return { k: k, op: op, v: op === 'in' ? [] : '' }; }

  function screen(app) {
    var d = F.S.data;
    app.innerHTML = '<div class="page-head"><div><h2>التقارير</h2><p>كشوفات الطلاب حسب أي بيانات في ملف الطالب</p></div><div class="actions"><button class="btn primary" id="rp-xlsx">تصدير Excel</button><button class="btn" id="rp-pdf">تصدير PDF</button></div></div>' +
      '<div class="chips" id="rp-presets">' + PRESETS.map(function (p, i) { return '<button class="chip" data-p="' + i + '" aria-pressed="false">' + esc(p.t) + '</button>'; }).join('') + '</div>' +
      '<div class="card rp-box no-print"><div class="filters"><label class="field grow"><span>عنوان الكشف</span><input id="rp-title"></label>' +
      '<label class="field"><span>الشعبة</span><select id="rp-section">' + opt('', 'كل الشعب', '') + d.sections.map(function (x) { return opt(x.id, x.name, ''); }).join('') + '</select></label>' +
      '<label class="field"><span>الحالة</span><select id="rp-status">' + opt('نشط', 'نشط', '') + opt('موقوف', 'موقوف', '') + opt('مبدئي', 'مبدئي', '') + opt('', 'الكل', '') + '</select></label>' +
      '<label class="field"><span>الترتيب حسب</span><select id="rp-sort">' + fieldOpts('') + '</select></label></div>' +
      '<h3>الشروط <small>(يجب أن تتحقق كلها)</small></h3><div id="rp-conds"></div><button type="button" class="btn sm" id="rp-add">+ إضافة شرط</button>' +
      '<details class="rp-cols"><summary>الأعمدة (<span id="rp-ncol"></span>)</summary><div id="rp-cols"></div></details></div>' +
      '<p id="rp-count"></p><div class="table-wrap"><table class="t"><thead id="rp-head"></thead><tbody id="rp-body"></tbody></table></div>';
    function preview() {
      var rows = run();
      F.el('rp-count').innerHTML = '<b>' + n(rows.length) + '</b> طالبًا' + (rows.length > SHOW ? ' · المعاينة لأول ' + n(SHOW) + '، والتصدير يشمل الجميع' : '');
      F.el('rp-ncol').innerHTML = n(st.cols.length);
      F.el('rp-head').innerHTML = '<tr><th>#</th>' + st.cols.map(function (k) { return '<th>' + esc(BY[k].label) + '</th>'; }).join('') + '</tr>';
      F.el('rp-body').innerHTML = rows.slice(0, SHOW).map(function (s, i) { return '<tr><td class="n">' + n(i + 1) + '</td>' + st.cols.map(function (k) { return '<td>' + (k === 'phone' || (BY[k].dir === 'ltr') ? '<span class="num" dir="ltr">' + esc(show(s, k)) + '</span>' : esc(show(s, k))) + '</td>'; }).join('') + '</tr>'; }).join('') ||
        '<tr><td class="empty" colspan="' + (st.cols.length + 1) + '">لا يوجد طلاب مطابقون</td></tr>';
      F.el('rp-xlsx').disabled = F.el('rp-pdf').disabled = !rows.length || !st.cols.length;
    }
    function conds() { F.el('rp-conds').innerHTML = st.conds.map(condHtml).join(''); }
    function all() {
      F.el('rp-title').value = st.title; F.el('rp-section').value = st.section; F.el('rp-status').value = st.status; F.el('rp-sort').value = st.sort;
      F.el('rp-cols').innerHTML = GROUPS.map(function (g) { return '<fieldset><legend>' + esc(g.title) + '</legend>' + g.fields.map(function (f) { return '<label><input type="checkbox" data-col="' + f.k + '"' + (st.cols.indexOf(f.k) > -1 ? ' checked' : '') + '> ' + esc(f.label) + '</label>'; }).join('') + '</fieldset>'; }).join('');
      app.querySelectorAll('#rp-presets .chip').forEach(function (c) { c.setAttribute('aria-pressed', String(PRESETS[c.dataset.p].t === st.title)); });
      conds(); preview();
    }
    F.el('rp-presets').onclick = function (e) { var c = e.target.closest('.chip'); if (c) { apply(PRESETS[c.dataset.p]); all(); } };
    F.el('rp-title').oninput = function (e) { st.title = e.target.value; };
    ['section', 'status', 'sort'].forEach(function (k) { F.el('rp-' + k).onchange = function (e) { st[k] = e.target.value; preview(); }; });
    F.el('rp-add').onclick = function () { st.conds.push(newCond('father_status')); conds(); preview(); };
    F.el('rp-cols').onchange = function (e) {   // العمود الجديد يضاف في آخر الكشف
      var k = e.target.dataset.col; if (!k) return;
      if (e.target.checked) st.cols.push(k); else st.cols = st.cols.filter(function (x) { return x !== k; });
      preview();
    };
    var box = F.el('rp-conds');
    box.onclick = function (e) { var b = e.target.closest('[data-del]'); if (b) { st.conds.splice(+b.dataset.del, 1); conds(); preview(); } };
    box.oninput = function (e) { if (e.target.dataset.val != null) { st.conds[+e.target.dataset.val].v = e.target.value; preview(); } };
    box.onchange = function (e) {
      var t = e.target.dataset, c;
      if (t.fld != null) { st.conds[+t.fld] = newCond(e.target.value); conds(); }
      else if (t.op != null) { c = st.conds[+t.op]; c.op = e.target.value; conds(); }
      else if (t['in'] != null) { c = st.conds[+t['in']]; c.v = Array.prototype.map.call(box.querySelectorAll('[data-in="' + t['in'] + '"]:checked'), function (x) { return x.value; }); }
      else return;
      preview();
    };
    function rows() { return [st.cols.map(function (k) { return BY[k].label; })].concat(run().map(function (s) { return st.cols.map(function (k) { return show(s, k); }); })); }
    function title() { return st.title.trim() || 'كشف الطلاب'; }
    F.el('rp-xlsx').onclick = function () { F.exportXlsx('report', title(), rows()); };
    F.el('rp-pdf').onclick = function () { F.exportPdf(title(), rows()); };
    all();
  }

  F.register('reports', function (app) {
    if (!st) apply(PRESETS[0]);
    app.innerHTML = '<div class="loading">جارٍ تحميل ملفات الطلاب…</div>';
    U.load().then(function () { if (F.S.current === 'reports') screen(app); }, function (e) {
      if (F.S.current === 'reports') app.innerHTML = '<div class="card empty"><h3>تعذّر تحميل ملفات الطلاب</h3><p>' + esc(e.message) + '</p></div>';
    });
  });
})();
