// شاشة الدرجات: رصد الدرجات، كشف الصف، وإعداد الدرجات (بنود كل فصل ودرجتها) على نمط موقع الركيزة.
// بنود الدرجات تُعدّ مرة لكل فصل دراسي وتنطبق على كل الشعب والمواد؛ والمعلم/الإدارة يرصد الدرجة لكل طالب في كل مادة.
// التخزين: محلي (localStorage) عند عدم ضبط Supabase، وإلا جداول grade_items و grades بصلاحيات RLS.
(function () {
  var F = FG, esc = F.esc, n = F.n, KEY = 'fursan.grades.v2';
  var sel = { section: '', term: '', subject: '', tab: 'entry', topScope: 'section', topSubject: '', topN: 10 };

  // store (في الذاكرة) = { items:[{id,term,name,max,sort}], scores:{ 'sectionId|subject': { itemId: { studentId: number } } } }
  // محلي: يُحفظ في localStorage. سحابي (Supabase): الجداول grade_items و grades، والصلاحيات تفرضها RLS (supabase/03_grades.sql).
  function cloud() { return !!F.S.sb; }
  function loadLocal() { try { var s = JSON.parse(localStorage.getItem(KEY)); if (s && s.items) return s; } catch (e) { /* تالف: نبدأ من جديد */ } return { v: 2, items: [], scores: {} }; }
  var store = null, itemsReady = null, loadedSections = {}, pending = {}, flushing = false;
  function role() { return F.S.role; }
  function canWrite() { return role() === 'superadmin' || role() === 'teacher'; }
  function canConfig() { return role() === 'superadmin'; }
  function status(msg, cls) { var s = F.el('save-state'); if (s) { s.textContent = msg; s.className = 'save-state' + (cls ? ' ' + cls : ''); } }
  function saveLocal() { localStorage.setItem(KEY, JSON.stringify(store)); status('تم الحفظ', 'ok'); }

  function fetchAll(build) {
    var out = [];
    return (function next(from) {
      return build().range(from, from + 999).then(function (r) {
        if (r.error) throw new Error(r.error.message);
        out = out.concat(r.data); return r.data.length === 1000 ? next(from + 1000) : out;
      });
    })(0);
  }
  function ensureItems() {
    if (itemsReady) return itemsReady;
    if (!cloud()) { store = loadLocal(); return (itemsReady = Promise.resolve()); }
    store = { v: 2, items: [], scores: {} };
    return (itemsReady = F.S.sb.from('grade_items').select('*').order('term').order('sort').then(function (r) {
      if (r.error) { itemsReady = null; throw new Error(r.error.message); }
      store.items = r.data.map(function (x) { return { id: x.id, term: x.term, name: x.name, max: Number(x.max_score), sort: x.sort }; });
    }));
  }
  function ensureScores(section) {
    if (!cloud() || loadedSections[section]) return loadedSections[section] || Promise.resolve();
    var ids = F.S.data.students.filter(function (x) { return x.sectionId === section; }).map(function (x) { return x.id; });
    if (!ids.length) return Promise.resolve();
    return (loadedSections[section] = fetchAll(function () { return F.S.sb.from('grades').select('item_id,student_id,subject,score').in('student_id', ids).order('item_id').order('student_id').order('subject'); }).then(function (rows) {
      rows.forEach(function (g) { var k = section + '|' + g.subject, bk = store.scores[k] || (store.scores[k] = {}), m = bk[g.item_id] || (bk[g.item_id] = {}); m[g.student_id] = Number(g.score); });
    }).catch(function (e) { delete loadedSections[section]; throw e; }));
  }
  // كتابة الدرجات إلى Supabase على دفعات (بعد توقف الكتابة 0.6 ثانية)
  function flush() {
    if (flushing || !Object.keys(pending).length) return;
    flushing = true;
    var batch = pending; pending = {};
    var ups = [], dels = [];
    Object.keys(batch).forEach(function (k) { var x = batch[k]; (x.score === null ? dels : ups).push(x); });
    var ops = [];
    if (ups.length) ops.push(F.S.sb.from('grades').upsert(ups, { onConflict: 'item_id,student_id,subject' }));
    dels.forEach(function (x) { ops.push(F.S.sb.from('grades').delete().eq('item_id', x.item_id).eq('student_id', x.student_id).eq('subject', x.subject)); });
    Promise.all(ops).then(function (rs) {
      var err = rs.filter(function (r) { return r.error; })[0];
      if (err) throw new Error(err.error.message);
      status('تم الحفظ', 'ok');
    }).catch(function (e) {
      Object.keys(batch).forEach(function (k) { if (!(k in pending)) pending[k] = batch[k]; });
      status('تعذّر الحفظ: ' + e.message, 'bad');
    }).then(function () { flushing = false; if (Object.keys(pending).length && !/تعذّر/.test((F.el('save-state') || {}).textContent || '')) saveSoon(); });
  }
  window.addEventListener('pagehide', function () { if (cloud()) flush(); });
  var timer = null;
  function saveSoon() {
    status('جارٍ الحفظ…');
    clearTimeout(timer); timer = setTimeout(cloud() ? flush : saveLocal, 600);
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
  F.gradesCounts = function () {
    return ensureItems().then(function () {
      if (cloud()) return F.S.sb.from('grades').select('*', { count: 'exact', head: true }).then(function (r) { if (r.error) throw new Error(r.error.message); return { items: store.items.length, scores: r.count || 0 }; });
      var scores = 0;
      Object.keys(store.scores).forEach(function (k) { Object.keys(store.scores[k]).forEach(function (i) { scores += Object.keys(store.scores[k][i]).length; }); });
      return { items: store.items.length, scores: scores };
    });
  };

  // ---------- رصد الدرجات ----------
  function renderEntry(box) {
    var items = termItems(sel.term), stu = roster(), sec = F.S.data.secById[sel.section], bk = bucket(false);
    if (!items.length) { box.innerHTML = '<div class="card empty">لم تُعدّ بنود الدرجات لـ«' + esc(sel.term) + '» بعد.<br>' + (canConfig() ? '<a class="btn primary" style="margin-top:12px" href="#/grades?tab=config">إعداد الدرجات</a>' : '<br>تُعدّها الإدارة.') + '</div>'; return; }
    if (!stu.length) { box.innerHTML = '<div class="card empty">لا يوجد طلاب نشطون في هذه الشعبة</div>'; return; }
    var maxSum = items.reduce(function (a, i) { return a + i.max; }, 0);
    var body = stu.map(function (s, i) {
      var cells = items.map(function (it) {
        var v = (bk[it.id] || {})[s.id];
        return '<td><input class="sc' + (typeof v === 'number' && v > it.max ? ' bad' : '') + '" inputmode="decimal"' + (canWrite() ? '' : ' disabled') + ' data-stu="' + esc(s.id) + '" data-item="' + it.id + '" value="' + (typeof v === 'number' ? v : '') + '" aria-label="' + esc(it.name + ' — ' + s.name) + '"></td>';
      }).join('');
      return '<tr data-row="' + esc(s.id) + '"><td class="n">' + n(i + 1) + '</td><td class="nm">' + esc(s.name) + '</td>' + cells + '<td class="tot"></td><td class="pct"></td><td class="lab"></td></tr>';
    }).join('');
    var foot = '<tr><td></td><td>المتوسط</td>' + items.map(function (it) { return '<td data-avg="' + it.id + '"></td>'; }).join('') + '<td data-avg="_tot"></td><td data-avg="_pct"></td><td></td></tr>' +
      '<tr><td></td><td>الأعلى / الأدنى</td>' + items.map(function (it) { return '<td data-mm="' + it.id + '"></td>'; }).join('') + '<td data-mm="_tot"></td><td></td><td></td></tr>';
    box.innerHTML = '<div class="actions no-print" style="margin-bottom:12px"><button class="btn" id="g-xlsx">تصدير Excel</button><button class="btn" id="g-pdf">تصدير PDF</button><button class="btn" id="g-print">طباعة</button><span class="save-state" id="save-state"></span>' +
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
      if (cloud()) pending[it.id + '|' + t.dataset.stu + '|' + sel.subject] = { item_id: it.id, student_id: t.dataset.stu, subject: sel.subject, score: v };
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
      else if (e.target.closest('#g-xlsx') || e.target.closest('#g-pdf')) {
        var bk = bucket(false), rows = [['الطالب'].concat(items.map(function (i) { return i.name + ' (' + i.max + ')'; }), ['المجموع', 'النسبة %'])];
        stu.forEach(function (s) { var t = totals(items, bk, s); rows.push([s.name].concat(items.map(function (i) { var v = (bk[i.id] || {})[s.id]; return v == null ? '' : v; }), [t.any ? t.tot : '', t.any ? Math.round(t.pct * 10) / 10 : ''])); });
        var ttl = 'درجات ' + sec.name + ' — ' + sel.subject;
        if (e.target.closest('#g-pdf')) F.exportPdf(ttl, rows); else F.exportXlsx('grades-' + sec.name + '-' + sel.subject, ttl, rows);
      }
    };
  }

  // ---------- كشف الصف ----------
  function renderSummary(box) {
    var items = termItems(sel.term), stu = roster(), sec = F.S.data.secById[sel.section], subjects = F.CFG.SUBJECTS;
    // المواد التي فيها درجات في هذه الشعبة فقط (وإلا فكلها): لا أعمدة فارغة للفيزياء في الصف الأول مثلًا
    var withData = subjects.filter(function (sub) { var b = store.scores[sel.section + '|' + sub] || {}; return items.some(function (it) { return b[it.id] && Object.keys(b[it.id]).length; }); });
    if (withData.length) subjects = withData;
    if (!items.length) { box.innerHTML = '<div class="card empty">لم تُعدّ بنود الدرجات بعد.</div>'; return; }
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
    box.innerHTML = '<div class="actions no-print" style="margin-bottom:12px"><button class="btn" id="s-xlsx">تصدير Excel</button><button class="btn" id="s-pdf">تصدير PDF</button><button class="btn" id="s-print">طباعة</button><span class="save-state">النسبة المئوية في كل مادة — ' + n(filled) + ' من ' + n(subjects.length) + ' مواد فيها درجات</span></div>' +
      '<div class="table-wrap"><table class="t g"><thead><tr><th>#</th><th>الطالب</th>' + subjects.map(function (s) { return '<th>' + esc(s) + '</th>'; }).join('') + '<th>المعدل</th><th>التقدير</th></tr></thead><tbody>' + rows.map(function (r) { return r.html; }).join('') + '</tbody></table></div>';
    F.el('s-print').onclick = function () { window.print(); };
    function sheetRows() { return [['الطالب'].concat(subjects, ['المعدل %'])].concat(rows.map(function (r) { return r.csv; })); }
    F.el('s-xlsx').onclick = function () { F.exportXlsx('class-sheet-' + sec.name, 'كشف درجات ' + sec.name, sheetRows()); };
    F.el('s-pdf').onclick = function () { F.exportPdf('كشف درجات ' + sec.name, sheetRows()); };
  }

  // ---------- الأوائل ----------
  // الترتيب بمعدل النسب المئوية في المواد (أو بمادة واحدة). يُرتَّب فقط من اكتملت درجاته في كل مواد شعبته التي فيها درجات، حتى لا يتقدم طالب لأن له درجة واحدة.
  function topScopeSections(all) {
    var cur = F.S.data.secById[sel.section];
    return sel.topScope === 'all' ? all : sel.topScope === 'stage' ? all.filter(function (x) { return cur && x.stage === cur.stage; }) : all.filter(function (x) { return x.id === sel.section; });
  }
  function computeTop(secs) {
    var items = termItems(sel.term), subjects = F.CFG.SUBJECTS, list = [], incomplete = 0;
    secs.forEach(function (sec) {
      var bks = {}; subjects.forEach(function (sub) { bks[sub] = store.scores[sec.id + '|' + sub] || {}; });
      var used = sel.topSubject ? [sel.topSubject] : subjects.filter(function (sub) { return items.some(function (it) { return bks[sub][it.id] && Object.keys(bks[sub][it.id]).length; }); });
      F.S.data.students.filter(function (x) { return x.status === 'نشط' && x.sectionId === sec.id; }).forEach(function (stu) {
        if (!used.length) return;
        var pcts = [];
        used.forEach(function (sub) { var t = totals(items, bks[sub], stu); if (t.any) pcts.push(t.pct); });
        if (pcts.length < used.length) { if (pcts.length) incomplete++; return; }
        list.push({ stu: stu, sec: sec, avg: pcts.reduce(function (a, b) { return a + b; }, 0) / pcts.length, subs: pcts.length });
      });
    });
    list.sort(function (a, b) { return b.avg - a.avg || a.stu.name.localeCompare(b.stu.name, 'ar'); });
    list.forEach(function (r, i) { r.rank = i && Math.abs(r.avg - list[i - 1].avg) < 0.005 ? list[i - 1].rank : i + 1; });   // المتساوون يشتركون في الترتيب
    return { list: list.filter(function (r) { return r.rank <= sel.topN; }), eligible: list.length, incomplete: incomplete };
  }
  function renderTop(box, allSections) {
    var items = termItems(sel.term);
    if (!items.length) { box.innerHTML = '<div class="card empty">لم تُعدّ بنود الدرجات لـ«' + esc(sel.term) + '» بعد.</div>'; return; }
    var secs = topScopeSections(allSections), res = computeTop(secs), cur = F.S.data.secById[sel.section];
    var scopeName = sel.topScope === 'all' ? 'كل المركز' : sel.topScope === 'stage' ? 'مرحلة ' + (cur ? cur.stage : '') : (cur ? cur.name : '');
    var what = sel.topSubject ? 'مادة ' + sel.topSubject : 'المعدل العام';
    var title = 'أوائل الطلاب — ' + scopeName + ' — ' + what + ' — ' + sel.term;
    function o(v, l, c) { return '<option value="' + esc(v) + '"' + (String(v) === String(c) ? ' selected' : '') + '>' + esc(l) + '</option>'; }
    var rows = [['الترتيب', 'الطالب', 'الشعبة', 'المرحلة', 'المعدل %', 'التقدير']].concat(res.list.map(function (r) { return [r.rank, r.stu.name, r.sec.name, r.sec.stage, Math.round(r.avg * 10) / 10, label(r.avg)[0]]; }));
    var medal = ['#D9A21B', '#8A98A8', '#B8743A'];
    box.innerHTML = '<div class="filters no-print" style="margin-bottom:12px">' +
        '<label class="field"><span>النطاق</span><select id="t-scope">' + o('section', 'الشعبة المختارة', sel.topScope) + o('stage', 'المرحلة كلها', sel.topScope) + o('all', 'كل المركز', sel.topScope) + '</select></label>' +
        '<label class="field"><span>الترتيب حسب</span><select id="t-subject">' + o('', 'المعدل العام', sel.topSubject) + F.CFG.SUBJECTS.map(function (x) { return o(x, x, sel.topSubject); }).join('') + '</select></label>' +
        '<label class="field"><span>عدد الأوائل</span><select id="t-n">' + [3, 5, 10, 20].map(function (x) { return o(x, 'أول ' + x, sel.topN); }).join('') + '</select></label>' +
        '<span class="actions" style="margin-inline-start:auto"><button class="btn" id="t-xlsx">تصدير Excel</button><button class="btn" id="t-pdf">تصدير PDF</button><button class="btn" id="t-print">طباعة</button></span></div>' +
      (res.list.length ? '<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(210px,1fr));margin-bottom:14px">' +
        res.list.filter(function (r) { return r.rank <= 3; }).slice(0, 3).map(function (r) {
          return '<div class="card" style="text-align:center;border-top:5px solid ' + medal[r.rank - 1] + '"><div style="width:46px;height:46px;margin:0 auto 8px;border-radius:50%;background:' + medal[r.rank - 1] + ';color:#fff;font-size:22px;font-weight:700;display:grid;place-items:center">' + n(r.rank) + '</div>' +
            '<h3 style="font-size:17px">' + esc(r.stu.name) + '</h3><div class="save-state">' + esc(r.sec.name) + '</div><div style="font-size:26px;font-weight:700;color:var(--sky-deep)" class="num">' + fmt(r.avg) + '%</div></div>';
        }).join('') + '</div>' : '') +
      '<div class="table-wrap"><table class="t"><thead><tr><th>الترتيب</th><th>الطالب</th><th>الشعبة</th><th>المعدل</th><th>التقدير</th></tr></thead><tbody>' +
        (res.list.length ? res.list.map(function (r) { var lb = label(r.avg); return '<tr><td class="n"><b>' + n(r.rank) + '</b></td><td class="nm">' + esc(r.stu.name) + '</td><td>' + esc(r.sec.name) + '</td><td><b class="num">' + fmt(r.avg) + '%</b></td><td><span class="tag ' + lb[1] + '">' + lb[0] + '</span></td></tr>'; }).join('')
          : '<tr><td colspan="5" class="empty">لا توجد درجات مكتملة بعد لترتيب الطلاب في هذا النطاق</td></tr>') + '</tbody></table></div>' +
      '<p class="save-state" style="margin:10px 0 0">' + n(res.eligible) + ' طالبًا مؤهلًا للترتيب' + (res.incomplete ? ' — ' + n(res.incomplete) + ' طالبًا لم تكتمل درجاتهم في كل المواد فلم يُرتَّبوا' : '') + '. المتساوون في المعدل يشتركون في الترتيب.</p>';
    F.el('t-scope').onchange = function (e) { sel.topScope = e.target.value; box.dispatchEvent(new CustomEvent('redraw')); };
    F.el('t-subject').onchange = function (e) { sel.topSubject = e.target.value; box.dispatchEvent(new CustomEvent('redraw')); };
    F.el('t-n').onchange = function (e) { sel.topN = Number(e.target.value); box.dispatchEvent(new CustomEvent('redraw')); };
    F.el('t-print').onclick = function () { window.print(); };
    F.el('t-xlsx').onclick = function () { F.exportXlsx('toppers', title, rows); };
    F.el('t-pdf').onclick = function () { F.exportPdf(title, rows); };
  }

  // ---------- إعداد الدرجات (المدير العام يعدّل، والمدير يطّلع) ----------
  function renderConfig(box) {
    var items = termItems(sel.term), sum = items.reduce(function (a, x) { return a + x.max; }, 0), ed = canConfig(), dis = ed ? '' : ' disabled';
    var used = {}; Object.keys(store.scores).forEach(function (k) { Object.keys(store.scores[k]).forEach(function (i) { used[i] = (used[i] || 0) + Object.keys(store.scores[k][i]).length; }); });
    box.innerHTML = '<p class="save-state" style="margin:0 0 12px">لكل فصل دراسي اختباراته ودرجة كلٍّ منها (مثل: اختبار أكتوبر 10، اختبار نصف الفصل 30). تنطبق على كل الشعب والمواد، ويُحسب المجموع من الرصد عليها.' + (ed ? '' : ' (للاطلاع فقط)') + '</p>' +
      (ed ? '<form class="card" id="gc-form" style="margin-bottom:16px"><h3>إضافة اختبار إلى «' + esc(sel.term) + '»</h3><div class="filters" style="margin:0">' +
        '<label class="field grow"><span>اسم الاختبار</span><input id="gc-name" required placeholder="مثال: اختبار أكتوبر"></label>' +
        '<label class="field" style="min-width:110px"><span>الدرجة</span><input id="gc-max" type="number" min="0.5" step="0.5" required placeholder="10"></label>' +
        '<button class="btn primary" type="submit">إضافة</button></div></form>' : '') +
      (items.length ? '<div class="card"><h3>' + esc(sel.term) + ' — المجموع <span class="num">' + fmt(sum) + '</span></h3><div class="table-wrap" style="box-shadow:none"><table class="t"><thead><tr><th>م</th><th>الاختبار</th><th>الدرجة</th><th>الترتيب</th>' + (cloud() ? '' : '<th>درجات مرصودة</th>') + (ed ? '<th></th>' : '') + '</tr></thead><tbody>' +
        items.map(function (x, i) {
          return '<tr><td class="n">' + n(i + 1) + '</td><td><input class="cfg-in" data-cname="' + x.id + '" value="' + esc(x.name) + '" style="width:100%;min-width:180px"' + dis + '></td>' +
            '<td><input class="cfg-in" type="number" min="0.5" step="0.5" data-cmax="' + x.id + '" value="' + x.max + '" style="width:90px"' + dis + '></td>' +
            '<td><input class="cfg-in" type="number" step="1" data-csort="' + x.id + '" value="' + x.sort + '" style="width:80px"' + dis + '></td>' +
            (cloud() ? '' : '<td>' + n(used[x.id] || 0) + '</td>') + (ed ? '<td><button class="btn sm danger" data-cdel="' + x.id + '">حذف</button></td>' : '') + '</tr>';
        }).join('') + '</tbody></table></div>' + (ed ? '<p class="save-state" style="margin:10px 0 0">التعديل يُحفظ عند الخروج من الخانة.</p>' : '') + '</div>'
        : '<div class="card empty">لا اختبارات في هذا الفصل بعد.</div>');
  }
  // ينفّذ عملية على البنود (محليًا أو في Supabase) ثم يعيد رسم الشاشة؛ الفشل يظهر برسالة ويُعاد تحميل البنود
  function cfgOp(box, local, remote) {
    var p;
    if (!cloud()) { try { local(); saveLocal(); p = Promise.resolve(); } catch (e) { p = Promise.reject(e); } }
    else p = remote().then(function (r) { if (r && r.error) throw new Error(r.error.message); return r; });
    return p.then(function () { renderConfig(box); wireConfig(box); }).catch(function (e) {
      alert('تعذّر الحفظ: ' + e.message);
      itemsReady = null; ensureItems().then(function () { renderConfig(box); wireConfig(box); });
    });
  }
  function wireConfig(box) {
    if (!canConfig()) { box.onchange = box.onclick = null; return; }
    F.el('gc-form').onsubmit = function (e) {
      e.preventDefault();
      var name = F.el('gc-name').value.trim(), max = parseFloat(F.el('gc-max').value), sort = termItems(sel.term).length + 1;
      if (!name || !(max > 0)) return;
      if (!cloud()) return cfgOp(box, function () { store.items.push({ id: uid(), term: sel.term, name: name, max: max, sort: sort }); });
      F.S.sb.from('grade_items').insert({ term: sel.term, name: name, max_score: max, sort: sort }).select().single().then(function (r) {
        if (r.error) { alert('تعذّر الحفظ: ' + r.error.message); return; }
        store.items.push({ id: r.data.id, term: r.data.term, name: r.data.name, max: Number(r.data.max_score), sort: r.data.sort }); renderConfig(box); wireConfig(box);
      });
    };
    box.onchange = function (e) {
      var t = e.target, id = t.dataset.cname || t.dataset.cmax || t.dataset.csort; if (!id) return;
      var it = store.items.find(function (x) { return x.id === id; }); if (!it) return;
      var patch, apply;
      if (t.dataset.cname) { var v = t.value.trim(); if (!v) { t.value = it.name; return; } patch = { name: v }; apply = function () { it.name = v; }; }
      else if (t.dataset.cmax) { var m = parseFloat(t.value); if (!(m > 0)) { t.value = it.max; return; } patch = { max_score: m }; apply = function () { it.max = m; }; }
      else { var so = parseInt(t.value, 10); if (isNaN(so)) { t.value = it.sort; return; } patch = { sort: so }; apply = function () { it.sort = so; }; }
      cfgOp(box, apply, function () { return F.S.sb.from('grade_items').update(patch).eq('id', id).then(function (r) { if (!r.error) apply(); return r; }); });
    };
    box.onclick = function (e) {
      var b = e.target.closest('[data-cdel]'); if (!b) return;
      var it = store.items.find(function (x) { return x.id === b.dataset.cdel; });
      if (!it || !confirm('حذف «' + it.name + '»؟ ستُحذف كل الدرجات المرصودة عليه.')) return;
      function apply() { store.items = store.items.filter(function (x) { return x.id !== it.id; }); Object.keys(store.scores).forEach(function (k) { delete store.scores[k][it.id]; }); }
      cfgOp(box, apply, function () { return F.S.sb.from('grade_items').delete().eq('id', it.id).then(function (r) { if (!r.error) apply(); return r; }); });
    };
  }

  F.register('grades', function (app, q) {
    var d = F.S.data, teacher = role() === 'teacher', token = 0;
    // المعلم: شعبه ومواده المكلّف بها فقط؛ غيره: كل الشعب والمواد
    var sections = teacher ? d.sections.filter(function (x) { return F.S.assign.some(function (a) { return a.section_id === x.id; }); }) : d.sections;
    function subjectsOf(sec) { return teacher ? F.S.assign.filter(function (a) { return a.section_id === sec; }).map(function (a) { return a.subject; }) : F.CFG.SUBJECTS; }
    if (q && q.section) sel.section = q.section;
    if (q && q.tab) sel.tab = q.tab;
    if (q && q.subject) sel.subject = q.subject;
    if (teacher && sel.tab !== 'entry') sel.tab = 'entry';
    if (!canConfig() && role() !== 'manager' && sel.tab === 'config') sel.tab = 'entry';
    if (!sections.length) { app.innerHTML = '<div class="page-head"><div><h2>الدرجات</h2></div></div><div class="card empty">لم تُكلَّف بأي شعبة أو مادة بعد. تواصل مع الإدارة.</div>'; return; }
    if (!sel.section || !sections.some(function (x) { return x.id === sel.section; })) sel.section = sections[0].id;
    if (!sel.term) sel.term = F.CFG.TERMS[0];
    function fixSubject() { var l = subjectsOf(sel.section); if (l.indexOf(sel.subject) < 0) sel.subject = l[0]; }
    function opt(v, l, cur) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(l) + '</option>'; }
    function fail(e) { F.el('g-box').innerHTML = '<div class="card empty"><h3>تعذّر تحميل الدرجات</h3><p class="num">' + esc(e.message) + '</p></div>'; }
    function draw() {
      fixSubject();
      var mine = ++token;
      F.el('g-subject').innerHTML = subjectsOf(sel.section).map(function (s) { return opt(s, s, sel.subject); }).join('');
      F.el('g-section-field').style.display = sel.tab === 'config' || (sel.tab === 'top' && sel.topScope === 'all') ? 'none' : '';
      F.el('g-subject-field').style.display = sel.tab === 'entry' ? '' : 'none';
      document.querySelectorAll('.tab').forEach(function (t) { t.setAttribute('aria-selected', String(t.dataset.tab === sel.tab)); });
      var box = F.el('g-box'); box.onclick = box.oninput = box.onchange = box.onkeydown = null;
      box.innerHTML = '<div class="loading">جارٍ التحميل…</div>';
      ensureItems().then(function () { return sel.tab === 'config' ? null : sel.tab === 'top' ? Promise.all(topScopeSections(sections).map(function (x) { return ensureScores(x.id); })) : ensureScores(sel.section); }).then(function () {
        if (mine !== token) return;   // اختار المستخدم شيئًا آخر أثناء التحميل
        if (sel.tab === 'entry') renderEntry(box); else if (sel.tab === 'summary') renderSummary(box); else if (sel.tab === 'top') renderTop(box, sections); else { renderConfig(box); wireConfig(box); }
      }).catch(fail);
    }
    app.innerHTML = '<div class="page-head"><div><h2>الدرجات</h2><p>' + (teacher ? 'رصد درجات شعبك ومواد تدريسك' : 'رصد درجات الطلاب وكشف الصف وإعداد البنود') + ' — العام الدراسي ' + esc(F.CFG.SCHOOL_YEAR) + '</p></div></div>' +
      '<div class="filters no-print">' +
        '<label class="field" id="g-term-field"><span>الفصل</span><select id="g-term">' + F.CFG.TERMS.map(function (t) { return opt(t, t, sel.term); }).join('') + '</select></label>' +
        '<label class="field" id="g-section-field"><span>الشعبة</span><select id="g-section">' + sections.map(function (s) { return opt(s.id, s.name, sel.section); }).join('') + '</select></label>' +
        '<label class="field" id="g-subject-field"><span>المادة</span><select id="g-subject"></select></label>' +
      '</div>' +
      '<div class="tabs no-print" role="tablist"><button class="tab" role="tab" data-tab="entry">رصد الدرجات</button>' + (teacher ? '' : '<button class="tab" role="tab" data-tab="summary">كشف الصف</button><button class="tab" role="tab" data-tab="top">الأوائل</button><button class="tab" role="tab" data-tab="config">إعداد الدرجات</button>') + '</div>' +
      '<div id="g-box"></div>';
    F.el('g-section').onchange = function (e) { sel.section = e.target.value; draw(); };
    F.el('g-term').onchange = function (e) { sel.term = e.target.value; draw(); };
    F.el('g-subject').onchange = function (e) { sel.subject = e.target.value; draw(); };
    F.el('g-box').addEventListener('redraw', function () { draw(); });
    document.querySelector('.tabs').onclick = function (e) { var t = e.target.closest('.tab'); if (t) { sel.tab = t.dataset.tab; draw(); } };
    draw();
  });
})();
