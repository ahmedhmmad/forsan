// شاشة الإشراف: التبويبات والزيارات الإشرافية (قائمة وتقرير). منقولة من الركيزة.
// التقييم والنتائج في js/supervision-eval.js، والطباعة في js/supervision-print.js. الصلاحيات تفرضها supabase/15_supervision.sql.
(function () {
  var F = FG, esc = F.esc, U = F.SUP, sb = function () { return F.S.sb; };
  var TABS = [['visits', 'الزيارات الإشرافية'], ['evals', 'تقييم المعلمين'], ['results', 'النتائج المنشورة']];
  var ui = { stat: '', t: '', sup: '', m: '', st: '' };   // فلاتر القائمة تبقى عند الرجوع من التقرير

  // ---------- أدوات مشتركة ----------
  U.canWrite = function () { return F.S.role === 'supervisor' || F.S.role === 'superadmin'; };
  U.canApprove = function () { return F.S.role === 'manager' || F.S.role === 'superadmin'; };
  U.teachers = function () { return F.S.data.staff.filter(function (p) { return p.isTeacher && p.status === 'نشط'; }).sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); }); };
  U.teacherName = function (id) { var t = F.S.data.staffById[id]; return t ? t.name : '—'; };
  U.opt = function (v, l, cur) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(l) + '</option>'; };
  U.day = function (ts) { if (!ts) return ''; var d = new Date(ts), p = function (x) { return ('0' + x).slice(-2); }; return isNaN(d) ? '' : p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear(); };
  U.dayName = function (iso) { return iso ? new Date(iso + 'T00:00').toLocaleDateString('ar-u-nu-latn', { weekday: 'long' }) : ''; };
  U.principal = function () { var p = F.S.data.staff.filter(function (x) { return x.status === 'نشط' && /^مدير(ة)? المركز/.test(String(x.job).trim()); })[0]; return p ? p.name : ''; };
  U.message = function (e) {
    var m = String((e && e.message) || e || '');
    if (/schema cache|does not exist|PGRST20[25]|42P01/i.test(m + ' ' + ((e && e.code) || ''))) return 'نظام الإشراف لم يُجهَّز في قاعدة البيانات بعد: شغّل supabase/01_foundation.sql ثم supabase/15_supervision.sql.';
    if (/insufficient_privilege|permission denied|row-level security/i.test(m) || (e && e.code === '42501')) return 'لا تملك صلاحية لهذا الإجراء';
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'تعذّر الاتصال بالخادم';
    return m;
  };
  U.fail = function (e) { alert('تعذّر التنفيذ: ' + U.message(e)); };
  U.ok = function (r) { if (r.error) throw r.error; return r.data; };
  // كل السجلات على دفعات: الخادم يحدّ الاستعلام الواحد بألف سجل
  U.all = function (make) {
    var out = [];
    function next(from) { return make().range(from, from + 999).then(U.ok).then(function (d) { out = out.concat(d); return d.length === 1000 ? next(from + 1000) : out; }); }
    return next(0);
  };
  function todayISO() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function monthLabel(k) { return new Date(k + '-01T00:00').toLocaleDateString('ar-EG-u-nu-latn', { month: 'long', year: 'numeric' }); }
  function month(v) { return String(v.visit_date || '').slice(0, 7); }

  // الحفظ التلقائي: طلب واحد في كل مرة، وما يُكتب أثناءه يُحفظ بعده. run() ترجع Promise وتفشل برمي خطأ.
  var current = null;
  U.autosave = function (run, stateEl) {
    var timer = null, flying = null, dirty = false;
    function say(t, cls) { stateEl.textContent = t; stateEl.className = 'save-state sv-state ' + (cls || ''); }
    var me = {
      pending: function () { return dirty || !!flying; },
      queue: function () { dirty = true; say('جارٍ الحفظ…'); clearTimeout(timer); timer = setTimeout(me.flush, 600); },
      flush: function () {
        clearTimeout(timer);
        if (flying) return flying.then(function (ok) { return ok ? me.flush() : false; });
        if (!dirty) return Promise.resolve(true);
        dirty = false;
        flying = run().then(function () { flying = null; if (!dirty) say('تم الحفظ', 'ok'); return true; }, function (e) {
          flying = null; dirty = true; say('لم يُحفظ آخر تعديل: ' + U.message(e), 'bad');
          if (!document.contains(stateEl)) { dirty = false; alert('لم يُحفظ آخر تعديل: ' + U.message(e)); }
          return false;
        });
        return flying;
      },
      drop: function () { clearTimeout(timer); dirty = false; },
    };
    current = me; return me;
  };
  U.saved = function () { return current ? current.flush() : Promise.resolve(true); };
  window.addEventListener('hashchange', function () { U.saved(); });
  F.savers.push({ save: U.saved, drop: function () { if (current) current.drop(); } });
  window.addEventListener('beforeunload', function (e) { if (current && current.pending()) { current.flush(); e.preventDefault(); e.returnValue = ''; } });

  // ---------- الشاشة ----------
  F.register('supervision', function (app, q) {
    var tab = TABS.some(function (t) { return t[0] === q.tab; }) ? q.tab : 'visits';
    var head = '<div class="page-head no-print"><div><h2>الإشراف</h2><p>الزيارات الصفية وتقييم أداء المعلمين</p></div></div>';
    if (F.S.local) { app.innerHTML = head + '<div class="card empty">نظام الإشراف يحتاج الربط بـ Supabase (docs/SETUP.md).</div>'; return; }
    app.innerHTML = head + '<div class="tabs no-print" role="tablist">' + TABS.map(function (t) {
      return '<button type="button" class="tab" role="tab" data-svtab="' + t[0] + '" aria-selected="' + (t[0] === tab) + '">' + t[1] + '</button>';
    }).join('') + '</div><div id="sv-box" class="sv"><div class="loading">جارٍ التحميل…</div></div>';
    app.querySelector('.tabs').onclick = function (e) { var b = e.target.closest('[data-svtab]'); if (b) F.go('supervision', { tab: b.dataset.svtab }); };
    var box = app.querySelector('#sv-box');
    U.saved().then(function () { return tab === 'evals' ? U.evalsTab(box, q) : tab === 'results' ? U.resultsTab(box, q) : q.visit ? visitPage(box, q.visit) : visitsTab(box); })
      .catch(function (e) { box.innerHTML = '<div class="card empty">' + esc(U.message(e)) + '</div>'; });
  });

  // ملخص للرئيسية: زيارات هذا الشهر ومن لم يُزر بعد
  U.counts = function () {
    return U.all(function () { return sb().from('visits').select('staff_id,visit_date').order('id'); }).then(function (vs) {
      var m = todayISO().slice(0, 7), seen = {};
      vs.forEach(function (v) { seen[v.staff_id] = 1; });
      return { month: vs.filter(function (v) { return month(v) === m; }).length, never: U.teachers().filter(function (t) { return !seen[t.id]; }).length };
    });
  };

  // ---------- قائمة الزيارات ----------
  function visitsTab(box) {
    return U.all(function () {
      return sb().from('visits').select('id,staff_id,visit_date,subject,class_section,lesson_title,supervisor_name,approved_at,created_at').order('visit_date', { ascending: false }).order('id');
    }).then(function (visits) { drawVisits(box, visits); });
  }
  function drawVisits(box, visits) {
    var staff = U.teachers(), now = todayISO().slice(0, 7), byT = {}, sups = {}, months = {};
    visits.forEach(function (v) {
      (byT[v.staff_id] = byT[v.staff_id] || []).push(v);
      if (v.supervisor_name) sups[v.supervisor_name] = (sups[v.supervisor_name] || 0) + 1;
      if (v.visit_date) months[month(v)] = 1;
    });
    if (ui.m && !months[ui.m]) ui.m = '';
    if (ui.sup && !sups[ui.sup]) ui.sup = '';
    var visited = staff.filter(function (t) { return byT[t.id]; }), never = staff.filter(function (t) { return !byT[t.id]; });
    var notNow = staff.filter(function (t) { return !(byT[t.id] || []).some(function (v) { return month(v) === now; }); });
    var waiting = visits.filter(function (v) { return !v.approved_at; });
    var oldest = visited.map(function (t) { return { t: t, last: byT[t.id][0].visit_date }; }).sort(function (a, b) { return a.last < b.last ? -1 : 1; }).slice(0, 5);
    var supNames = Object.keys(sups).sort();
    function tn(t) { return esc(t.name) + (t.subject ? ' — <span class="save-state">' + esc(t.subject) + '</span>' : ''); }
    function ol(items) { return items.length ? '<ol>' + items.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ol>' : '<p class="save-state">لا أحد.</p>'; }
    // بطاقات مختصرة؛ الضغط على البطاقة يعرض تفاصيلها تحتها، والضغط ثانيةً يخفيها
    var STATS = [
      ['staff', 'الهيئة التدريسية', staff.length, '', 'المعلمون الذين زِيروا (' + visited.length + ' من ' + staff.length + ')', function () { return ol(visited.map(function (t) { return tn(t) + ' — ' + F.plural(byT[t.id].length, 'زيارة واحدة', 'زيارتان', 'زيارات', 'زيارة'); })); }],
      ['not', 'لم يُزاروا بعد', never.length, never.length ? 'red' : '', 'لم يُزاروا بعد (' + never.length + ')', function () { return ol(never.map(tn)); }],
      ['month', 'زيارات هذا الشهر', visits.filter(function (v) { return month(v) === now; }).length, '', 'لم يُزاروا هذا الشهر (' + notNow.length + ')', function () { return ol(notNow.map(tn)); }],
      ['pending', 'بانتظار الاعتماد', waiting.length, waiting.length ? 'amber' : '', 'بانتظار الاعتماد (' + waiting.length + ')', function () { return ol(waiting.map(function (v) { return '<a href="#/supervision?tab=visits&visit=' + v.id + '">' + esc(U.teacherName(v.staff_id)) + '</a> — ' + F.fmtDate(v.visit_date); })); }],
    ];
    if (oldest.length) STATS.push(['oldest', 'أقدم زيارة', oldest.length, '', 'أقدم آخر زيارة', function () { return ol(oldest.map(function (o) { return tn(o.t) + ' — ' + F.fmtDate(o.last); })); }]);
    if (supNames.length > 1) STATS.push(['sup', 'حسب المشرف', supNames.length, '', 'الزيارات حسب المشرف', function () { return ol(supNames.map(function (k) { return esc(k) + ': ' + sups[k]; })); }]);

    function draw() {
      var open = STATS.filter(function (s) { return s[0] === ui.stat; })[0];
      var list = visits.filter(function (v) {
        return (!ui.t || v.staff_id === ui.t) && (!ui.sup || v.supervisor_name === ui.sup) && (!ui.m || month(v) === ui.m) && (!ui.st || (ui.st === 'ok') === !!v.approved_at);
      });
      // رقم الزيارة في القائمة ضمن نطاق الشهر المختار، أو بين كل زيارات المعلم عند «كل الأشهر»
      var seq = {}, cnt = {}, per = {};
      visits.filter(function (v) { return !ui.m || month(v) === ui.m; }).sort(function (a, b) { return a.visit_date.localeCompare(b.visit_date) || a.created_at.localeCompare(b.created_at); })
        .forEach(function (v) { seq[v.id] = cnt[v.staff_id] = (cnt[v.staff_id] || 0) + 1; });
      list.forEach(function (v) { per[v.staff_id] = (per[v.staff_id] || 0) + 1; });
      var perRows = Object.keys(per).map(function (id) { return [U.teacherName(id), per[id]]; }).sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0], 'ar'); });
      var rows = ui.t === '-' ? '' : list.map(function (v) {
        return '<a class="card sv-row" href="#/supervision?tab=visits&visit=' + v.id + '"><span><b class="nm">' + esc(U.teacherName(v.staff_id)) + '</b><br><span class="save-state">' + esc([v.lesson_title || 'بدون عنوان درس', v.subject || '—', v.class_section].filter(Boolean).join(' · ')) + '</span></span>' +
          '<span class="save-state sv-end">' + F.fmtDate(v.visit_date) + '<br>الزيارة رقم ' + seq[v.id] + '<br>' + approvalTag(v) + '</span></a>';
      }).join('');
      box.innerHTML =
        '<div class="sv-stats">' + STATS.map(function (s) { return '<button type="button" class="card sv-stat" data-stat="' + s[0] + '" aria-pressed="' + (ui.stat === s[0]) + '"><span>' + s[1] + '</span><b class="num ' + s[3] + '">' + s[2] + '</b></button>'; }).join('') + '</div>' +
        (open ? '<div class="card sv-detail"><h3>' + open[4] + '</h3>' + open[5]() + '</div>' : '') +
        '<div class="filters">' +
          '<label class="field"><span>المعلم</span><select data-f="t">' + U.opt('', 'كل المعلمين', ui.t) + U.opt('-', 'لم يُزاروا بعد', ui.t) + staff.map(function (t) { return U.opt(t.id, t.name, ui.t); }).join('') + '</select></label>' +
          (supNames.length > 1 ? '<label class="field"><span>المشرف</span><select data-f="sup">' + U.opt('', 'كل المشرفين', ui.sup) + supNames.map(function (k) { return U.opt(k, k, ui.sup); }).join('') + '</select></label>' : '') +
          '<label class="field"><span>الشهر</span><select data-f="m">' + U.opt('', 'كل الأشهر', ui.m) + Object.keys(months).sort().reverse().map(function (k) { return U.opt(k, monthLabel(k), ui.m); }).join('') + '</select></label>' +
          '<label class="field"><span>الاعتماد</span><select data-f="st">' + U.opt('', 'كل الحالات', ui.st) + U.opt('ok', 'معتمد', ui.st) + U.opt('wait', 'بانتظار الاعتماد', ui.st) + '</select></label>' +
        '</div>' +
        (U.canWrite() && staff.length ? '<div class="filters sv-new"><label class="field grow"><span>تقرير زيارة جديد للمعلم</span><select id="sv-teacher">' + U.opt('', '— اختر المعلم —', '') + staff.map(function (t) { return U.opt(t.id, t.name + (t.subject ? ' — ' + t.subject : ''), ''); }).join('') + '</select></label><button type="button" class="btn primary" id="sv-add">+ تقرير زيارة جديد</button></div>' : '') +
        (perRows.length && ui.t !== '-' ? '<div class="card sv-per"><b>زيارات كل معلم' + (ui.m ? ' (' + esc(monthLabel(ui.m)) + ')' : '') + ':</b>' + perRows.map(function (r) { return '<span>' + esc(r[0]) + ' <b class="tag num">' + r[1] + '</b></span>'; }).join('') + '</div>' : '') +
        (ui.t === '-' ? '<div class="card sv-detail"><h3>' + STATS[1][4] + '</h3>' + (never.length ? STATS[1][5]() : '<p class="save-state">زِير كل المعلمين.</p>') + '</div>'
          : rows || '<div class="card empty">' + (visits.length ? 'لا زيارات تطابق الفلاتر.' : 'لا توجد تقارير زيارات بعد.') + '</div>');
    }
    box.onclick = function (e) {
      var s = e.target.closest('[data-stat]');
      if (s) { ui.stat = ui.stat === s.dataset.stat ? '' : s.dataset.stat; return draw(); }
      var add = e.target.closest('#sv-add');
      if (add) {
        var id = box.querySelector('#sv-teacher').value;
        if (!id) return box.querySelector('#sv-teacher').focus();
        add.disabled = true;
        createVisit(id, byT[id] || []).catch(function (x) { add.disabled = false; U.fail(x); });
      }
    };
    box.onchange = function (e) { var k = e.target.dataset.f; if (k) { ui[k] = e.target.value; draw(); } };
    draw();
  }
  function approvalTag(v) { return v.approved_at ? '<span class="tag green">معتمد</span>' : '<span class="tag amber">بانتظار الاعتماد</span>'; }

  // شعب المعلم ومواده من التكليفات، وإلا فالمادة المكتوبة في سجله
  function loads(id) {
    return sb().rpc('teacher_loads').then(U.ok).then(function (r) {
      var secs = [], subs = [], t = F.S.data.staffById[id];
      r.filter(function (x) { return x.staff_id === id; }).forEach(function (x) {
        var s = F.S.data.secById[x.section_id];
        if (s && secs.indexOf(s) < 0) secs.push(s);
        if (subs.indexOf(x.subject) < 0) subs.push(x.subject);
      });
      if (!subs.length && t) subs = String(t.subject || '').split(/[،,]/).map(function (x) { return x.trim(); }).filter(Boolean);
      return { sections: secs.sort(function (a, b) { return a.order - b.order; }).map(function (s) { return s.name; }), subjects: subs };
    });
  }
  function createVisit(id, mine) {
    return Promise.all([loads(id), sb().from('visits').select('visit_number').eq('staff_id', id).order('visit_number', { ascending: false }).limit(1).then(U.ok)]).then(function (r) {
      return sb().from('visits').insert({
        staff_id: id, visit_date: todayISO(),
        subject: r[0].subjects.length === 1 ? r[0].subjects[0] : '',   // أكثر من مادة: يختارها المشرف
        class_section: mine.length ? mine[0].class_section : '',
        visit_number: r[1].length ? r[1][0].visit_number + 1 : 1,
        supervisor_name: (F.S.profile && F.S.profile.full_name) || '', principal_name: U.principal(),
      }).select('id').single();
    }).then(U.ok).then(function (v) { F.go('supervision', { tab: 'visits', visit: v.id }); });
  }

  // ---------- تقرير الزيارة ----------
  // مفاتيح الحقول: d0..d6 لنقاط القوة في كل مجال، ثم development و recommendations
  function isDomain(key) { return /^d[0-6]$/.test(key); }
  U.getField = function (v, key) { return String((isDomain(key) ? (v.strengths || {})[key.slice(1)] : v[key]) || ''); };
  U.lines = function (text) { return text.split('\n').map(function (l) { return l.trim(); }).filter(Boolean); };

  function visitPage(box, id) {
    return sb().from('visits').select('*').eq('id', id).maybeSingle().then(U.ok).then(function (v) {
      if (!v) { box.innerHTML = '<div class="card empty">هذا التقرير غير موجود. <a href="#/supervision?tab=visits">العودة إلى الزيارات</a></div>'; return; }
      return Promise.all([loads(v.staff_id), U.all(function () { return sb().from('visit_statements').select('id,field,body').order('created_at').order('id'); })]).then(function (r) { drawVisit(box, v, r[0], r[1]); });
    });
  }
  function drawVisit(box, v, load, statements) {
    var name = U.teacherName(v.staff_id), ro = !U.canWrite(), changed = {};
    v.strengths = v.strengths || {};

    function chips(key) {
      var have = U.lines(U.getField(v, key)), bank = isDomain(key) ? U.DOMAINS[+key.slice(1)].bank : U.BANK[key];
      function chip(text) { return '<button type="button" class="chip" data-chip="' + key + '" data-text="' + esc(text) + '" aria-pressed="' + (have.indexOf(text) > -1) + '">' + esc(text) + '</button>'; }
      return '<div class="chips">' + bank.map(chip).join('') + statements.filter(function (s) { return s.field === key; }).map(function (s) {
        return '<span class="sv-chip">' + chip(s.body) + '<button type="button" class="sv-x" data-delstmt="' + s.id + '" title="حذف العبارة من القائمة" aria-label="حذف العبارة من القائمة">×</button></span>';
      }).join('') + '</div><div class="sv-add"><input type="text" maxlength="500" data-newstmt="' + key + '" placeholder="اكتب عبارة جديدة لإضافتها إلى القائمة" aria-label="عبارة جديدة"><button type="button" class="btn" data-addstmt="' + key + '">إضافة</button></div>';
    }
    function field(key, label) {
      if (ro) return '<div class="sv-read">' + (esc(U.getField(v, key)) || '<span class="save-state">—</span>') + '</div>';
      return '<label class="sv-lab" for="sv-' + key + '">' + label + '</label><textarea id="sv-' + key + '" data-field="' + key + '" placeholder="اختر من العبارات المقترحة أو اكتب مباشرة">' + esc(U.getField(v, key)) + '</textarea>' +
        '<details class="sv-bank no-print"><summary>عبارات مقترحة</summary><div data-chips="' + key + '">' + chips(key) + '</div></details>';
    }
    function basic(label, inner, full) { return '<label class="field' + (full ? ' full' : '') + '"><span>' + label + '</span>' + inner + '</label>'; }
    function input(col, type, extra) { return '<input type="' + type + '" data-col="' + col + '" value="' + esc(v[col]) + '"' + (ro ? ' disabled' : '') + (extra || '') + '>'; }
    // groups: [[عنوان, قائمة], ...]. القيمة المحفوظة خارج القوائم تبقى ظاهرة
    function select(col, groups) {
      var all = [].concat.apply([], groups.map(function (g) { return g[1]; })), cur = v[col];
      return '<select data-col="' + col + '"' + (ro ? ' disabled' : '') + '>' + U.opt('', '— اختر —', cur) + (cur && all.indexOf(cur) < 0 ? U.opt(cur, cur, cur) : '') + groups.filter(function (g) { return g[1].length; }).map(function (g) {
        var o = g[1].map(function (x) { return U.opt(x, x, cur); }).join('');
        return g[0] ? '<optgroup label="' + g[0] + '">' + o + '</optgroup>' : o;
      }).join('') + '</select>';
    }
    function rest(list, mine) { return list.filter(function (x) { return mine.indexOf(x) < 0; }); }
    var allSecs = F.S.data.sections.map(function (s) { return s.name; });
    function approval() {
      var ok = !!v.approved_at;
      return '<span class="tag ' + (ok ? 'green' : 'amber') + '">' + (ok ? 'معتمد' : 'بانتظار اعتماد المدير') + '</span> ' + (ok ? '<span class="save-state">' + esc(v.approved_by || 'المدير') + ' · ' + U.day(v.approved_at) + '</span> ' : '') +
        (U.canApprove() ? '<button type="button" class="btn sm' + (ok ? '' : ' primary') + '" data-approve="' + (ok ? '' : '1') + '">' + (ok ? 'إلغاء الاعتماد' : 'اعتماد التقرير') + '</button>' : '');
    }

    box.innerHTML = '<p class="no-print"><a href="#/supervision?tab=visits">→ العودة إلى الزيارات الإشرافية</a></p>' +
      '<div class="page-head"><div><h2>تقرير زيارة إشرافية صفية</h2><p>نموذج الإشراف الميداني المعتمد</p></div><div class="actions no-print"><span id="sv-approval">' + approval() + '</span>' +
        '<button type="button" class="btn" data-print>طباعة</button>' + (ro ? '' : '<button type="button" class="btn danger" data-del>حذف التقرير</button>') + '</div></div>' +
      '<p class="save-state sv-state" role="status"></p>' +
      '<div class="card"><h3>أولًا: البيانات الأساسية</h3><div class="sv-grid">' +
        basic('اليوم / التاريخ: <b class="sv-day">' + U.dayName(v.visit_date) + '</b>', input('visit_date', 'date', ' required')) +
        basic('اسم المعلم', '<input type="text" value="' + esc(name) + '" disabled>') +
        basic('المبحث / المادة', select('subject', load.subjects.length ? [['مواد المعلم', load.subjects], ['بقية المواد', rest(F.CFG.SUBJECTS, load.subjects)]] : [['', F.CFG.SUBJECTS]])) +
        basic('الصف والشعبة', select('class_section', load.sections.length ? [['شعب المعلم', load.sections], ['بقية الشعب', rest(allSecs, load.sections)]] : [['', allSecs]])) +
        basic('الحصة', select('period', [['', U.PERIODS]])) +
        basic('رقم الزيارة', input('visit_number', 'number', ' min="1"')) +
        basic('عنوان الدرس', input('lesson_title', 'text'), true) +
      '</div></div>' +
      '<div class="card"><h3>ثانيًا: مجالات التقييم والملاحظات الصفية</h3>' + (ro ? '' : '<p class="save-state">لكل مجال: اختر من العبارات المقترحة أو اكتب أبرز نقاط القوة والتميز.</p>') +
        U.DOMAINS.map(function (d, i) { return '<section class="sv-domain"><h4><span>' + (i + 1) + '</span>' + d.title + '</h4><div>' + field('d' + i, 'أبرز نقاط القوة والتميز') + '</div></section>'; }).join('') + '</div>' +
      '<div class="card"><h3>الملاحظات ومجالات التطوير والتنمية المهنية المطلوبة</h3>' + field('development', 'الملاحظات ومجالات التطوير') + '</div>' +
      '<div class="card"><h3>التوصيات / الإجراء التطويري</h3>' + field('recommendations', 'التوصيات') + '</div>' +
      '<div class="card"><h3>التوقيعات</h3><div class="sv-grid">' + basic('اسم المشرف التربوي', input('supervisor_name', 'text')) + basic('اسم مدير/ة المركز', input('principal_name', 'text')) + '</div></div>';

    var saver = U.autosave(function () {
      var cols = Object.keys(changed), patch = {};
      cols.forEach(function (c) { patch[c] = v[c]; }); changed = {};
      return sb().from('visits').update(patch).eq('id', v.id).select('updated_at,approved_at,approved_by').then(function (r) {
        if (!r.error && !r.data.length) r.error = { message: 'التقرير لم يعد موجودًا' };
        if (r.error) { cols.forEach(function (c) { changed[c] = 1; }); throw r.error; }
        Object.assign(v, r.data[0]); showApproval();   // تعديل المعتمد يلغي اعتماده في القاعدة
      });
    }, box.querySelector('.sv-state'));
    function showApproval() { box.querySelector('#sv-approval').innerHTML = approval(); }
    function touch(col) { changed[col] = 1; saver.queue(); }
    function setField(key, text) {
      if (isDomain(key)) { v.strengths[key.slice(1)] = text; touch('strengths'); } else { v[key] = text; touch(key); }
      box.querySelector('[data-chips="' + key + '"] .chips').querySelectorAll('.chip').forEach(function (c) { c.setAttribute('aria-pressed', String(U.lines(text).indexOf(c.dataset.text) > -1)); });
    }
    function setLines(key, list) { var t = list.join('\n'); box.querySelector('#sv-' + key).value = t; setField(key, t); }
    function redrawChips(key) { box.querySelector('[data-chips="' + key + '"]').innerHTML = chips(key); }

    function addStatement(key) {
      var inp = box.querySelector('[data-newstmt="' + key + '"]'), text = inp.value.trim().replace(/\s+/g, ' ');
      if (!text) return inp.focus();
      var bank = isDomain(key) ? U.DOMAINS[+key.slice(1)].bank : U.BANK[key];
      var known = bank.indexOf(text) > -1 || statements.some(function (s) { return s.field === key && s.body === text; });
      (known ? Promise.resolve() : sb().from('visit_statements').insert({ field: key, body: text }).select('id,field,body').single().then(U.ok).then(function (s) { statements.push(s); })).then(function () {
        redrawChips(key);
        var cur = U.lines(U.getField(v, key)); if (cur.indexOf(text) < 0) cur.push(text);
        setLines(key, cur);
      }).catch(function (e) { U.fail(e && e.code === '23505' ? 'العبارة موجودة في القائمة: حدّث الصفحة لتظهر' : e); });
    }

    box.oninput = function (e) {
      var d = e.target.dataset;
      if (d.field) return setField(d.field, e.target.value);
      if (!d.col || (d.col === 'visit_date' && !e.target.value)) return;
      v[d.col] = d.col === 'visit_number' ? Math.max(1, parseInt(e.target.value, 10) || 1) : e.target.value;
      if (d.col === 'visit_date') box.querySelector('.sv-day').textContent = U.dayName(v.visit_date);
      touch(d.col);
    };
    box.onchange = function (e) { if (e.target.dataset.col || e.target.dataset.field) saver.flush(); };
    box.onkeydown = function (e) { if (e.key === 'Enter' && e.target.dataset.newstmt) { e.preventDefault(); addStatement(e.target.dataset.newstmt); } };
    box.onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var d = b.dataset;
      if ('print' in d) return saver.flush().then(function () { U.printVisit(v, name); });
      if ('approve' in d) {
        if (!d.approve && !confirm('إلغاء اعتماد هذا التقرير؟')) return;
        b.disabled = true;
        return saver.flush().then(function (ok) {
          if (!ok) { b.disabled = false; return; }
          return sb().rpc('set_visit_approval', { p_id: v.id, p_approve: !!d.approve, p_seen: v.updated_at }).then(U.ok)
            .then(function () { return sb().from('visits').select('updated_at,approved_at,approved_by').eq('id', v.id).single(); }).then(U.ok).then(function (x) { Object.assign(v, x); showApproval(); });
        }).catch(function (x) { b.disabled = false; U.fail(x); });
      }
      if ('del' in d) {
        if (!confirm('هل تريد حذف هذا التقرير نهائيًا؟')) return;
        saver.drop();
        return sb().from('visits').delete().eq('id', v.id).then(U.ok).then(function () { F.go('supervision', { tab: 'visits' }); }).catch(U.fail);
      }
      if (d.chip) {
        var cur = U.lines(U.getField(v, d.chip)), at = cur.indexOf(d.text);
        if (at > -1) cur.splice(at, 1); else cur.push(d.text);
        return setLines(d.chip, cur);
      }
      if (d.addstmt) return addStatement(d.addstmt);
      if (d.delstmt) {
        if (!confirm('هل تريد حذف هذه العبارة من القائمة المقترحة؟ (لن تُحذف من التقارير المحفوظة)')) return;
        var s = statements.filter(function (x) { return x.id === d.delstmt; })[0];
        return sb().from('visit_statements').delete().eq('id', s.id).then(U.ok).then(function () { statements.splice(statements.indexOf(s), 1); redrawChips(s.field); }).catch(U.fail);
      }
    };
  }
})();
