// الشاشة الرئيسية: إحصاءات المركز وتنبيهات جودة البيانات.
(function () {
  var F = FG, esc = F.esc, n = F.n;

  function kpi(cls, icon, val, lbl, sub, id) {
    return '<div class="card kpi ' + cls + '"><div class="ic">' + F.svg(icon, 26) + '</div><div><div class="val"' + (id ? ' id="' + id + '-v"' : '') + '>' + n(val) + '</div><div class="lbl">' + lbl + '</div>' + (sub ? '<div class="sub"' + (id ? ' id="' + id + '-s"' : '') + '>' + sub + '</div>' : '') + '</div></div>';
  }
  // الصفحة الرئيسية للمعلم: شعبه ومواده المكلّف بها فقط
  function teacherHome(app) {
    var d = F.S.data, mine = F.S.assign.slice().sort(function (a, b) { return (d.secById[a.section_id] || { order: 0 }).order - (d.secById[b.section_id] || { order: 0 }).order; });
    var name = (F.S.profile && F.S.profile.full_name) || '';
    app.innerHTML = '<div class="page-head"><div><h2>مرحبًا ' + esc(name) + '</h2><p>الشعب والمواد المكلّف بها للعام الدراسي ' + esc(F.CFG.SCHOOL_YEAR) + '</p></div></div>' +
      (F.shown('homeroom') ? '<p><a class="btn primary" href="#/homeroom">تسجيل حضور شعبتي</a></p>' : '') +
      (F.can('myleave') && F.shown('myleave') ? '<p><a class="btn" href="#/myleave">طلب إجازة</a></p>' : '') +
      (mine.length ? '<div class="grid kpis">' + mine.map(function (m) {
        var sec = d.secById[m.section_id], cnt = d.students.filter(function (s) { return s.sectionId === m.section_id && s.status === 'نشط'; }).length;
        return '<a class="card kpi" style="text-decoration:none" href="#/grades?section=' + esc(m.section_id) + '&subject=' + encodeURIComponent(m.subject) + '"><div class="ic">' + F.svg(F.ICONS.grades, 26) + '</div><div><div class="lbl" style="font-size:17px;color:var(--head);font-weight:700">' + esc(sec ? sec.name : m.section_id) + '</div><div class="lbl">' + esc(m.subject) + '</div><div class="sub">' + n(cnt) + ' طالبًا — رصد الدرجات</div></div></a>';
      }).join('') + '</div>' : '<div class="card empty">لم تُكلَّف بأي شعبة أو مادة بعد. تواصل مع الإدارة.</div>');
  }
  // من لا يطّلع على الطلاب ولا يرصد: روابط الشاشات المتاحة له
  function welcome(app) {
    var pages = F.NAV.filter(function (x) { return x[0] !== 'home' && F.can(x[0]) && F.shown(x[0]); });
    app.innerHTML = '<div class="page-head"><div><h2>مرحبًا ' + esc((F.S.profile && F.S.profile.full_name) || '') + '</h2><p>العام الدراسي ' + esc(F.CFG.SCHOOL_YEAR) + '</p></div></div>' +
      (pages.length ? '<div class="grid kpis">' + pages.map(function (x) { return '<a class="card kpi" style="text-decoration:none" href="#/' + x[0] + '"><div class="ic">' + F.svg(x[2], 26) + '</div><div><div class="lbl" style="font-size:17px;color:var(--head);font-weight:700">' + esc(x[1]) + '</div></div></a>'; }).join('') + '</div>' :
        '<div class="card empty">لا شاشات متاحة لحسابك بعد. تواصل مع الإدارة.</div>');
  }
  function bars(rows) {
    var max = Math.max.apply(null, rows.map(function (r) { return r[1]; }).concat([1]));
    return '<div class="bars">' + rows.map(function (r) {
      return '<div class="bar-row"><span class="lab" title="' + esc(r[0]) + '">' + esc(r[0]) + '</span><div class="bar-track"><div class="bar-fill" style="width:' + (r[1] / max * 100) + '%"></div></div><span class="v">' + n(r[1]) + '</span></div>';
    }).join('') + '</div>';
  }
  function donut(parts) {
    var total = parts.reduce(function (a, p) { return a + p.v; }, 0) || 1, R = 52, C = 2 * Math.PI * R, off = 0;
    var arcs = parts.map(function (p) {
      var len = p.v / total * C, s = '<circle cx="70" cy="70" r="' + R + '" fill="none" stroke="' + p.c + '" stroke-width="22" stroke-dasharray="' + len + ' ' + (C - len) + '" stroke-dashoffset="' + (-off) + '" transform="rotate(-90 70 70)"/>';
      off += len; return s;
    }).join('');
    return '<div class="donut-wrap"><svg viewBox="0 0 140 140" width="170" height="170" role="img" aria-label="توزيع الطلاب حسب الجنس"><circle cx="70" cy="70" r="' + R + '" fill="none" stroke="#EAF2F8" stroke-width="22"/>' + arcs +
      '<text x="70" y="68" text-anchor="middle" font-size="26" font-weight="700" fill="#0A2E4D">' + total + '</text><text x="70" y="88" text-anchor="middle" font-size="11" fill="#7088A0">طالب</text></svg>' +
      '<div class="legend">' + parts.map(function (p) { return '<div><i style="background:' + p.c + '"></i><span>' + p.l + '</span><b>' + n(p.v) + '</b><small class="num">(' + Math.round(p.v / total * 100) + '%)</small></div>'; }).join('') + '</div></div>';
  }

  // طلبات الإجازة المنتظرة لمن يبتّ فيها؛ تظهر أعلى الرئيسية، وتختفي عند الصفر أو الخطأ
  function leaveAlert(app) {
    if (F.S.local || !F.has('leave.approve')) return;
    var head = app.firstElementChild;
    F.LEAVE.pending().then(function (k) {
      if (!k || !head.isConnected) return;
      head.insertAdjacentHTML('afterend', '<div class="alerts lv-home"><a class="alert" href="#/staff?tab=leave"><b class="num">' + k + '</b><span>طلب إجازة بانتظارك</span></a></div>');
    }).catch(function () {});
  }
  F.register('home', function (app) {
    if (!F.has('students.view')) { if (F.has('grades.own')) teacherHome(app); else welcome(app); return leaveAlert(app); }
    var d = F.S.data, st = d.students.filter(function (s) { return s.status === 'نشط'; });
    var staffActive = d.staff.filter(function (p) { return p.status === 'نشط'; });
    var teachers = staffActive.filter(function (p) { return p.isTeacher; });
    // الأعداد المعروضة فعلية من سجل الطلاب (st)؛ العدد المعتمد من ملف «بيانات الصفوف» يظهر للمقارنة فقط.
    var sum = function (arr, f) { return arr.reduce(function (a, x) { return a + f(x); }, 0); };
    var official = sum(d.sections, function (s) { return s.planned.total; });
    var total = st.length;
    var male = st.filter(function (s) { return s.gender === 'ذكر'; }).length;
    var female = st.filter(function (s) { return s.gender === 'أنثى'; }).length;
    var unknownG = st.filter(function (s) { return !s.gender; }).length;
    var stages = F.CFG.STAGES;
    var byStage = stages.map(function (g) { return [g, st.filter(function (s) { return s.stage === g; }).length]; });
    var cats = ['الإدارة', 'معلمون'].map(function (c) { return [c, staffActive.filter(function (p) { return p.category === c; }).length]; });

    var perSec = d.sections.map(function (s) {
      var a = st.filter(function (x) { return x.sectionId === s.id; }).length;
      return { s: s, actual: a, planned: s.planned.total };
    });
    var plannedTotal = perSec.reduce(function (a, r) { return a + r.planned; }, 0);

    var noPhone = st.filter(function (s) { return !s.phone; }).length;
    var inferred = st.filter(function (s) { return s.sectionInferred; }).length;
    var noHome = d.sections.filter(function (s) { return !s.homeroomStaffId; }).length;
    var inactive = d.staff.filter(function (p) { return p.status !== 'نشط'; }).length;
    var noStaffPhone = staffActive.filter(function (p) { return !p.phone; }).length;
    var alerts = [
      [inferred, 'طالبًا شعبتهم مستنتجة من الصف والجنس (تحتاج تأكيدًا)', 'students', { flag: 'inferred' }],
      [noPhone, 'طالبًا بلا رقم هاتف صالح لولي الأمر', 'students', { flag: 'nophone' }],
      [unknownG, 'طالبًا بلا جنس مسجّل', 'students', { flag: 'nogender' }],
      [noHome, 'شعب لم تُربط مربّيتها بسجل عامل', 'staff', F.S.role === 'superadmin' && !F.S.local ? { tab: 'homeroom' } : {}],
    ].filter(function (a) { return a[0] > 0 && F.can(a[2]); });

    var diffTotal = st.length - plannedTotal;
    var showStaff = F.can('staff'), showGrades = F.has('grades.view'), showVisits = F.can('supervision') && !!F.SUP && !F.S.local, showAffairs = F.can('affairs') && !F.S.local;

    app.innerHTML =
      '<div class="page-head"><div><h2>نظرة عامة</h2><p>إحصاءات المركز للعام الدراسي ' + esc(F.CFG.SCHOOL_YEAR) + '</p></div></div>' +
      '<div class="grid kpis">' +
        kpi('', F.ICONS.students, total, 'طالب وطالبة', n(male) + ' ذكور · ' + n(female) + ' إناث' + (official !== total ? ' · المعتمد ' + n(official) : '')) +
        kpi('navy', F.ICONS.sections, d.sections.length, 'شعبة دراسية', 'من KG حتى التوجيهي') +
        (showStaff ? kpi('green', F.ICONS.teacher, staffActive.length, 'عاملًا في المركز', 'منهم ' + n(teachers.length) + ' معلمًا ومعلمة') : '') +
        (showAffairs ? '<a href="#/students?tab=today" style="text-decoration:none;color:inherit">' + kpi('', F.ICONS.affairs, 0, 'غائب اليوم', '…', 'ka') + '</a>' : '') +
        (showGrades ? kpi('amber', F.ICONS.grades, 0, 'بند في إعداد الدرجات', '…', 'kg') : '') +
        (showVisits ? '<a href="#/supervision" style="text-decoration:none;color:inherit">' + kpi('navy', F.ICONS.visits, 0, 'زيارة إشرافية هذا الشهر', '…', 'kv') + '</a>' : '') +
      '</div>' +
      '<div class="grid cols-2">' +
        '<div class="card"><h3>الطلاب حسب الجنس</h3>' + donut([{ l: 'ذكور', v: male, c: '#0B5F9B' }, { l: 'إناث', v: female, c: '#F0A04B' }].concat(unknownG ? [{ l: 'غير محدد', v: unknownG, c: '#A9B8C6' }] : [])) + '</div>' +
        '<div class="card"><h3>الطلاب حسب المرحلة</h3>' + bars(byStage) + '</div>' +
      '</div>' +
      '<div class="grid' + (showStaff ? ' cols-2' : '') + '">' +
        (showStaff ? '<div class="card"><h3>العاملون حسب الفئة</h3>' + bars(cats) + '</div>' : '') +
        '<div class="card"><h3>تنبيهات جودة البيانات</h3><div class="alerts">' +
          (alerts.length ? alerts.map(function (a) {
            return '<a class="alert" href="#/' + a[2] + (Object.keys(a[3]).length ? '?' + Object.keys(a[3]).map(function (k) { return k + '=' + encodeURIComponent(a[3][k]); }).join('&') : '') + '"><b class="num">' + a[0] + '</b><span>' + a[1] + '</span></a>';
          }).join('') : '<div class="alert ok"><span>لا توجد تنبيهات</span></div>') +
        '</div></div>' +
      '</div>' +
      '<div class="card"><h3>الشعب ومربّياتها <small>المعتمد: ملف «بيانات الصفوف» — «في السجل»: عدد الطلاب المسجّلين فعليًا (للمراجعة لاحقًا)</small></h3>' +
        '<div class="table-wrap" style="box-shadow:none"><table class="t"><thead><tr><th>الشعبة</th><th>المرحلة</th><th>مربية الصف</th><th>المعتمد</th><th>في السجل</th><th>الفرق</th></tr></thead><tbody>' +
        perSec.map(function (r) {
          var df = r.actual - r.planned;
          return '<tr class="click" data-sec="' + r.s.id + '"><td class="nm">' + esc(r.s.name) + '</td><td>' + esc(r.s.stage) + '</td><td>' + esc(r.s.homeroom) + '</td><td>' + n(r.planned) + '</td><td>' + n(r.actual) + '</td>' +
            '<td>' + (df === 0 ? '<span class="tag green">مطابق</span>' : '<span class="' + (df > 0 ? 'diff-up' : 'diff-dn') + ' num">' + (df > 0 ? '+' : '−') + Math.abs(df) + '</span>') + '</td></tr>';
        }).join('') +
        '</tbody><tfoot><tr><td colspan="3" class="nm">الإجمالي</td><td>' + n(plannedTotal) + '</td><td>' + n(st.length) + '</td><td><span class="' + (diffTotal >= 0 ? 'diff-up' : 'diff-dn') + ' num">' + (diffTotal >= 0 ? '+' : '−') + Math.abs(diffTotal) + '</span></td></tr></tfoot></table></div></div>';
    if (showGrades && F.gradesCounts) F.gradesCounts().then(function (c) { F.el('kg-v').innerHTML = n(c.items); F.el('kg-s').innerHTML = n(c.scores) + ' درجة مرصودة'; }).catch(function () { var s = F.el('kg-s'); if (s) s.textContent = ''; });
    if (showVisits) F.SUP.counts().then(function (c) { F.el('kv-v').innerHTML = n(c.month); F.el('kv-s').innerHTML = 'لم يُزاروا بعد: ' + n(c.never); }).catch(function () { var s = F.el('kv-s'); if (s) s.textContent = ''; });
    if (showAffairs) F.AFF.todayCounts().then(function (c) { F.el('ka-v').innerHTML = c.any ? n(c.absent) : '—'; F.el('ka-s').innerHTML = !c.any ? (c.off ? 'اليوم عطلة أسبوعية' : 'لم يُسجَّل حضور اليوم بعد') : c.missing ? 'شعب لم تُسجَّل: ' + n(c.missing) : 'كل الشعب مسجَّلة'; }).catch(function () { var s = F.el('ka-s'); if (s) { F.el('ka-v').textContent = '—'; s.textContent = ''; } });
    leaveAlert(app);
    app.querySelectorAll('tr[data-sec]').forEach(function (tr) { tr.onclick = function () { F.go('students', { section: tr.dataset.sec }); }; });
  });
})();
