// شاشة الدرجات: رصد الدرجات، كشف الصف، كشف الطالب المطبوع، وإعداد الدرجات (بنود كل فصل ودرجتها) على نمط موقع الركيزة.
// بنود الدرجات تُعدّ مرة لكل فصل دراسي وتنطبق على كل الشعب والمواد؛ والمعلم/الإدارة يرصد الدرجة لكل طالب في كل مادة.
// التخزين: محلي (localStorage) عند عدم ضبط Supabase، وإلا جداول grade_items و grades بصلاحيات RLS.
(function () {
  var F = FG, esc = F.esc, n = F.n, KEY = 'fursan.grades.v2';
  var sel = { section: '', term: '', subject: '', tab: 'entry', topScope: 'section', topSubject: '', topN: 10, student: '' };

  // store (في الذاكرة) = { items:[{id,term,name,max,sort}], scores:{ 'sectionId|subject': { itemId: { studentId: number } } } }
  // محلي: يُحفظ في localStorage. سحابي (Supabase): الجداول grade_items و grades، والصلاحيات تفرضها RLS (supabase/03_grades.sql).
  function cloud() { return !!F.S.sb; }
  function loadLocal() { try { var s = JSON.parse(localStorage.getItem(KEY)); if (s && s.items) return s; } catch (e) { /* تالف: نبدأ من جديد */ } return { v: 2, items: [], scores: {} }; }
  var store = null, itemsReady = null, loadedSections = {}, pending = {}, flushing = false, edits = 0;
  // رصد كل الشعب، أو الشعبة والمادة المكلّف بها فقط
  function canWrite() { return F.has('grades.enter') || F.S.assign.some(function (a) { return a.section_id === sel.section && a.subject === sel.subject; }); }
  function canConfig() { return F.has('grades.config'); }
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
  function fetchItems() {
    return F.S.sb.from('grade_items').select('*').order('term').order('sort').then(function (r) {
      if (r.error) throw new Error(r.error.message);
      return r.data.map(function (x) { return { id: x.id, term: x.term, name: x.name, max: Number(x.max_score), sort: x.sort }; });
    });
  }
  function ensureItems() {
    if (itemsReady) return itemsReady;
    if (!cloud()) { store = loadLocal(); return (itemsReady = Promise.resolve()); }
    store = { v: 2, items: [], scores: {} };
    return (itemsReady = fetchItems().then(function (items) { store.items = items; }, function (e) { itemsReady = null; throw e; }));
  }
  function fetchScores(section) {
    var ids = F.S.data.students.filter(function (x) { return x.sectionId === section; }).map(function (x) { return x.id; });
    if (!ids.length) return Promise.resolve([]);
    return fetchAll(function () { return F.S.sb.from('grades').select('item_id,student_id,subject,score').in('student_id', ids).order('item_id').order('student_id').order('subject'); });
  }
  function mergeScores(section, rows) {
    rows.forEach(function (g) { var k = section + '|' + g.subject, bk = store.scores[k] || (store.scores[k] = {}), m = bk[g.item_id] || (bk[g.item_id] = {}); m[g.student_id] = Number(g.score); });
  }
  function ensureScores(section) {
    if (!cloud() || loadedSections[section]) return loadedSections[section] || Promise.resolve();
    return (loadedSections[section] = fetchScores(section).then(function (rows) { mergeScores(section, rows); }).catch(function (e) { delete loadedSections[section]; throw e; }));
  }
  // كتابة الدرجات إلى Supabase على دفعات (بعد توقف الكتابة 0.6 ثانية)
  function flush() {
    if (flushing || !Object.keys(pending).length) return flushing || Promise.resolve();
    flushing = true;
    var batch = pending; pending = {};
    var ups = [], dels = [];
    Object.keys(batch).forEach(function (k) { var x = batch[k]; (x.score === null ? dels : ups).push(x); });
    var ops = [];
    if (ups.length) ops.push(F.S.sb.from('grades').upsert(ups, { onConflict: 'item_id,student_id,subject' }));
    dels.forEach(function (x) { ops.push(F.S.sb.from('grades').delete().eq('item_id', x.item_id).eq('student_id', x.student_id).eq('subject', x.subject)); });
    return (flushing = Promise.all(ops).then(function (rs) {
      var err = rs.filter(function (r) { return r.error; })[0];
      if (err) throw new Error(err.error.message);
      status('تم الحفظ', 'ok');
    }).catch(function (e) {
      Object.keys(batch).forEach(function (k) { if (!(k in pending)) pending[k] = batch[k]; });
      status('تعذّر الحفظ: ' + e.message, 'bad');
    }).then(function () { flushing = false; if (Object.keys(pending).length && !/تعذّر/.test((F.el('save-state') || {}).textContent || '')) saveSoon(); }));
  }
  function unsaved() { return !!flushing || Object.keys(pending).length > 0; }
  // لكشف الطالب: يحفظ المعلّق ثم يعيد قراءة البنود ودرجات الشعبة من القاعدة.
  // false إن بقي شيء بلا حفظ: لا تُمسّ الذاكرة حتى لا تضيع قيمة مكتوبة. والاستبدال دفعة واحدة بعد وصول الجديد، فلا تبقى درجة محذوفة.
  function refreshSection(section) {
    return flush().then(flush).then(function () { return loadedSections[section]; }).catch(function () { /* تحميل سابق فشل */ }).then(function () {
      if (unsaved()) return false;
      var mark = edits;
      return Promise.all([fetchItems(), fetchScores(section)]).then(function (r) {
        if (unsaved() || edits !== mark) return false;
        store.items = r[0];
        Object.keys(store.scores).forEach(function (k) { if (k.indexOf(section + '|') === 0) delete store.scores[k]; });
        mergeScores(section, r[1]); loadedSections[section] = Promise.resolve();
        return true;
      });
    });
  }
  window.addEventListener('pagehide', function () { if (cloud()) flush(); });
  // قبل تبديل الدور: ما كُتب أثناء حفظ جارٍ يُحفظ بعده
  F.savers.push({
    save: function () { return flush().then(flush).then(function () { return !Object.keys(pending).length; }); },
    drop: function () { clearTimeout(timer); pending = {}; },
  });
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
  var label = F.RC.label;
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
      if (cloud()) { edits++; pending[it.id + '|' + t.dataset.stu + '|' + sel.subject] = { item_id: it.id, student_id: t.dataset.stu, subject: sel.subject, score: v }; }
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
        grade: lb ? lb[0] : '',
        csv: [s.name].concat(bks.map(function (bk) { var t = totals(items, bk, s); return t.any ? Math.round(t.pct * 10) / 10 : ''; }), [avg == null ? '' : Math.round(avg * 10) / 10]) };
    });
    box.innerHTML = '<div class="actions no-print" style="margin-bottom:12px"><button class="btn" id="s-xlsx">تصدير Excel</button><button class="btn" id="s-pdf">تصدير PDF</button><button class="btn" id="s-print">طباعة</button><span class="save-state">النسبة المئوية في كل مادة — ' + n(filled) + ' من ' + n(subjects.length) + ' مواد فيها درجات</span></div>' +
      '<div class="table-wrap"><table class="t g"><thead><tr><th>#</th><th>الطالب</th>' + subjects.map(function (s) { return '<th>' + esc(s) + '</th>'; }).join('') + '<th>المعدل</th><th>التقدير</th></tr></thead><tbody>' + rows.map(function (r) { return r.html; }).join('') + '</tbody></table></div>';
    function sheetRows() { return [['الطالب'].concat(subjects, ['المعدل %'])].concat(rows.map(function (r) { return r.csv; })); }
    F.el('s-xlsx').onclick = function () { F.exportXlsx('class-sheet-' + sec.name, 'كشف درجات ' + sec.name, sheetRows()); };
    // ورقة بالعرض: جدول الشاشة أعرض من الورقة الطولية فيُقص عند طباعته مباشرة
    function printSheet() {
      var all = sheetRows().map(function (r, i) { return r.concat(i ? rows[i - 1].grade : 'التقدير'); });
      F.exportPdf('كشف درجات ' + sec.name, all, { cls: 'af-sheet land class-sheet', prepare: function (div) {
        [].forEach.call(div.querySelectorAll('.pr-t tbody tr'), function (tr) {
          [].slice.call(tr.cells, 2).forEach(function (td) { if (td.textContent !== '' && Number(td.textContent) < 50) td.classList.add('pct-lo'); });
        });
      } });
    }
    F.el('s-print').onclick = F.el('s-pdf').onclick = printSheet;
  }

  // ---------- كشف الطالب ----------
  // أيام الغياب منذ أول أغسطس: { studentId: n }، أو null إن لم تُقرأ (وضع محلي، أو بلا صلاحية affairs.view، أو خطأ) فيُحذف السطر.
  // تُفحص الصلاحية هنا لأن RLS تُرجع صفوفًا فارغة لا خطأ، فيظهر الغياب صفرًا.
  function loadAbsent() {
    var ids = roster().map(function (s) { return s.id; });
    if (!cloud() || !F.has('affairs.view') || !ids.length) return Promise.resolve(null);
    var from = String(F.CFG.SCHOOL_YEAR).slice(0, 4) + '-08-01';
    return fetchAll(function () { return F.S.sb.from('attendance_view').select('student_id').eq('status', 'absent').gte('day', from).in('student_id', ids).order('student_id').order('day'); }).then(function (rows) {
      var m = {}; ids.forEach(function (id) { m[id] = 0; });
      rows.forEach(function (r) { m[r.student_id]++; });
      return m;
    }).catch(function (e) { if (window.console) console.error(e); return null; });
  }
  // مواد الكشف كما في صفحة ولي الأمر: كل مادة فيها درجة في هذا الفصل لأحد طلاب الشعبة النشطين (ومنهم الطالب نفسه)
  function cardSubjects(items, stu) {
    var prefix = sel.section + '|';
    return Object.keys(store.scores).filter(function (k) {
      var b = store.scores[k];
      return k.indexOf(prefix) === 0 && items.some(function (it) { return b[it.id] && stu.some(function (s) { return typeof b[it.id][s.id] === 'number'; }); });
    }).map(function (k) { return k.slice(prefix.length); });
  }
  function cardData(items, subjects, stu) {
    return F.RC.compute(items, subjects.map(function (sub) {
      var b = store.scores[sel.section + '|' + sub] || {}, scores = {};
      items.forEach(function (it) { var v = (b[it.id] || {})[stu.id]; if (typeof v === 'number') scores[it.id] = v; });
      return { subject: sub, scores: scores };
    }), F.CFG.SUBJECTS);
  }
  function cardHtml(stu, res, sec, absent, tableCls) {
    function num(v) { return v === null ? '—' : '<span class="num">' + fmt(v) + '</span>'; }
    function pct(v) { return v === null ? '—' : '<span class="num">' + fmt(v) + '%</span>'; }
    var homeroom = F.S.data.staffById[sec.homeroomStaffId];
    function sign(role, name) { return '<span>' + role + '<b>' + esc(F.RC.signName(name)) + '</b></span>'; }
    return '<section class="rc-page"><h2 class="rc-title">كشف درجات الطالب</h2>' +
      '<p class="rc-term">' + esc(sel.term + ' · العام الدراسي ' + F.CFG.SCHOOL_YEAR) + '</p>' +
      '<div class="rc-who"><span>الاسم: <b>' + esc(stu.name) + '</b></span><span>الشعبة: <b>' + esc(sec.name) + '</b></span></div>' +
      '<table class="' + tableCls + '"><thead><tr><th>المادة</th><th>المجموع</th><th>من</th><th>النسبة</th><th>التقدير</th></tr></thead><tbody>' +
      res.rows.map(function (r) { return '<tr><td>' + esc(r.subject) + '</td><td>' + num(r.total) + '</td><td>' + num(r.max) + '</td><td>' + pct(r.pct) + '</td><td>' + (r.label ? r.label[0] : '—') + '</td></tr>'; }).join('') +
      '</tbody></table>' +
      '<p class="rc-avg">المعدل العام: <b>' + pct(res.avg) + '</b>' + (res.avgLabel ? ' — ' + res.avgLabel[0] : '') + '</p>' +
      (absent ? '<p class="rc-absent">أيام الغياب منذ بداية العام: <b class="num">' + (absent[stu.id] || 0) + '</b></p>' : '') +
      '<div class="rc-sign">' + sign('مربي الصف', homeroom ? homeroom.name : sec.homeroom) + sign('مدير المركز', F.AFF.principal()) + '</div></section>';
  }
  var UNSAVED = 'لم تُحفظ بعض الدرجات المرصودة بعد، فلا يُطبع الكشف. تأكد من الاتصال بالإنترنت وانتظر اكتمال الحفظ ثم أعد المحاولة.';
  // { ok, absent }؛ ok = false: في الرصد ما لم يُحفظ. في السحابة يُقرأ من القاعدة في كل مرة، لا من الذاكرة.
  function loadCard() {
    return (cloud() ? refreshSection(sel.section) : Promise.resolve(true)).then(function (ok) {
      return ok ? loadAbsent().then(function (absent) { return { ok: true, absent: absent }; }) : { ok: false };
    });
  }
  // يرسم المعاينة، ويعيد دالة الطباعة (أو لا شيء إن لم يوجد ما يُطبع). current(): ما زال المستخدم على هذا العرض
  function renderCard(box, card, current) {
    if (!card.ok) { box.innerHTML = '<div class="card empty">' + UNSAVED + '</div>'; return; }
    var absent = card.absent;
    var items = termItems(sel.term), stu = roster(), sec = F.S.data.secById[sel.section];
    if (!items.length) { box.innerHTML = '<div class="card empty">لم تُعدّ بنود الدرجات لـ«' + esc(sel.term) + '» بعد.</div>'; return; }
    if (!stu.length) { box.innerHTML = '<div class="card empty">لا يوجد طلاب نشطون في هذه الشعبة</div>'; return; }
    var subjects = cardSubjects(items, stu);
    if (!subjects.length) { box.innerHTML = '<div class="card empty">لا توجد درجات مرصودة في هذه الشعبة لـ«' + esc(sel.term) + '» بعد.</div>'; return; }
    if (!stu.some(function (s) { return s.id === sel.student; })) sel.student = '';
    function chosen() { return stu.filter(function (s) { return !sel.student || s.id === sel.student; }).map(function (s) { return { stu: s, res: cardData(items, subjects, s) }; }); }
    function sheets(list, tableCls) { return list.map(function (c) { return cardHtml(c.stu, c.res, sec, absent, tableCls); }).join(''); }
    box.innerHTML = '<div class="filters no-print" style="margin-bottom:12px"><label class="field grow"><span>الطالب</span><select id="c-student"><option value="">كل طلاب الشعبة</option>' +
      stu.map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === sel.student ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') +
      '</select></label><span class="actions" style="margin-inline-start:auto"><button class="btn primary" id="c-print">طباعة / حفظ PDF</button></span></div><div class="rc-preview no-print" id="c-preview"></div>';
    function preview() { F.el('c-preview').innerHTML = sheets(chosen(), 't'); }
    F.el('c-student').onchange = function (e) { sel.student = e.target.value; preview(); };
    function print() {
      var list = chosen(), missing = list.reduce(function (a, c) { return a + c.res.missing; }, 0);
      if (missing > 0 && !confirm('درجات ناقصة: ' + missing + '. ستظهر المواد الناقصة «—». هل تريد الطباعة؟')) return;
      F.printReport('', sheets(list, 'pr-t'), { cls: 'rc-sheet', file: 'كشف درجات ' + (sel.student ? list[0].stu.name : sec.name) });
    }
    F.el('c-print').onclick = function () {
      if (!cloud()) return print();
      var btn = F.el('c-print'); btn.disabled = true;
      // قد صُحّحت درجة منذ فُتح التبويب: تُقرأ من جديد قبل الطباعة
      loadCard().then(function (fresh) {
        if (!current()) return;
        var go = renderCard(box, fresh, current);
        if (!fresh.ok) alert(UNSAVED); else if (go) go();
      }).catch(function (e) { btn.disabled = false; alert('تعذّر تحديث الدرجات: ' + e.message); });
    };
    preview();
    return print;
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

  // ---------- متابعة الرصد (الإدارة) ----------
  // مأخوذة من شاشة «متابعة الرصد» في موقع الركيزة: لكل شعبة ومادة مكلَّف بها معلم (teacher_classes) عدد الطلاب المرصودة درجاتهم في كل اختبار.
  // الحالة: «لم يُرصد» (لا درجة)، «جزئي»، «مكتمل» (درجة لكل طالب في كل اختبار). عروض: الشعب (خريطة حرارية)، المعلمون، التفصيل (جدول وتصدير).
  var GS = { loaded: false, busy: false, error: '', at: null, assigns: [], names: {}, grades: [], dr: null, cur: null, term: '', view: 'class', status: '', q: '', lim: 60, mf: false };
  var GS_LABEL = { none: 'لم يُرصد', part: 'جزئي', full: 'مكتمل' }, GS_ICON = { none: '!', part: '◐', full: '✓' };
  var GS_PATH = {
    refresh: '<path d="M20 6v5h-5"/><path d="M19 11a7.5 7.5 0 1 0-1.7 7.8"/>', search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.7M16 3.3a4 4 0 0 1 0 7.4"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>', book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4H6.5A2.5 2.5 0 0 0 4 6.5z"/><path d="M8 7h8M8 11h6"/>',
    download: '<path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M4 19h16"/>', chevron: '<path d="m9 18 6-6-6-6"/>', close: '<path d="m18 6-12 12M6 6l12 12"/>',
    alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 17h.01"/>', filter: '<path d="M4 5h16M7 12h10M10 19h4"/>'
  };
  function gsIcon(name, size) { return '<svg class="gs-i" width="' + (size || 20) + '" height="' + (size || 20) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + GS_PATH[name] + '</svg>'; }
  function gsAgo(iso) {
    if (!iso) return '';
    var m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    return m < 1 ? 'الآن' : m < 60 ? 'منذ ' + m + ' دقيقة' : m < 1440 ? 'منذ ' + Math.round(m / 60) + ' ساعة' : 'منذ ' + Math.round(m / 1440) + ' يوم';
  }
  function gsLoad(box) {
    if (GS.busy) return; GS.busy = true;
    var sb = F.S.sb;
    var p = !cloud() ? Promise.resolve() : Promise.all([
      fetchAll(function () { return sb.from('teacher_classes').select('user_id,section_id,subject').order('user_id').order('section_id').order('subject'); }),
      F.S.legacy ? sb.from('profiles').select('id,full_name,email') : sb.rpc('assigned_teachers'),
      fetchAll(function () { return sb.from('grades').select('item_id,student_id,subject,updated_by,updated_at').order('item_id').order('student_id').order('subject'); })
    ]).then(function (r) {
      if (r[1].error) throw new Error(r[1].error.message);
      GS.assigns = r[0]; GS.grades = r[2]; GS.names = {};
      (r[1].data || []).forEach(function (x) { GS.names[x.id] = x.name || x.full_name || F.shownName(x.email) || '—'; });
    });
    ensureItems().then(function () { return p; }).then(function () { GS.error = ''; GS.at = new Date(); }).catch(function (e) { GS.error = e.message || String(e); })
      .then(function () { GS.busy = false; GS.loaded = true; if (box.isConnected) renderStatus(box); });
  }
  function gsLastBy() {
    var m = {}; GS.grades.forEach(function (g) { if (g.updated_by && g.updated_at && (!m[g.updated_by] || g.updated_at > m[g.updated_by])) m[g.updated_by] = g.updated_at; });
    return m;
  }
  // صف لكل (شعبة، مادة): معلموها، وعدد المرصودة درجاتهم في كل اختبار، والحالة
  function gsCompute(term) {
    var items = store.items.filter(function (x) { return term === '*' || x.term === term; }).sort(function (a, b) { return a.sort - b.sort; }), d = F.S.data;
    var stuBy = {}, secOf = {};
    d.students.forEach(function (s) { if (s.status === 'نشط' && s.sectionId) { (stuBy[s.sectionId] || (stuBy[s.sectionId] = [])).push(s.id); secOf[s.id] = s.sectionId; } });
    var rec = {};   // شعبة|مادة|اختبار ← عدد الطلاب المرصودة درجاتهم
    function count(sec, subj, item, n) { var k = sec + '\u0001' + subj + '\u0001' + item; rec[k] = (rec[k] || 0) + n; }
    if (cloud()) GS.grades.forEach(function (g) { if (secOf[g.student_id]) count(secOf[g.student_id], g.subject, g.item_id, 1); });
    else Object.keys(store.scores).forEach(function (k) { var i = k.indexOf('|'), sec = k.slice(0, i), subj = k.slice(i + 1); Object.keys(store.scores[k]).forEach(function (it) { count(sec, subj, it, Object.keys(store.scores[k][it]).filter(function (id) { return secOf[id] === sec; }).length); }); });
    var map = {};
    function row(sec, subj) { var k = sec + '\u0001' + subj; return map[k] || (map[k] = { sec: sec, cls: (d.secById[sec] || { name: sec }).name, subject: subj, teachers: [], tids: [] }); }
    if (cloud()) GS.assigns.forEach(function (a) { if (!stuBy[a.section_id]) return; var e = row(a.section_id, a.subject), nm = GS.names[a.user_id] || '—'; if (e.tids.indexOf(a.user_id) < 0) { e.tids.push(a.user_id); e.teachers.push(nm); } });
    else Object.keys(store.scores).forEach(function (k) { var i = k.indexOf('|'), sec = k.slice(0, i); if (stuBy[sec]) row(sec, k.slice(i + 1)); });
    var rows = Object.keys(map).map(function (k) {
      var e = map[k], n = stuBy[e.sec].length, got = 0;
      e.total = n; e.per = items.map(function (it) { var c = Math.min(n, rec[e.sec + '\u0001' + e.subject + '\u0001' + it.id] || 0); got += c; return c; });
      e.got = got; e.need = items.length * n;
      e.pct = e.need ? Math.round(got / e.need * 100) : 0;
      e.status = got === 0 ? 'none' : got >= e.need ? 'full' : 'part';
      return e;
    }).sort(function (a, b) { return ((d.secById[a.sec] || {}).order || 0) - ((d.secById[b.sec] || {}).order || 0) || a.subject.localeCompare(b.subject, 'ar'); });
    return { items: items, rows: rows };
  }
  function gsBadge(st, pct) { return '<span class="gs-badge ' + st + '"><b>' + GS_ICON[st] + '</b>' + GS_LABEL[st] + (st === 'part' && pct != null ? ' ' + pct + '%' : '') + '</span>'; }
  function gsTally(rows) { var t = { none: 0, part: 0, full: 0 }; rows.forEach(function (r) { t[r.status]++; }); return t; }
  function gsMatch(r) {
    if (GS.status && r.status !== GS.status) return false;
    var q = F.norm(GS.q);
    return !q || F.norm(r.cls + ' ' + r.subject + ' ' + r.teachers.join(' ')).indexOf(q) > -1;
  }
  function gsTeacherGroups(rows) {
    var m = {}, last = gsLastBy();
    rows.forEach(function (r) {
      (r.teachers.length ? r.teachers : ['بلا معلم مكلَّف']).forEach(function (k) {
        var g = m[k] || (m[k] = { name: k, rows: [], tids: [], cls: {}, subs: {}, got: 0, need: 0 });
        g.rows.push(r); g.cls[r.cls] = 1; g.subs[r.subject] = 1; g.got += r.got; g.need += r.need;
        var id = r.tids[r.teachers.indexOf(k)]; if (id && g.tids.indexOf(id) < 0) g.tids.push(id);
      });
    });
    return Object.keys(m).map(function (k) {
      var g = m[k]; g.t = gsTally(g.rows); g.pct = g.need ? Math.round(g.got / g.need * 100) : 0;
      g.last = g.tids.map(function (id) { return last[id] || ''; }).sort().pop() || '';
      g.initials = k.split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w.charAt(0); }).join('');
      return g;
    });
  }
  function gsTop(o) {
    var t = o.tally, total = t.none + t.part + t.full;
    var views = [['class', 'الشعب', 'grid'], ['teacher', 'المعلمون', 'users'], ['detail', 'التفصيل', 'table']];
    var cards = ['full', 'part', 'none'].map(function (k) {
      return '<button type="button" class="gs-sum ' + k + (GS.status === k ? ' sel' : '') + '" data-gs-status="' + k + '" aria-pressed="' + (GS.status === k) + '"><span class="gs-sico">' + GS_ICON[k] + '</span><span><span class="gs-slabel">' + GS_LABEL[k] + '</span><strong>' + n(t[k]) + '</strong><small>مادة من أصل ' + n(total) + '</small></span><span class="gs-sarr">' + gsIcon('chevron', 17) + '</span></button>';
    }).join('');
    var chips = '<button type="button" class="' + (GS.status === '' ? 'on' : '') + '" data-gs-status="">الكل <b>' + n(total) + '</b></button>' + ['full', 'part', 'none'].map(function (k) {
      return '<button type="button" class="' + k + (GS.status === k ? ' on' : '') + '" data-gs-status="' + k + '"><i>' + GS_ICON[k] + '</i>' + GS_LABEL[k] + '</button>';
    }).join('');
    var terms = F.CFG.TERMS.map(function (t) { return [t, t]; }).concat([['*', 'الفصلان معًا']]);
    return '<header class="gs-head"><div><p class="gs-eye">الاختبارات والدرجات</p><h1>متابعة الرصد</h1><p>راقب اكتمال درجات الطلاب وحدّد المتأخرين بسرعة.</p></div>' +
        '<div class="gs-upd"><button type="button" class="gs-btn primary" data-gs-reload>' + gsIcon('refresh', 18) + ' تحديث</button><span><i></i> آخر تحديث ' + (GS.at ? gsAgo(GS.at.toISOString()) : '—') + '</span></div></header>' +
      '<section class="gs-strip"><div class="gs-done"><div class="gs-ring" style="--p:' + o.pct + '%" role="img" aria-label="نسبة الإنجاز الكلية ' + o.pct + ' بالمئة"><div><strong>' + n(o.pct) + '%</strong><span>نسبة الإنجاز</span></div></div>' +
        '<div><p class="gs-eye">الإجمالي</p><h2>' + n(t.full) + ' من ' + n(total) + ' مادة مكتملة</h2><p>مادة في شعبة، بحسب تكليف المعلمين واختبارات الفصل.</p></div></div><div class="gs-sums">' + cards + '</div></section>' +
      '<div class="gs-bar"><div class="gs-top"><div class="gs-seg" role="group" aria-label="الفصل الدراسي">' + terms.map(function (x) { return '<button type="button" class="' + (x[0] === GS.term ? 'on' : '') + '" data-gs-term="' + esc(x[0]) + '">' + esc(x[1]) + '</button>'; }).join('') + '</div>' +
        '<nav class="gs-tabs" aria-label="طريقة العرض">' + views.map(function (v) { return '<button type="button" class="' + (GS.view === v[0] ? 'on' : '') + '" data-gs-view="' + v[0] + '">' + gsIcon(v[2], 18) + v[1] + '</button>'; }).join('') + '</nav></div>' +
        '<button type="button" class="gs-mf" data-gs-mf>' + gsIcon('filter', 18) + ' البحث والمرشحات <span>' + (GS.status ? 1 : 0) + '</span></button>' +
        '<div class="gs-filters' + (GS.mf ? ' show' : '') + '"><div class="gs-chips"><span>الحالة:</span>' + chips + '</div>' +
        '<label class="gs-search">' + gsIcon('search', 19) + '<input id="gs-q" type="search" value="' + esc(GS.q) + '" placeholder="ابحث باسم شعبة أو معلم أو مادة…" aria-label="بحث" autocomplete="off">' + (GS.q ? '<button type="button" data-gs-clearq aria-label="مسح البحث">' + gsIcon('close', 15) + '</button>' : '') + '</label></div></div>';
  }
  function gsNone(msg, sub) { return '<div class="gs-empty"><span>' + gsIcon('search', 28) + '</span><h3>' + (msg || 'لا توجد نتائج مطابقة') + '</h3><p>' + (sub || 'جرّب تغيير عبارة البحث أو إلغاء بعض المرشحات.') + '</p></div>'; }
  function gsBars(items, per, total) {
    return items.map(function (x, i) {
      var c = per[i], st = c === 0 ? 'none' : c >= total ? 'full' : 'part';
      return '<div class="gs-dt"><div><b>' + esc(x.name) + '</b><span>' + n(c) + ' / ' + n(total) + '</span></div><div class="gs-pb"><i class="' + st + '" style="width:' + (total ? Math.round(c / total * 100) : 0) + '%"></i></div></div>';
    }).join('');
  }
  function gsDrawer(d) {
    var dr = GS.dr; if (!dr) return '';
    var head = '', meta = '', sum = '', body = '', note = '';
    var box = function (k, v) { return '<div><span>' + k + '</span><b>' + v + '</b></div>'; };
    var summary = function (label, txt, pct, st) { return '<div class="gs-dsum"><span>' + label + '</span><strong>' + txt + '</strong><div class="gs-pb"><i class="' + st + '" style="width:' + pct + '%"></i></div></div>'; };
    if (dr.type === 'row') {
      var r = d.rows[dr.i]; if (!r) return '';
      var last = gsLastBy(), lt = r.tids.map(function (id) { return last[id] || ''; }).sort().pop();
      head = r.subject; meta = box('الشعبة', esc(r.cls)) + box('المعلم', esc(r.teachers.join('، ')) || '—') + box('الحالة', gsBadge(r.status, r.pct)) + box('عدد الطلاب', n(r.total));
      sum = summary('إجمالي الرصد', n(r.got) + ' / ' + n(r.need), r.pct, r.status);
      body = '<h3>الاختبارات</h3>' + gsBars(d.items, r.per, r.total);
      note = lt ? 'آخر رصد لمعلم المادة ' + gsAgo(lt) + '.' : 'لم يُسجَّل رصد لمعلم المادة بعد.';
    } else {
      var g = gsTeacherGroups(d.rows).filter(function (x) { return x.name === dr.name; })[0]; if (!g) return '';
      head = g.name; meta = box('الشعب', n(Object.keys(g.cls).length)) + box('المواد', n(Object.keys(g.subs).length)) + box('مكتمل', n(g.t.full)) + box('غير مرصود', n(g.t.none));
      sum = summary('إنجاز المعلم', n(g.pct) + '%', g.pct, g.t.full === g.rows.length ? 'full' : g.pct ? 'part' : 'none');
      body = '<h3>المواد والشعب</h3>' + g.rows.map(function (r) { return '<div class="gs-dt"><div><b>' + esc(r.subject) + ' — ' + esc(r.cls) + '</b>' + gsBadge(r.status, r.pct) + '</div><div class="gs-pb"><i class="' + r.status + '" style="width:' + r.pct + '%"></i></div></div>'; }).join('');
      note = g.last ? 'آخر رصد ' + gsAgo(g.last) + '.' : 'لم يُسجَّل لهذا المعلم رصد بعد.';
    }
    return '<div class="gs-layer" data-gs-close role="presentation"><aside class="gs-drawer" role="dialog" aria-modal="true" aria-labelledby="gs-dt">' +
      '<div class="gs-dhead"><div><p class="gs-eye">تفاصيل الرصد</p><h2 id="gs-dt">' + esc(head) + '</h2></div><button type="button" class="gs-ib" data-gs-close aria-label="إغلاق">' + gsIcon('close') + '</button></div>' +
      '<div class="gs-dmeta">' + meta + '</div>' + sum + '<div class="gs-dtests">' + body + '</div>' +
      (note ? '<div class="gs-dnote">' + gsIcon('alert', 18) + '<p><b>آخر نشاط</b><br>' + esc(note) + '</p></div>' : '') + '</aside></div>';
  }
  function renderStatus(box) {
    var skeleton = '<div class="gs"><div class="gs-empty"><b>جارٍ تحميل بيانات الرصد…</b><div class="gs-skel"><i></i><i></i><i></i></div></div></div>';
    if (!GS.loaded) { box.innerHTML = skeleton; gsLoad(box); return; }
    if (GS.error) { box.innerHTML = '<div class="gs"><div class="gs-empty"><span class="err">' + gsIcon('alert', 28) + '</span><h3>تعذّر تحميل البيانات</h3><p>' + esc(GS.error) + '</p><button type="button" class="gs-btn" data-gs-reload>إعادة المحاولة</button></div></div>'; wireStatus(box); return; }
    if (!GS.term) GS.term = sel.term;
    var d = gsCompute(GS.term), all = d.rows; GS.cur = d;
    var got = all.reduce(function (a, r) { return a + r.got; }, 0), need = all.reduce(function (a, r) { return a + r.need; }, 0);
    var top = gsTop({ tally: gsTally(all), pct: need ? Math.round(got / need * 100) : 0 });
    var body = '';
    if (!d.items.length) body = '<div class="gs-empty"><span>' + gsIcon('book', 28) + '</span><h3>لم تُعدّ اختبارات لهذا الفصل بعد</h3><p>ستظهر الاختبارات هنا بعد إعدادها في «إعداد الدرجات».</p></div>';
    else if (!all.length) body = gsNone('لا مواد مكلَّف بها معلمون بعد', cloud() ? 'تُكلَّف المعلمون بالشعب والمواد من شاشة «المستخدمون».' : 'الوضع المحلي بلا تكليفات؛ تظهر المواد التي فيها درجات فقط.');
    else if (GS.view === 'detail') {
      var rows = all.filter(gsMatch);
      body = rows.length ? '<section class="gs-card"><div class="gs-sh"><div><p class="gs-eye">السجل الكامل</p><h2>تفصيل الرصد</h2><p>' + n(rows.length) + ' سجلًا مطابقًا للعرض الحالي</p></div>' +
        '<button type="button" class="gs-btn" data-gs-xlsx>' + gsIcon('download', 18) + ' تصدير Excel</button></div><div class="gs-scroll"><table class="gs-tbl"><thead><tr><th>الشعبة</th><th>المادة</th><th>المعلم</th>' + d.items.map(function (x) { return '<th>' + esc(x.name) + '</th>'; }).join('') + '<th>الحالة</th></tr></thead><tbody>' +
        rows.slice(0, GS.lim).map(function (r) {
          return '<tr><td><b>' + esc(r.cls) + '</b></td><td>' + esc(r.subject) + '</td><td>' + (esc(r.teachers.join('، ')) || '—') + '</td>' +
            r.per.map(function (c) { return '<td class="' + (c === 0 ? 'none' : c >= r.total ? 'full' : 'part') + '">' + n(c) + ' / ' + n(r.total) + '</td>'; }).join('') + '<td>' + gsBadge(r.status, r.pct) + '</td></tr>';
        }).join('') + '</tbody></table></div>' + (rows.length > GS.lim ? '<div class="gs-more"><button type="button" class="gs-btn" data-gs-more>عرض المزيد (' + n(rows.length - GS.lim) + ' متبقٍ)</button></div>' : '') +
        '<p class="gs-note">الأرقام: عدد الطلاب المرصودة درجاتهم من عدد طلاب الشعبة في كل اختبار.</p></section>' : gsNone();
    } else if (GS.view === 'teacher') {
      var q = F.norm(GS.q), gr = gsTeacherGroups(all).filter(function (g) {
        return (!GS.status || (GS.status === 'full' ? g.t.full : GS.status === 'part' ? g.t.part : g.t.none) > 0) && (!q || F.norm(g.name).indexOf(q) > -1);
      }).sort(function (a, b) { return a.pct - b.pct || a.name.localeCompare(b.name, 'ar'); });
      body = gr.length ? '<section><div class="gs-sh out"><div><p class="gs-eye">الأولوية للمتأخرين</p><h2>إنجاز المعلمين</h2><p>مرتّب من الأقل إنجازًا إلى الأعلى</p></div><span class="gs-count">' + n(gr.length) + ' معلمين</span></div><div class="gs-cards">' +
        gr.map(function (g) {
          var seg = function (k, c) { return c ? '<i class="' + k + '" style="flex:' + c + '"></i>' : ''; };
          return '<article class="gs-tc"><div class="gs-tt"><span class="gs-av">' + esc(g.initials) + '</span><div><h3>' + esc(g.name) + '</h3><p>' + (g.last ? 'آخر رصد: ' + gsAgo(g.last) : 'لم يرصد بعد') + '</p></div><strong class="gs-pn">' + n(g.pct) + '%</strong></div>' +
            '<div class="gs-sp" role="img" aria-label="نسبة إنجاز ' + g.pct + '%">' + seg('full', g.t.full) + seg('part', g.t.part) + seg('none', g.t.none) + '</div>' +
            '<div class="gs-ts"><span><b>' + n(Object.keys(g.cls).length) + '</b> شعب</span><span><b>' + n(Object.keys(g.subs).length) + '</b> مواد</span><span class="miss"><b>' + n(g.t.none) + '</b> غير مرصودة</span></div>' +
            '<button type="button" class="gs-exp" data-gs-teacher="' + esc(g.name) + '">عرض المواد والشعب ' + gsIcon('chevron', 16) + '</button></article>';
        }).join('') + '</div></section>' : gsNone();
    } else {
      var subs = [], clsList = [], secIds = [], byKey = {};
      all.forEach(function (r, i) { if (subs.indexOf(r.subject) < 0) subs.push(r.subject); if (secIds.indexOf(r.sec) < 0) { secIds.push(r.sec); clsList.push(r.cls); } byKey[r.sec + '\u0001' + r.subject] = i; });
      subs.sort(function (a, b) { return a.localeCompare(b, 'ar'); });
      body = !all.some(gsMatch) ? gsNone() : '<section class="gs-card"><div class="gs-sh"><div><p class="gs-eye">نظرة شاملة</p><h2>الرصد حسب الشعبة والمادة</h2></div><div class="gs-legend">' +
        ['full', 'part', 'none'].map(function (k) { return '<span><i class="' + k + '"></i>' + GS_LABEL[k] + '</span>'; }).join('') + '</div></div>' +
        '<div class="gs-scroll"><div class="gs-heat" style="grid-template-columns:minmax(150px,1.2fr) repeat(' + clsList.length + ',minmax(104px,1fr))"><div class="gs-hc">المادة \\ الشعبة</div>' +
        clsList.map(function (c) { return '<div class="gs-hh">' + esc(c) + '</div>'; }).join('') +
        subs.map(function (s) {
          return '<div class="gs-sub"><strong>' + esc(s) + '</strong></div>' + secIds.map(function (sec) {
            var i = byKey[sec + '\u0001' + s]; if (i == null) return '<div class="gs-cell off">—</div>';
            var r = all[i], dim = !gsMatch(r);
            return '<button type="button" class="gs-cell ' + r.status + (dim ? ' dim' : '') + '" data-gs-cell="' + i + '"><span class="gs-cs">' + GS_ICON[r.status] + '</span><strong>' + n(r.pct) + '%</strong>' +
              '<span class="gs-tip"><b>' + esc(s) + ' — ' + esc(r.cls) + '</b>' + d.items.map(function (it, k) { return '<span>' + esc(it.name) + ': ' + n(r.per[k]) + '/' + n(r.total) + '</span>'; }).join('') + '<span>المعلم: ' + (esc(r.teachers.join('، ')) || '—') + '</span><em>اضغط لعرض التفاصيل</em></span></button>';
          }).join('');
        }).join('') + '</div></div><p class="gs-note">' + gsIcon('alert', 16) + ' حرّك المؤشر فوق أي خلية للتفاصيل، أو اضغط لفتح سجل الاختبارات. النسبة: الدرجات المرصودة من المطلوبة في اختبارات الفصل.</p></section>';
    }
    box.innerHTML = '<div class="gs">' + top + '<div class="gs-area">' + body + '</div></div>' + gsDrawer(d);
    wireStatus(box);
  }
  function wireStatus(box) {
    function redraw() { renderStatus(box); }
    box.onclick = function (e) {
      var el, t = e.target;
      if ((el = t.closest('[data-gs-close]'))) { if (el.classList.contains('gs-layer') && t !== el) return; GS.dr = null; return redraw(); }
      if (t.closest('[data-gs-reload]')) { GS.loaded = false; GS.dr = null; itemsReady = null; return redraw(); }
      if ((el = t.closest('[data-gs-term]'))) { GS.term = el.getAttribute('data-gs-term'); return redraw(); }
      if ((el = t.closest('[data-gs-view]'))) { GS.view = el.getAttribute('data-gs-view'); GS.dr = null; GS.lim = 60; return redraw(); }
      if ((el = t.closest('[data-gs-status]'))) { var s = el.getAttribute('data-gs-status'); GS.status = GS.status === s ? '' : s; GS.lim = 60; return redraw(); }
      if (t.closest('[data-gs-mf]')) { GS.mf = !GS.mf; return redraw(); }
      if (t.closest('[data-gs-clearq]')) { GS.q = ''; return redraw(); }
      if (t.closest('[data-gs-more]')) { GS.lim += 60; return redraw(); }
      if (t.closest('[data-gs-xlsx]')) {
        var dd = gsCompute(GS.term), rs = dd.rows.filter(gsMatch);
        return F.exportXlsx('gradestatus', 'متابعة الرصد — ' + (GS.term === '*' ? 'الفصلان معًا' : GS.term), [['الشعبة', 'المادة', 'المعلم'].concat(dd.items.map(function (x) { return x.name; }), ['الحالة', 'نسبة الإنجاز %'])]
          .concat(rs.map(function (r) { return [r.cls, r.subject, r.teachers.join('، ')].concat(r.per.map(function (c) { return c + ' / ' + r.total; }), [GS_LABEL[r.status], r.pct]); })));
      }
      if ((el = t.closest('[data-gs-cell]'))) { GS.dr = { type: 'row', i: Number(el.getAttribute('data-gs-cell')) }; return redraw(); }
      if ((el = t.closest('[data-gs-teacher]'))) { GS.dr = { type: 'teacher', name: el.getAttribute('data-gs-teacher') }; return redraw(); }
    };
    box.oninput = function (e) {
      if (e.target.id !== 'gs-q') return;
      var pos = e.target.selectionStart; GS.q = e.target.value; GS.lim = 60; redraw();
      var q = F.el('gs-q'); if (q) { q.focus(); try { q.setSelectionRange(pos, pos); } catch (x) { /* لا يهم */ } }
    };
    box.onkeydown = function (e) { if (e.key === 'Escape' && GS.dr) { GS.dr = null; redraw(); } };
  }

  F.register('grades', function (app, q) {
    var d = F.S.data, teacher = !F.has('grades.view'), token = 0;
    // المعلم: شعبه ومواده المكلّف بها فقط؛ غيره: كل الشعب والمواد
    var sections = teacher ? d.sections.filter(function (x) { return F.S.assign.some(function (a) { return a.section_id === x.id; }); }) : d.sections;
    function subjectsOf(sec) { return teacher ? F.S.assign.filter(function (a) { return a.section_id === sec; }).map(function (a) { return a.subject; }) : F.CFG.SUBJECTS; }
    if (q && q.section) sel.section = q.section;
    if (q && q.tab) sel.tab = q.tab;
    if (q && q.subject) sel.subject = q.subject;
    if (teacher && sel.tab !== 'entry') sel.tab = 'entry';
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
      F.el('g-section-field').style.display = sel.tab === 'config' || sel.tab === 'status' || (sel.tab === 'top' && sel.topScope === 'all') ? 'none' : '';
      F.el('g-term-field').style.display = sel.tab === 'status' ? 'none' : '';
      F.el('g-subject-field').style.display = sel.tab === 'entry' ? '' : 'none';
      document.querySelectorAll('.tab').forEach(function (t) { t.setAttribute('aria-selected', String(t.dataset.tab === sel.tab)); });
      var box = F.el('g-box'); box.onclick = box.oninput = box.onchange = box.onkeydown = null;
      box.innerHTML = '<div class="loading">جارٍ التحميل…</div>';
      ensureItems().then(function () { return sel.tab === 'config' || sel.tab === 'status' || (sel.tab === 'card' && cloud()) ? null : sel.tab === 'top' ? Promise.all(topScopeSections(sections).map(function (x) { return ensureScores(x.id); })) : ensureScores(sel.section); }).then(function () { return sel.tab === 'card' && mine === token ? loadCard() : null; }).then(function (card) {
        if (mine !== token) return;   // اختار المستخدم شيئًا آخر أثناء التحميل
        if (sel.tab === 'entry') renderEntry(box); else if (sel.tab === 'summary') renderSummary(box); else if (sel.tab === 'card') renderCard(box, card, function () { return mine === token && box.isConnected; }); else if (sel.tab === 'top') renderTop(box, sections); else if (sel.tab === 'status') renderStatus(box); else { renderConfig(box); wireConfig(box); }
      }).catch(function (e) { if (mine === token) fail(e); });
    }
    app.innerHTML = '<div class="page-head"><div><h2>الدرجات</h2><p>' + (teacher ? 'رصد درجات شعبك ومواد تدريسك' : 'رصد درجات الطلاب وكشف الصف وإعداد البنود') + ' — العام الدراسي ' + esc(F.CFG.SCHOOL_YEAR) + '</p></div></div>' +
      '<div class="filters no-print">' +
        '<label class="field" id="g-term-field"><span>الفصل</span><select id="g-term">' + F.CFG.TERMS.map(function (t) { return opt(t, t, sel.term); }).join('') + '</select></label>' +
        '<label class="field" id="g-section-field"><span>الشعبة</span><select id="g-section">' + sections.map(function (s) { return opt(s.id, s.name, sel.section); }).join('') + '</select></label>' +
        '<label class="field" id="g-subject-field"><span>المادة</span><select id="g-subject"></select></label>' +
      '</div>' +
      '<div class="tabs no-print" role="tablist"><button class="tab" role="tab" data-tab="entry">رصد الدرجات</button>' + (teacher ? '' : '<button class="tab" role="tab" data-tab="summary">كشف الصف</button><button class="tab" role="tab" data-tab="card">كشف الطالب</button><button class="tab" role="tab" data-tab="top">الأوائل</button><button class="tab" role="tab" data-tab="config">إعداد الدرجات</button><button class="tab" role="tab" data-tab="status">متابعة الرصد</button>') + '</div>' +
      '<div id="g-box"></div>';
    F.el('g-section').onchange = function (e) { sel.section = e.target.value; draw(); };
    F.el('g-term').onchange = function (e) { sel.term = e.target.value; draw(); };
    F.el('g-subject').onchange = function (e) { sel.subject = e.target.value; draw(); };
    F.el('g-box').addEventListener('redraw', function () { draw(); });
    document.querySelector('.tabs').onclick = function (e) { var t = e.target.closest('.tab'); if (t) { sel.tab = t.dataset.tab; draw(); } };
    draw();
  });
})();
