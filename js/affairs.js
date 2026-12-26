// شاشة «الطلاب»: التبويبات (القائمة والحضور وما يتصل بهما) وملف الطالب الموحّد. مسارها #/students?tab=…
(function () {
  var F = FG, esc = F.esc, n = F.n, U = F.AFF, sb = function () { return F.S.sb; };
  // [المفتاح، العنوان، الصلاحية إن لزمت غير الاطلاع]
  var TABS = [['list', 'قائمة الطلاب'], ['today', 'الحضور اليومي'], ['month', 'كشف الشهر'], ['leaves', 'الإجازات'], ['permits', 'الأذونات'], ['discipline', 'المخالفات'], ['messages', 'الرسائل', 'messages'], ['absence', 'تقرير الغياب'], ['summary', 'تقارير الحضور']];
  var draw = 0;   // رقم آخر رسم: نتيجة تبويب تركه المستخدم لا تُعرض فوق ما بعده

  // القائمة لكل من يفتح الشاشة، وبقية التبويبات لمن يطّلع على الحضور (وتحتاج Supabase)
  function hasRecords() { return !F.S.local && F.can('affairs'); }

  F.register('students', function (app, q) {
    if (q.tab === 'homeroom' && F.S.role === 'superadmin') { location.replace('#/staff?tab=homeroom'); return; }   // مكان التبويب السابق
    var tabs = TABS.filter(function (t) { return t[0] === 'list' || (hasRecords() && (!t[2] || U.can(t[2]))); }), me = ++draw;
    var known = q.tab === 'student' || tabs.some(function (t) { return t[0] === q.tab; }), tab = known ? q.tab : 'list';
    app.innerHTML = '<div class="page-head' + (tab === 'list' ? '' : ' no-print') + '"><div><h2>الطلاب</h2><p>' + (tabs.length > 1 ? 'بيانات الطلاب وحضورهم وإجازاتهم وأذوناتهم ومخالفاتهم، ورسائل أولياء الأمور' : 'سجل طلاب المركز وبيانات التواصل مع أولياء الأمور') + '</p></div><div class="actions" id="stu-actions"></div></div>' +
      (tabs.length > 1 ? '<div class="tabs af-tabs no-print" role="tablist">' + tabs.map(function (t) {
        return '<a class="tab" role="tab" href="#/students' + (t[0] === 'list' ? '' : '?tab=' + t[0]) + '" aria-selected="' + (t[0] === (tab === 'student' ? 'list' : tab)) + '">' + t[1] + '</a>';
      }).join('') + '</div>' : '') + '<div class="af-say" id="af-say" role="status" hidden></div><div id="af-box" class="af"><div class="loading">جارٍ التحميل…</div></div>';
    var box = app.querySelector('#af-box'), stage = document.createElement('div'), on = app.querySelector('.af-tabs [aria-selected=true]');
    if (on) on.parentNode.scrollLeft += on.getBoundingClientRect().left - on.parentNode.getBoundingClientRect().left - 40;   // على الجوال: التبويب المفتوح ظاهر
    if (tab === 'list') { F.STU.list(box, app.querySelector('#stu-actions'), !q.tab || known ? q : {}); return; }
    var fn = { today: U.todayTab, month: U.monthTab, absence: U.absenceTab, summary: U.summaryTab, leaves: U.leavesTab, permits: U.permitsTab, discipline: U.disciplineTab, messages: F.MSG.tab, student: studentPage }[tab];
    Promise.resolve().then(function () { return fn(stage, q); }).then(function () {
      if (me !== draw || !document.contains(box)) return;
      box.textContent = ''; box.appendChild(stage); U.dirty = stage.dirty || null;
      if (U.next) { U.say.apply(null, U.next); U.next = null; }
      if (stage.ready) stage.ready();
    })
      .catch(function (e) { if (me === draw) box.innerHTML = '<div class="card empty">' + esc(U.message(e)) + '</div>'; });
  });

  // ---------- ملف الطالب: بياناته، ثم كل ما سُجّل عنه في العام، في صفحة واحدة ----------
  // البيانات تظهر فورًا ولا تنتظر السجل، فتبقى متاحة إن تعذّر تحميله
  function studentPage(box, q) {
    var s = F.S.data.students.find(function (x) { return x.id === q.id; });
    box.innerHTML = '<p class="no-print"><a href="#/students">→ العودة إلى قائمة الطلاب</a></p>' + (s ? '<div class="card" data-card></div><div data-forms></div><div data-rec></div>' : '<div class="card empty">الطالب غير موجود.</div>');
    if (!s) return;
    F.STU.card(box.querySelector('[data-card]'), s);
    if (!F.S.local && F.can('forms') && F.FORMS) F.FORMS.studentCard(box.querySelector('[data-forms]'), s);
    var rec = box.querySelector('[data-rec]'); if (!hasRecords()) return;
    rec.innerHTML = '<div class="loading">جارٍ تحميل سجل الحضور…</div>';
    records(rec, s).catch(function (e) { rec.innerHTML = '<div class="card empty">' + esc(U.message(e)) + '</div>'; });
  }
  function records(box, s) {
    var from = U.yearStart(), to = U.addDays(from, 365);
    function mine(t, col) { return U.all(function () { return sb().from(t).select('*').eq('student_id', s.id).gte(col, from).order(col, { ascending: false }).order('id'); }); }
    return Promise.all([
      U.all(function () { return sb().from('attendance_view').select('day,status,note,leave_reason').eq('student_id', s.id).gte('day', from).lte('day', to).order('day', { ascending: false }); }),
      mine('student_leaves', 'to_day'), mine('student_permits', 'day'), mine('discipline_records', 'day'),
      U.can('messages') ? U.all(function () { return sb().from('wa_messages').select('id,created_at,title,body,status').contains('student_ids', [s.id]).order('created_at', { ascending: false }).order('id'); }) : [],
    ]).then(function (r) {
      var att = r[0], cnt = {}, gone = att.filter(function (a) { return a.status !== 'present'; });
      att.forEach(function (a) { cnt[a.status] = (cnt[a.status] || 0) + 1; });
      var present = cnt.present || 0, absent = cnt.absent || 0;
      var lists = [
        ['الغياب', 'month', ['اليوم', 'الحالة', 'ملاحظة'], gone.map(function (a) { return [U.fullDay(a.day), U.ST[a.status].t, a.note || a.leave_reason]; }), 'لا غياب مسجَّل.'],
        ['الإجازات والفصل المؤقت', 'leaves', ['النوع', 'من', 'إلى', 'السبب'], r[1].map(function (l) { return [U.LEAVES[l.kind], F.fmtDate(l.from_day), F.fmtDate(l.to_day), l.reason]; }), 'لا إجازات.'],
        ['الأذونات', 'permits', ['اليوم', 'النوع', 'الوصول', 'المغادرة', 'السبب'], r[2].map(function (p) { return [U.fullDay(p.day), U.PERMITS[p.kind], U.time(p.arrive_time), U.time(p.leave_time), p.reason]; }), 'لا أذونات.'],
        ['المخالفات والإنذارات', 'discipline', ['التاريخ', 'النوع', 'المخالفة', 'الإجراء'], r[3].map(function (d) { return [F.fmtDate(d.day), U.DISC[d.kind], d.violation, d.action]; }), 'لا مخالفات.'],
      ];
      if (U.can('messages')) lists.push(['الرسائل إلى ولي الأمر', 'messages', ['الوقت', 'الرسالة', 'الحالة'], r[4].map(function (m) { return [F.MSG.when(m.created_at), m.title || m.body.slice(0, 60), F.MSG.status(m.status)]; }), 'لا رسائل.']);
      function href(tab) { return '#/students?tab=' + tab + (tab === 'month' ? '&section=' + encodeURIComponent(s.sectionId) : '&student=' + encodeURIComponent(s.id)); }
      box.innerHTML = '<div class="af-tools af-h"><h3>الحضور والمتابعة في العام ' + esc(F.CFG.SCHOOL_YEAR) + '</h3><button type="button" class="btn" data-print>طباعة السجل</button></div>' +
        U.stats([['أيام الغياب', absent, absent ? 'red' : ''], ['مأذون أو مجاز', (cnt.excused || 0) + (cnt.leave || 0) + (cnt.suspension || 0)], ['نسبة الحضور', U.pct(present, absent)], ['الأذونات', r[2].length], ['المخالفات', r[3].length, r[3].length ? 'amber' : '']]) +
        lists.map(function (l) {
          return '<div class="card"><h3>' + l[0] + ' (' + l[3].length + ')' + (l[1] !== 'month' && l[1] !== 'messages' && U.can(l[1]) && s.status === 'نشط' ? '<a class="btn sm" href="' + href(l[1]) + '">+ إضافة</a>' : l[1] === 'month' && s.sectionId ? '<a class="btn sm" href="' + href('month') + '">كشف الشعبة</a>' : '') + '</h3>' +
            (l[3].length ? U.table(l[2], l[3].map(function (x) { return x.map(esc); })) : '<p class="save-state">' + l[4] + '</p>') + '</div>';
        }).join('');
      box.querySelector('[data-print]').onclick = function () {
        F.printReport('سجل الطالب', '<p class="pr-meta">' + esc(s.name + ' · ' + (s.section || 'بلا شعبة') + ' · العام الدراسي ' + F.CFG.SCHOOL_YEAR + ' · أيام الغياب: ' + absent + ' · نسبة الحضور: ' + U.pct(present, absent)) + '</p>' +
          lists.slice(0, 4).map(function (l) { return '<h3>' + l[0] + ' (' + l[3].length + ')</h3>' + (l[3].length ? '<table class="pr-t"><thead><tr>' + l[2].map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' + l[3].map(function (x) { return '<tr>' + x.map(function (c) { return '<td>' + esc(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>' : '<p>' + l[4] + '</p>'); }).join(''),
          { cls: 'af-sheet', file: 'سجل ' + s.name });
      };
    });
  }

  // ---------- أجزاء مشتركة ----------
  U.pct = function (present, absent) { return present + absent ? Math.round(present / (present + absent) * 100) + '%' : '—'; };   // المأذون والمجاز خارج النسبة
  U.stats = function (list) { return '<div class="af-stats">' + list.map(function (s) { return '<div class="card"><span>' + s[0] + '</span><b class="num ' + (s[2] || '') + '">' + esc(s[1]) + '</b></div>'; }).join('') + '</div>'; };
  U.table = function (head, rows, attrs) {   // خلايا rows مُهيّأة HTML مسبقًا
    return '<div class="table-wrap"><table class="t"><thead><tr>' + head.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.map(function (r, i) { return '<tr' + (attrs ? ' ' + attrs(i) : '') + '>' + r.map(function (c) { return '<td>' + (c == null || c === '' ? '—' : c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  };
})();
