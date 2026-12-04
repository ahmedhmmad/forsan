// شاشة الدرجات: رصد الدرجات، كشف الصف، وإعداد الدرجات (بنود كل فصل ودرجتها) على نمط موقع الركيزة.
// بنود الدرجات تُعدّ مرة لكل فصل دراسي وتنطبق على كل الشعب والمواد؛ والمعلم/الإدارة يرصد الدرجة لكل طالب في كل مادة.
// التخزين في هذه المرحلة محلي (localStorage). عند الربط بـ Supabase تُستبدل دوال loadStore/saveStore فقط.
(function () {
  var F = FG, esc = F.esc, n = F.n, KEY = 'fursan.grades.v2';
  var sel = { section: '', term: '', subject: '', tab: 'entry' };
  var timer = null;

  // store = { v:2, items:[{id,term,name,max,sort}], scores:{ 'sectionId|subject': { itemId: { studentId: number } } } }
  function loadStore() { try { var s = JSON.parse(localStorage.getItem(KEY)); if (s && s.items) return s; } catch (e) { /* تالف: نبدأ من جديد */ } return { v: 2, items: [], scores: {} }; }
  var store = loadStore();
  function saveStore() {
    localStorage.setItem(KEY, JSON.stringify(store));
    var s = F.el('save-state'); if (s) { s.textContent = 'تم الحفظ'; s.className = 'save-state ok'; }
  }
  function saveSoon() {
    var s = F.el('save-state'); if (s) { s.textContent = 'جارٍ الحفظ…'; s.className = 'save-state'; }
    clearTimeout(timer); timer = setTimeout(saveStore, 350);
  }
  function uid() { return 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function termItems(term) { return store.items.filter(function (x) { return x.term === term; }).sort(function (a, b) { return a.sort - b.sort; }); }
  function bucket(create) {
    var k = sel.section + '|' + sel.subject;
    return store.scores[k] || (create ? (store.scores[k] = {}) : {});
  }
  function label(p) { return p >= 90 ? ['ممتاز', 'green'] : p >= 80 ? ['جيد جدًا', 'green'] : p >= 65 ? ['جيد', ''] : p >= 50 ? ['مقبول', 'amber'] : ['راسب', 'red']; }
  function toNum(v) {
    v = String(v).replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }).replace('٫', '.').replace(',', '.').trim();
    if (v === '') return null;
    return /^\d+(\.\d{1,2})?$/.test(v) ? parseFloat(v) : NaN;
  }
  function fmt(x) { return (Math.round(x * 100) / 100).toLocaleString('en-US'); }
  function roster() {
    return F.S.data.students.filter(function (s) { return s.status === 'نشط' && s.sectionId === sel.section; })
      .sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });
  }
  function totals(items, bk, stu) {
    var tot = 0, max = 0, any = false;
    items.forEach(function (it) { var v = (bk[it.id] || {})[stu.id]; max += it.max; if (typeof v === 'number') { tot += v; any = true; } });
    return { tot: tot, max: max, any: any, pct: max ? tot / max * 100 : 0 };
  }
  F.gradesSummary = function () {
    var scores = 0;
    Object.keys(store.scores).forEach(function (k) { Object.keys(store.scores[k]).forEach(function (i) { scores += Object.keys(store.scores[k][i]).length; }); });
    return { items: store.items.length, scores: scores };
  };

  // ---------- رصد الدرجات ----------
  function renderEntry(box) {
    var items = termItems(sel.term), stu = roster(), sec = F.S.data.secById[sel.section], bk = bucket(false);
    if (!items.length) { box.innerHTML = '<div class="card empty">لم تُعدّ بنود الدرجات لـ«' + esc(sel.term) + '» بعد.<br><a class="btn primary" style="margin-top:12px" href="#/grades?tab=config">إعداد الدرجات</a></div>'; return; }
    if (!stu.length) { box.innerHTML = '<div class="card empty">لا يوجد طلاب نشطون في هذه الشعبة</div>'; return; }
    var maxSum = items.reduce(function (a, i) { return a + i.max; }, 0);
    var body = stu.map(function (s, i) {
      var cells = items.map(function (it) {
        var v = (bk[it.id] || {})[s.id];
        return '<td><input class="sc' + (typeof v === 'number' && v > it.max ? ' bad' : '') + '" inputmode="decimal" data-stu="' + esc(s.id) + '" data-item="' + it.id + '" value="' + (typeof v === 'number' ? v : '') + '" aria-label="' + esc(it.name + ' — ' + s.name) + '"></td>';
      }).join('');
      return '<tr data-row="' + esc(s.id) + '"><td class="n">' + n(i + 1) + '</td><td class="nm">' + esc(s.name) + '</td>' + cells + '<td class="tot"></td><td class="pct"></td><td class="lab"></td></tr>';
    }).join('');
    var foot = '<tr><td></td><td>المتوسط</td>' + items.map(function (it) { return '<td data-avg="' + it.id + '"></td>'; }).join('') + '<td data-avg="_tot"></td><td data-avg="_pct"></td><td></td></tr>' +
      '<tr><td></td><td>الأعلى / الأدنى</td>' + items.map(function (it) { return '<td data-mm="' + it.id + '"></td>'; }).join('') + '<td data-mm="_tot"></td><td></td><td></td></tr>';
    box.innerHTML = '<div class="actions no-print" style="margin-bottom:12px"><button class="btn" id="g-csv">تصدير CSV</button><button class="btn" id="g-print">طباعة</button><span class="save-state" id="save-state"></span>' +
      '<span style="margin-inline-start:auto" class="save-state">مجموع درجات الفصل: <b class="num">' + fmt(maxSum) + '</b></span></div>' +
      '<div class="table-wrap"><table class="t g"><thead><tr><th>#</th><th>الطالب</th>' + items.map(function (it) { return '<th>' + esc(it.name) + '<br><span class="save-state">من <span class="num">' + fmt(it.max) + '</span></span></th>'; }).join('') + '<th>المجموع <span class="save-state">(' + fmt(maxSum) + ')</span></th><th>النسبة</th><th>التقدير</th></tr></thead><tbody>' + body + '</tbody><tfoot>' + foot + '</tfoot></table></div>';
    stu.forEach(function (s) { updateRow(items, bk, s); }); updateFoot(items, bk, stu);
    wireEntry(box, items, stu, sec);
  }
  function updateRow(items, bk, s) {
    var tr = document.querySelector('tr[data-row="' + s.id + '"]'); if (!tr) return;
    var t = totals(items, bk, s), lb = label(t.pct);
    tr.querySelector('.tot').innerHTML = t.any ? n(fmt(t.tot)) : '—';
    tr.querySelector('.pct').innerHTML = t.any ? '<span class="num ' + (t.pct < 50 ? 'pct-lo' : t.pct >= 90 ? 'pct-hi' : '') + '">' + fmt(t.pct) + '%</span>' : '—';
    tr.querySelector('.lab').innerHTML = t.any ? '<span class="tag ' + lb[1] + '">' + lb[0] + '</span>' : '—';
  }
  function updateFoot(items, bk, stu) {
    function stats(vals) { return vals.length ? { avg: vals.reduce(function (a, b) { return a + b; }, 0) / vals.length, hi: Math.max.apply(null, vals), lo: Math.min.apply(null, vals) } : null; }
    function put(q, html) { var c = document.querySelector(q); if (c) c.innerHTML = html; }
    items.forEach(function (it) {
      var r = stats(stu.map(function (s) { return (bk[it.id] || {})[s.id]; }).filter(function (v) { return typeof v === 'number'; }));
      put('[data-avg="' + it.id + '"]', r ? n(fmt(r.avg)) : '—'); put('[data-mm="' + it.id + '"]', r ? n(fmt(r.hi)) + ' / ' + n(fmt(r.lo)) : '—');
    });
    var tots = stu.map(function (s) { return totals(items, bk, s); }).filter(function (t) { return t.any; }), r = stats(tots.map(function (t) { return t.tot; }));
    put('[data-avg="_tot"]', r ? n(fmt(r.avg)) : '—'); put('[data-mm="_tot"]', r ? n(fmt(r.hi)) + ' / ' + n(fmt(r.lo)) : '—');
    put('[data-avg="_pct"]', tots.length ? '<span class="num">' + fmt(tots.reduce(function (a, t) { return a + t.pct; }, 0) / tots.length) + '%</span>' : '—');
  }
  function wireEntry(box, items, stu, sec) {
    box.oninput = function (e) {
      var t = e.target; if (!t.classList.contains('sc')) return;
      var it = items.find(function (x) { return x.id === t.dataset.item; }), v = toNum(t.value);
      if (Number.isNaN(v) || (v !== null && v > it.max)) { t.classList.add('bad'); return; }   // لا نحفظ قيمة غير صالحة
      t.classList.remove('bad');
      var bk = bucket(true), m = bk[it.id] || (bk[it.id] = {});
      if (v === null) delete m[t.dataset.stu]; else m[t.dataset.stu] = v;
      saveSoon(); updateRow(items, bk, stu.find(function (s) { return s.id === t.dataset.stu; })); updateFoot(items, bk, stu);
    };
    box.onkeydown = function (e) {
      if (e.key !== 'Enter' || !e.target.classList.contains('sc')) return;
      e.preventDefault();
      var inputs = [].slice.call(box.querySelectorAll('input.sc[data-item="' + e.target.dataset.item + '"]')), nx = inputs[inputs.indexOf(e.target) + 1];
      if (nx) { nx.focus(); nx.select(); }
    };
    box.onclick = function (e) {
      if (e.target.closest('#g-print')) window.print();
      else if (e.target.closest('#g-csv')) {
        var bk = bucket(false), rows = [['الطالب'].concat(items.map(function (i) { return i.name + ' (' + i.max + ')'; }), ['المجموع', 'النسبة %'])];
        stu.forEach(function (s) { var t = totals(items, bk, s); rows.push([s.name].concat(items.map(function (i) { var v = (bk[i.id] || {})[s.id]; return v == null ? '' : v; }), [t.any ? t.tot : '', t.any ? Math.round(t.pct * 10) / 10 : ''])); });
        F.download('grades-' + sec.name + '-' + sel.subject + '.csv', F.csv(rows));
      }
    };
  }

  // ---------- كشف الصف ----------
  function renderSummary(box) {
    var items = termItems(sel.term), stu = roster(), sec = F.S.data.secById[sel.section], subjects = F.CFG.SUBJECTS;
    if (!items.length) { box.innerHTML = '<div class="card empty">لم تُعدّ بنود الدرجات بعد. <a href="#/grades?tab=config">إعداد الدرجات</a></div>'; return; }
    if (!stu.length) { box.innerHTML = '<div class="card empty">لا يوجد طلاب نشطون في هذه الشعبة</div>'; return; }
    var bks = subjects.map(function (sub) { return store.scores[sel.section + '|' + sub] || {}; });
    var filled = bks.filter(function (b) { return items.some(function (it) { return b[it.id] && Object.keys(b[it.id]).length; }); }).length;
    var rows = stu.map(function (s, i) {
      var pcts = [], cells = bks.map(function (bk) {
        var t = totals(items, bk, s); if (!t.any) return '<td>—</td>';
        pcts.push(t.pct); return '<td><span class="num ' + (t.pct < 50 ? 'pct-lo' : '') + '">' + fmt(t.pct) + '</span></td>';
      }).join('');
      var avg = pcts.length ? pcts.reduce(function (a, b) { return a + b; }, 0) / pcts.length : null, lb = avg == null ? null : label(avg);
      return { html: '<tr><td class="n">' + n(i + 1) + '</td><td class="nm">' + esc(s.name) + '</td>' + cells + '<td>' + (avg == null ? '—' : '<b class="num">' + fmt(avg) + '%</b>') + '</td><td>' + (lb ? '<span class="tag ' + lb[1] + '">' + lb[0] + '</span>' : '—') + '</td></tr>',
        csv: [s.name].concat(bks.map(function (bk) { var t = totals(items, bk, s); return t.any ? Math.round(t.pct * 10) / 10 : ''; }), [avg == null ? '' : Math.round(avg * 10) / 10]) };
    });
    box.innerHTML = '<div class="actions no-print" style="margin-bottom:12px"><button class="btn" id="s-csv">تصدير CSV</button><button class="btn" id="s-print">طباعة</button><span class="save-state">النسبة المئوية في كل مادة — ' + n(filled) + ' من ' + n(subjects.length) + ' مواد فيها درجات</span></div>' +
      '<div class="table-wrap"><table class="t g"><thead><tr><th>#</th><th>الطالب</th>' + subjects.map(function (s) { return '<th>' + esc(s) + '</th>'; }).join('') + '<th>المعدل</th><th>التقدير</th></tr></thead><tbody>' + rows.map(function (r) { return r.html; }).join('') + '</tbody></table></div>';
    F.el('s-print').onclick = function () { window.print(); };
    F.el('s-csv').onclick = function () { F.download('class-sheet-' + sec.name + '.csv', F.csv([['الطالب'].concat(subjects, ['المعدل %'])].concat(rows.map(function (r) { return r.csv; })))); };
  }

  // ---------- إعداد الدرجات (الإدارة) ----------
  function renderConfig(box) {
    var items = termItems(sel.term), sum = items.reduce(function (a, x) { return a + x.max; }, 0);
    var used = {}; Object.keys(store.scores).forEach(function (k) { Object.keys(store.scores[k]).forEach(function (i) { used[i] = (used[i] || 0) + Object.keys(store.scores[k][i]).length; }); });
    box.innerHTML = '<p class="save-state" style="margin:0 0 12px">لكل فصل دراسي اختباراته ودرجة كلٍّ منها (مثل: اختبار أكتوبر 10، اختبار نصف الفصل 30). تنطبق على كل الشعب والمواد، ويُحسب المجموع من الرصد عليها.</p>' +
      '<form class="card" id="gc-form" style="margin-bottom:16px"><h3>إضافة اختبار إلى «' + esc(sel.term) + '»</h3><div class="filters" style="margin:0">' +
        '<label class="field grow"><span>اسم الاختبار</span><input id="gc-name" required placeholder="مثال: اختبار أكتوبر"></label>' +
        '<label class="field" style="min-width:110px"><span>الدرجة</span><input id="gc-max" type="number" min="0.5" step="0.5" required placeholder="10"></label>' +
        '<button class="btn primary" type="submit">إضافة</button></div></form>' +
      (items.length ? '<div class="card"><h3>' + esc(sel.term) + ' — المجموع <span class="num">' + fmt(sum) + '</span></h3><div class="table-wrap" style="box-shadow:none"><table class="t"><thead><tr><th>م</th><th>الاختبار</th><th>الدرجة</th><th>الترتيب</th><th>درجات مرصودة</th><th></th></tr></thead><tbody>' +
        items.map(function (x, i) {
          return '<tr><td class="n">' + n(i + 1) + '</td><td><input class="cfg-in" data-cname="' + x.id + '" value="' + esc(x.name) + '" style="width:100%;min-width:180px"></td>' +
            '<td><input class="cfg-in" type="number" min="0.5" step="0.5" data-cmax="' + x.id + '" value="' + x.max + '" style="width:90px"></td>' +
            '<td><input class="cfg-in" type="number" step="1" data-csort="' + x.id + '" value="' + x.sort + '" style="width:80px"></td>' +
            '<td>' + n(used[x.id] || 0) + '</td><td><button class="btn sm danger" data-cdel="' + x.id + '">حذف</button></td></tr>';
        }).join('') + '</tbody></table></div><p class="save-state" style="margin:10px 0 0">التعديل يُحفظ عند الخروج من الخانة.</p></div>'
        : '<div class="card empty">لا اختبارات في هذا الفصل بعد.</div>');
  }
  function wireConfig(box) {
    var form = F.el('gc-form');
    form.onsubmit = function (e) {
      e.preventDefault();
      var name = F.el('gc-name').value.trim(), max = parseFloat(F.el('gc-max').value);
      if (!name || !(max > 0)) return;
      store.items.push({ id: uid(), term: sel.term, name: name, max: max, sort: termItems(sel.term).length + 1 });
      saveStore(); renderConfig(box); wireConfig(box);
    };
    box.onchange = function (e) {
      var t = e.target, id = t.dataset.cname || t.dataset.cmax || t.dataset.csort; if (!id) return;
      var it = store.items.find(function (x) { return x.id === id; }); if (!it) return;
      if (t.dataset.cname) { var v = t.value.trim(); if (!v) { t.value = it.name; return; } it.name = v; }
      else if (t.dataset.cmax) { var m = parseFloat(t.value); if (!(m > 0)) { t.value = it.max; return; } it.max = m; }
      else { var s = parseInt(t.value, 10); if (isNaN(s)) { t.value = it.sort; return; } it.sort = s; }
      saveStore(); renderConfig(box); wireConfig(box);
    };
    box.onclick = function (e) {
      var b = e.target.closest('[data-cdel]'); if (!b) return;
      var it = store.items.find(function (x) { return x.id === b.dataset.cdel; });
      if (!it || !confirm('حذف «' + it.name + '»؟ ستُحذف كل الدرجات المرصودة عليه.')) return;
      store.items = store.items.filter(function (x) { return x.id !== it.id; });
      Object.keys(store.scores).forEach(function (k) { delete store.scores[k][it.id]; });
      saveStore(); renderConfig(box); wireConfig(box);
    };
  }

  F.register('grades', function (app, q) {
    var d = F.S.data;
    if (q && q.section) sel.section = q.section;
    if (q && q.tab) sel.tab = q.tab;
    if (!sel.section || !d.secById[sel.section]) sel.section = d.sections[0].id;
    if (!sel.term) sel.term = F.CFG.TERMS[0];
    if (!sel.subject) sel.subject = F.CFG.SUBJECTS[0];
    function opt(v, l, cur) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(l) + '</option>'; }
    function draw() {
      F.el('g-section-field').style.display = sel.tab === 'config' ? 'none' : '';
      F.el('g-subject-field').style.display = sel.tab === 'entry' ? '' : 'none';
      document.querySelectorAll('.tab').forEach(function (t) { t.setAttribute('aria-selected', String(t.dataset.tab === sel.tab)); });
      var box = F.el('g-box'); box.onclick = box.oninput = box.onchange = box.onkeydown = null;
      if (sel.tab === 'entry') renderEntry(box); else if (sel.tab === 'summary') renderSummary(box); else { renderConfig(box); wireConfig(box); }
    }
    app.innerHTML = '<div class="page-head"><div><h2>الدرجات</h2><p>رصد درجات الطلاب وكشف الصف وإعداد البنود — العام الدراسي ' + esc(F.CFG.SCHOOL_YEAR) + '</p></div></div>' +
      '<div class="filters no-print">' +
        '<label class="field" id="g-term-field"><span>الفصل</span><select id="g-term">' + F.CFG.TERMS.map(function (t) { return opt(t, t, sel.term); }).join('') + '</select></label>' +
        '<label class="field" id="g-section-field"><span>الشعبة</span><select id="g-section">' + d.sections.map(function (s) { return opt(s.id, s.name, sel.section); }).join('') + '</select></label>' +
        '<label class="field" id="g-subject-field"><span>المادة</span><select id="g-subject">' + F.CFG.SUBJECTS.map(function (s) { return opt(s, s, sel.subject); }).join('') + '</select></label>' +
      '</div>' +
      '<div class="tabs no-print" role="tablist"><button class="tab" role="tab" data-tab="entry">رصد الدرجات</button><button class="tab" role="tab" data-tab="summary">كشف الصف</button><button class="tab" role="tab" data-tab="config">إعداد الدرجات</button></div>' +
      '<div id="g-box"></div>';
    F.el('g-section').onchange = function (e) { sel.section = e.target.value; draw(); };
    F.el('g-term').onchange = function (e) { sel.term = e.target.value; draw(); };
    F.el('g-subject').onchange = function (e) { sel.subject = e.target.value; draw(); };
    document.querySelector('.tabs').onclick = function (e) { var t = e.target.closest('.tab'); if (t) { sel.tab = t.dataset.tab; draw(); } };
    draw();
  });
})();
