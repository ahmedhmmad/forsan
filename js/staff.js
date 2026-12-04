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
    var d = F.S.data;
    if (q && Object.keys(q).length) st = { q: '', category: q.category || '', status: q.status || '', flag: q.flag || '' };
    function view() {
      var rows = d.staff.filter(match);
      F.el('stf-body').innerHTML = rows.length ? rows.map(function (p, i) {
        var sec = d.secById[p.homeroomSectionId];
        return '<tr><td class="n">' + n(i + 1) + '</td><td class="nm">' + esc(p.name) + '</td><td>' + esc(p.job || '—') + '</td><td>' + esc(p.subject || p.specialty || '—') + '</td>' +
          '<td><span class="tag ' + (p.category === 'معلمون' ? '' : 'gray') + '">' + esc(p.category) + '</span></td><td>' + (sec ? esc(sec.name) : '—') + '</td><td>' + F.phoneCell(p.phone) + '</td>' +
          '<td class="num">' + esc(F.fmtDate(p.start) || '—') + '</td><td><span class="tag ' + (p.status === 'نشط' ? 'green' : 'gray') + '">' + esc(p.status) + '</span></td></tr>';
      }).join('') : '<tr><td colspan="9" class="empty">لا يوجد عاملون مطابقون للبحث</td></tr>';
      F.el('stf-count').innerHTML = 'عرض ' + n(rows.length) + ' من ' + n(d.staff.length) + ' عاملًا';
      F.el('stf-chips').querySelectorAll('.chip').forEach(function (c) { c.setAttribute('aria-pressed', String(st.category === c.dataset.cat)); });
    }
    app.innerHTML = '<div class="page-head"><div><h2>العاملون</h2><p>الإدارة والمعلمون والإداريون في المركز</p></div><div class="actions"><button class="btn" id="stf-csv">' + F.svg('<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>', 18) + 'تصدير CSV</button></div></div>' +
      '<div class="chips" id="stf-chips"><button class="chip" data-cat="" aria-pressed="false">الكل<b>' + n(d.staff.length) + '</b></button>' +
      CATS.map(function (c) { return '<button class="chip" data-cat="' + c + '" aria-pressed="false">' + c + '<b>' + n(d.staff.filter(function (p) { return p.category === c; }).length) + '</b></button>'; }).join('') + '</div>' +
      '<div class="filters">' +
        '<label class="field grow"><span>بحث بالاسم أو الوظيفة</span><input id="s-q" type="search" placeholder="اكتب جزءًا من الاسم…" value="' + esc(st.q) + '"></label>' +
        '<label class="field"><span>الحالة</span><select id="s-status">' + opt('', 'الكل', st.status) + opt('نشط', 'نشط', st.status) + opt('غير نشط', 'غير نشط', st.status) + '</select></label>' +
        '<label class="field"><span>تنبيه بيانات</span><select id="s-flag">' + opt('', 'بدون', st.flag) + opt('nophone', 'بلا هاتف', st.flag) + '</select></label>' +
      '</div>' +
      '<div class="table-wrap"><table class="t"><thead><tr><th>#</th><th>الاسم</th><th>الوظيفة</th><th>المادة / التخصص</th><th>الفئة</th><th>مربية صف</th><th>الهاتف</th><th>بداية العمل</th><th>الحالة</th></tr></thead><tbody id="stf-body"></tbody></table></div>' +
      '<div class="pager"><span id="stf-count"></span></div>';
    var bind = function (id, key) { F.el(id).oninput = F.el(id).onchange = function (e) { st[key] = e.target.value; view(); }; };
    bind('s-q', 'q'); bind('s-status', 'status'); bind('s-flag', 'flag');
    F.el('stf-chips').onclick = function (e) { var c = e.target.closest('.chip'); if (!c) return; st.category = c.dataset.cat; view(); };
    F.el('stf-csv').onclick = function () {
      F.download('staff.csv', F.csv([['الاسم', 'الوظيفة', 'المادة/التخصص', 'الفئة', 'الهاتف', 'بداية العمل', 'الحالة']].concat(d.staff.filter(match).map(function (p) { return [p.name, p.job, p.subject || p.specialty, p.category, p.phone, p.start, p.status]; }))));
    };
    view();
  });
})();
