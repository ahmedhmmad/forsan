// شاشة «الطلاب»: ما تشترك فيه تبويبات الحضور والإجازات والأذونات والمخالفات والرسائل (F.AFF): التحميل، والأيام، والحالات، واختيار الطالب، والتعديلات غير المحفوظة.
// الجداول والصلاحيات في supabase/16_student_affairs.sql. الملفات: students (القائمة وبطاقة البيانات)، affairs (التبويبات وملف الطالب)، affairs-attendance، affairs-report (تقرير الغياب)، affairs-records، messages.
(function () {
  var F = FG, esc = F.esc, U = F.AFF = {};
  var sb = function () { return F.S.sb; };

  // الحالة الفعلية من attendance_view. m: العلامة في الكشف
  U.ST = {
    present: { m: 'ح', t: 'حاضر', c: 'green' }, absent: { m: 'غ', t: 'غائب', c: 'red' }, excused: { m: 'م', t: 'مأذون', c: 'amber' },
    leave: { m: 'إ', t: 'في إجازة', c: '' }, suspension: { m: 'ف', t: 'مفصول مؤقتًا', c: 'gray' },
  };
  U.LEAVES = { leave: 'إجازة', suspension: 'فصل مؤقت' };
  U.PERMITS = { late: 'تأخير', exit: 'مغادرة' };
  U.DISC = { violation: 'مخالفة', warning: 'إنذار' };
  U.stTag = function (s) { return '<span class="tag ' + U.ST[s].c + '">' + U.ST[s].t + '</span>'; };
  U.can = function (what) { return F.has('affairs.' + what); };   // attendance, clear, leaves, permits, discipline, messages (js/permissions.js)
  U.opt = function (v, l, cur) { return '<option value="' + esc(v) + '"' + (String(v) === String(cur == null ? '' : cur) ? ' selected' : '') + '>' + esc(l) + '</option>'; };

  // ---------- الاتصال ----------
  U.message = function (e) {
    var m = String((e && e.message) || e || '');
    if (/schema cache|does not exist|PGRST20[25]|42P01/i.test(m + ' ' + ((e && e.code) || ''))) return 'الحضور والإجازات والأذونات والمخالفات والرسائل لم تُجهَّز في قاعدة البيانات بعد: شغّل supabase/16_student_affairs.sql في Supabase، ثم حدّث الصفحة.';
    if (/insufficient_privilege|permission denied|row-level security/i.test(m) || (e && e.code === '42501')) return 'لا تملك صلاحية لهذا الإجراء';
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'تعذّر الاتصال بالخادم';
    return m;
  };
  U.fail = function (e) { alert('تعذّر التنفيذ: ' + U.message(e)); };
  U.ok = function (r) { if (r.error) throw r.error; return r.data; };
  // كل السجلات على دفعات: الخادم يحدّ الاستعلام الواحد بألف سجل. يلزم ترتيب ثابت في make()
  U.all = function (make) {
    var out = [];
    function next(from) { return make().range(from, from + 999).then(U.ok).then(function (d) { out = out.concat(d); return d.length === 1000 ? next(from + 1000) : out; }); }
    return next(0);
  };
  // رسالة أعلى التبويب. act: [عنوان، رابط أو دالة] لخطوة تالية
  U.say = function (text, bad, act) {
    var m = F.el('af-say'); if (!m) return;
    m.className = 'alert af-say no-print' + (bad ? '' : ' ok'); m.hidden = !text; m.innerHTML = '<span>' + esc(text) + '</span>' + (act ? '<a class="btn sm" href="' + (typeof act[1] === 'string' ? act[1] : '#') + '">' + esc(act[0]) + '</a>' : '');
    if (act && typeof act[1] === 'function') m.querySelector('a').onclick = function (e) { e.preventDefault(); act[1](); };
    if (bad && m.scrollIntoView) m.scrollIntoView({ block: 'nearest' });
  };
  // بعد الحفظ: يُعاد تحميل التبويب (أو يُفتح page) ثم تظهر الرسالة
  U.after = function (text, act, page) { U.next = [text, false, act]; if (page && page !== location.hash) location.hash = page; else U.reload(); };
  U.reload = function () { window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL: location.href, newURL: location.href })); };

  // ---------- الأيام (بتوقيت القاهرة، نصوص YYYY-MM-DD) ----------
  U.today = function () { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date()); };
  function utc(iso) { return new Date(iso + 'T00:00:00Z'); }
  U.dayOf = function (iso) { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(iso)); };
  U.isDay = function (s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(utc(s)); };
  U.addDays = function (iso, k) { var d = utc(iso); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); };
  U.daysBetween = function (a, b) { return Math.round((utc(b) - utc(a)) / 864e5) + 1; };
  U.dayName = function (iso) { return iso ? utc(iso).toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', timeZone: 'UTC' }) : ''; };
  U.fullDay = function (iso) { return U.dayName(iso) + ' ' + F.fmtDate(iso); };
  U.monthName = function (ym) { return utc(ym + '-01').toLocaleDateString('ar-EG-u-nu-latn', { month: 'long', year: 'numeric', timeZone: 'UTC' }); };
  U.isOff = function (iso) { return (F.CFG.CENTER.offDays || [4, 5]).indexOf(utc(iso).getUTCDay()) > -1; };   // 4 الخميس، 5 الجمعة
  U.monthDays = function (ym) { var out = [], d = ym + '-01'; while (d.slice(0, 7) === ym) { out.push(d); d = U.addDays(d, 1); } return out; };
  U.yearStart = function () { return String(F.CFG.SCHOOL_YEAR).slice(0, 4) + '-08-01'; };
  U.months = function () { var out = [], m = U.today().slice(0, 7), a = U.yearStart().slice(0, 7); while (m >= a && out.length < 24) { out.push(m); m = U.addDays(m + '-01', -1).slice(0, 7); } return out.length ? out : [m]; };
  U.time = function (t) { return String(t || '').slice(0, 5); };

  // ---------- الطلاب ----------
  function byName(a, b) { return a.name.localeCompare(b.name, 'ar'); }
  U.active = function () { return F.S.data.students.filter(function (s) { return s.status === 'نشط' && s.sectionId; }); };
  U.roll = function (sec) { return U.active().filter(function (s) { return s.sectionId === sec; }).sort(byName); };
  U.sections = function () { var has = {}; U.active().forEach(function (s) { has[s.sectionId] = 1; }); return F.S.data.sections.filter(function (x) { return has[x.id]; }); };
  U.student = function (id) { return F.S.data.students.find(function (s) { return s.id === id; }) || { id: id, name: '(طالب غير معروف)', section: '', sectionId: '', phone: '', status: '' }; };
  U.secOrder = function (s) { var x = F.S.data.secById[s.sectionId]; return x ? x.order : 9999; };
  U.bySection = function (a, b) { return U.secOrder(a) - U.secOrder(b) || byName(a, b); };
  U.link = function (id) { var s = U.student(id); return '<a class="nm" href="#/students?tab=student&id=' + encodeURIComponent(id) + '">' + esc(s.name) + '</a>'; };
  U.sectionOpts = function (cur, all) { return U.opt('', all || 'كل الشعب', cur) + U.sections().map(function (x) { return U.opt(x.id, x.name, cur); }).join(''); };

  U.leaves = function (from, to) {
    return U.all(function () { return sb().from('student_leaves').select('*').lte('from_day', to).gte('to_day', from).order('created_at', { ascending: false }).order('id'); });
  };
  U.leaveOn = function (leaves, sid, day) {
    var on = leaves.filter(function (l) { return l.student_id === sid && day >= l.from_day && day <= l.to_day; });
    return on.find(function (l) { return l.kind === 'suspension'; }) || on[0] || null;
  };
  // الهاتف والحالة كما هما الآن في القاعدة، فقد تكون الصفحة مفتوحة منذ وقت
  U.fresh = function (ids) {
    var parts = []; for (var i = 0; i < ids.length; i += 200) parts.push(ids.slice(i, i + 200));
    return Promise.all(parts.map(function (p) { return sb().from('students').select('id,phone,status').in('id', p).then(U.ok); })).then(function (r) {
      var by = {}; [].concat.apply([], r).forEach(function (x) { by[x.id] = x; });
      F.S.data.students.forEach(function (s) { var x = by[s.id]; if (x) { s.phone = x.phone || ''; s.status = x.status; } });
    });
  };
  // العلامة ← الحالة الفعلية، كما تحسبها attendance_view
  U.effective = function (mark, leave) { return mark === 'absent' && leave ? leave.kind : mark; };

  // اختيار طالب أو أكثر بالبحث: يرجع { ids(), set(list) }
  // pool: الطلاب القابلون للاختيار (مبدئيًا النشطون)
  U.picker = function (box, ids, onchange, pool) {
    var sel = (ids || []).slice();
    box.innerHTML = '<div class="af-pick"><div class="af-chosen"></div><input type="search" autocomplete="off" placeholder="اكتب جزءًا من اسم الطالب ثم اختره" aria-label="بحث عن طالب"><div class="af-found" hidden></div></div>';
    var inp = box.querySelector('input'), found = box.querySelector('.af-found'), chosen = box.querySelector('.af-chosen');
    function draw() {
      chosen.innerHTML = sel.map(function (id) { var s = U.student(id); return '<span class="tag">' + esc(s.name) + (s.section ? ' — ' + esc(s.section) : '') + ' <button type="button" data-un="' + esc(id) + '" aria-label="إزالة ' + esc(s.name) + '">×</button></span>'; }).join('');
      if (onchange) onchange(sel);
    }
    function search() {
      var words = F.norm(inp.value).split(' ').filter(Boolean);
      var list = words.length ? (pool || U.active)().filter(function (s) { var nm = F.norm(s.name); return sel.indexOf(s.id) < 0 && words.every(function (w) { return nm.indexOf(w) > -1; }); }).sort(byName) : [];
      found.hidden = !words.length;
      found.innerHTML = list.slice(0, 8).map(function (s) { return '<button type="button" data-add="' + esc(s.id) + '"><b>' + esc(s.name) + '</b> <small>' + esc(s.section) + '</small></button>'; }).join('') +
        (list.length > 8 ? '<small>و' + (list.length - 8) + ' آخرون، أكمل كتابة الاسم</small>' : list.length ? '' : '<small>لا يوجد طالب نشط بهذا الاسم</small>');
    }
    function add(id) { sel.push(id); inp.value = ''; search(); draw(); inp.focus(); }
    inp.oninput = search;
    inp.onkeydown = function (e) { if (e.key !== 'Enter') return; e.preventDefault(); var first = found.querySelector('[data-add]'); if (first) add(first.dataset.add); };
    box.onclick = function (e) {
      var a = e.target.closest('[data-add]'), u = e.target.closest('[data-un]');
      if (a) add(a.dataset.add);
      if (u) { sel = sel.filter(function (id) { return id !== u.dataset.un; }); draw(); }
    };
    draw();
    return { ids: function () { return sel.slice(); }, set: function (list) { sel = list.slice(); draw(); }, focus: function () { inp.focus(); } };
  };

  // ---------- تعديلات لم تُحفظ ----------
  // التبويب يضع box.dirty دالةً ترجع true ما دام فيه تعديل، فتصير U.dirty عند عرضه. يُسأل المستخدم قبل أي انتقال يفقده.
  U.dirty = null;
  U.leave = function () { if (isDirty() && !confirm(ASK)) return false; U.dirty = null; return true; };
  var ASK = 'في هذه الشاشة تعديلات لم تُحفظ. هل تريد تركها؟';
  function isDirty() { return !!(U.dirty && U.dirty()); }
  window.addEventListener('hashchange', function (e) {   // مسجَّل قبل موجّه الصفحات (core.boot)، فيستطيع إيقافه
    if (!U.leave()) { e.stopImmediatePropagation(); history.replaceState(null, '', e.oldURL); }
  });
  window.addEventListener('beforeunload', function (e) { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } });
  F.savers.push({ save: function () { return Promise.resolve(!isDirty()); }, drop: function () { U.dirty = null; } });

  // ---------- الطباعة: جدول بعناوين ثابتة في كل صفحة. o: { land, cls, info, foot, file } ----------
  U.printTable = function (title, head, rows, o) {
    o = o || {}; var span = head.length;
    F.printReport(title, '<p class="pr-meta">' + esc(['العام الدراسي ' + F.CFG.SCHOOL_YEAR].concat(o.info || []).join(' · ')) + '</p><table class="pr-t"><thead><tr class="pr-gap"><th colspan="' + span + '"></th></tr><tr>' +
      head.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + esc(c == null ? '' : c) + '</td>'; }).join('') + '</tr>'; }).join('') +
      '</tbody><tfoot><tr class="pr-gap"><td colspan="' + span + '"></td></tr></tfoot></table>' + (o.foot || ''), { cls: 'af-sheet ' + (o.land ? 'land ' : '') + (o.cls || ''), file: o.file });
  };
  U.principal = function () { var p = F.S.data.staff.find(function (x) { return x.status === 'نشط' && /^مدير(ة)? المركز/.test(String(x.job).trim()); }); return p ? p.name : ''; };
  U.signs = function (list) { return '<div class="af-signs">' + list.map(function (p) { return '<div><b>' + esc(p[0]) + '</b><span>' + esc(p[1] || '') + '</span><span>التوقيع: ....................</span></div>'; }).join('') + '</div>'; };

  // ملخص للرئيسية
  U.todayCounts = function () {
    return U.all(function () { return sb().from('attendance_view').select('student_id,section_id,status').eq('day', U.today()).order('student_id'); }).then(function (rows) {
      var secs = {}; rows.forEach(function (r) { secs[r.section_id] = 1; });
      return { absent: rows.filter(function (r) { return r.status === 'absent'; }).length, missing: U.sections().filter(function (s) { return !secs[s.id]; }).length, any: rows.length > 0, off: U.isOff(U.today()) };
    });
  };
})();
