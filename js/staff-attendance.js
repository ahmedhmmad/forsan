// شاشة «العاملون»، تبويب «الحضور والغياب»: الكشف اليومي وكشف الشهر والتقرير (F.SATT).
// الجدول في supabase/21_staff_attendance.sql، والحفظ والصلاحيات في 17. تستعمل أدوات F.AFF: الأيام والطباعة والتعديلات غير المحفوظة.
(function () {
  var F = FG, esc = F.esc, U = F.AFF, S = F.SATT = {}, sb = function () { return F.S.sb; };
  var CATS = ['الإدارة', 'معلمون'];

  // ---------- المنطق ----------
  function order(a, b) { return CATS.indexOf(a.category) - CATS.indexOf(b.category) || a.name.localeCompare(b.name, 'ar'); }
  S.order = order;
  S.roll = function (staff, day) { return staff.filter(function (p) { return p.status === 'نشط' && (!p.start || p.start <= day); }).sort(order); };
  function hm(t) { return String(t || '').slice(0, 5); }
  S.entry = function (r) { return { status: r.status, arrive: hm(r.arrive_time), leave: hm(r.leave_time), note: r.note || '' }; };
  // اليوم المسجَّل: من لا سجل له فيه يبقى بلا علامة حتى يختارها المستخدم
  // onLeave: له إجازة يوم كامل موافق عليها، فيبدأ «غائب» كما سيسجّله الخادم، ويُعرض «إجازة»
  S.start = function (row, recorded, onLeave) { return row ? S.entry(row) : recorded ? null : { status: onLeave ? 'absent' : 'present', arrive: '', leave: '', note: '' }; };
  function clean(id, c) {
    var here = c.status === 'present';
    return { id: id, status: c.status, arrive: here ? c.arrive : '', leave: here ? c.leave : '', note: c.note.trim() };
  }
  S.changes = function (roll, saved, cur, recorded, onLeave) {
    return roll.reduce(function (out, p) {
      var c = cur[p.id]; if (!c) return out;
      var now = clean(p.id, c), was = S.start(saved[p.id], recorded, onLeave && onLeave(p.id));
      if (was && JSON.stringify(now) === JSON.stringify(clean(p.id, was))) return out;
      now.was = saved[p.id] ? S.entry(saved[p.id]) : null;   // يرفض الخادم الحفظ إن غيّره غيرنا بعد فتح الكشف
      out.push(now);
      return out;
    }, []);
  };
  S.tally = function (rows) {
    var out = {};
    rows.forEach(function (r) {
      var t = out[r.staff_id] = out[r.staff_id] || { present: 0, absent: 0, excused: 0, leave: 0, late: 0, early: 0, days: [] };
      t[r.status]++;
      if (r.arrive_time) t.late++;
      if (r.leave_time) t.early++;
      if (r.status === 'absent') t.days.push(r.day);
    });
    Object.keys(out).forEach(function (id) { out[id].days.sort(); });
    return out;
  };
  // خانة كشف الشهر: من تأخر وخرج مبكرًا معًا يظهر «ت»
  S.mark = function (r) { return !r ? '' : r.status !== 'present' ? { absent: 'غ', excused: 'م', leave: 'إ' }[r.status] : r.arrive_time ? 'ت' : r.leave_time ? 'خ' : 'ح'; };
  // أسماء كشف الشهر: الكشف في آخر يوم منه، ومعهم كل من له سجل فيه
  S.people = function (staff, day, rows) {
    var has = {}, on = {}; rows.forEach(function (r) { has[r.staff_id] = 1; });
    S.roll(staff, day).forEach(function (p) { on[p.id] = 1; });
    return staff.filter(function (p) { return on[p.id] || has[p.id]; }).sort(order);
  };
  S.message = function (e) {
    var m = String((e && e.message) || e || '') + ' ' + ((e && e.code) || '');
    if (/staff_attendance/.test(m) && /does not exist|schema cache|PGRST20[25]|42P01/i.test(m)) return 'دوام العاملين لم يُجهَّز في قاعدة البيانات بعد: شغّل supabase/21_staff_attendance.sql ثم أعد تشغيل 17_permissions.sql، ثم حدّث الصفحة.';
    return U.message(e);
  };

  // ---------- أجزاء مشتركة ----------
  S.ST = { present: 'حاضر', absent: 'غائب', excused: 'مأذون', leave: 'إجازة' };
  var MARKS = ['present', 'absent', 'excused', 'leave'], VIEWS = [['day', 'الكشف اليومي'], ['month', 'كشف الشهر'], ['report', 'التقرير']], category = '', draw = 0;
  function person(id) { return F.S.data.staffById[id] || { id: id, name: '(عامل غير معروف)', job: '', category: '' }; }
  function url(o) { return '#/staff?tab=attendance' + Object.keys(o).map(function (k) { return '&' + k + '=' + encodeURIComponent(o[k]); }).join(''); }
  function records(from, to) {
    return U.all(function () { return sb().from('staff_attendance').select('*').gte('day', from).lte('day', to).order('day').order('staff_id'); });
  }
  // طلبات الإجازة الموافق عليها المتقاطعة مع المدة. قبل تشغيل 22 لا إجازات
  function leaves(from, to) {
    return U.all(function () { return sb().from('leave_requests').select('*').eq('status', 'approved').lte('from_day', to).gte('to_day', from).order('from_day').order('id'); })
      .catch(function (e) { if (/does not exist|schema cache|PGRST205|42P01/i.test(e.message + ' ' + e.code)) return []; throw e; });
  }
  function range(from, to) { var out = []; for (var d = from; d <= to && out.length < 800; d = U.addDays(d, 1)) out.push(d); return out; }
  function join() { return Array.prototype.filter.call(arguments, Boolean).join(' · '); }
  var EXPORTS = '<button type="button" class="btn" data-pdf>PDF</button><button type="button" class="btn" data-xlsx>Excel</button>';
  // t: { title, head, rows, info: [سطر تحت العنوان], file, land, cls }. blocked(): سبب منع التصدير أو ''
  function wireExports(box, t, blocked) {
    function run(fn) { return function () { var why = blocked && blocked(); if (why) return alert(why); fn(this); }; }
    var pdf = box.querySelector('[data-pdf]'), xl = box.querySelector('[data-xlsx]');
    pdf.disabled = xl.disabled = !t.rows.length;
    pdf.onclick = run(function () {
      U.printTable(t.title, ['م'].concat(t.head), t.rows.map(function (r, i) { return [i + 1].concat(r); }), { info: t.info, file: t.file, land: t.land, cls: t.cls });
    });
    xl.onclick = run(function (b) {
      b.disabled = true;
      F.exportXlsx(t.file.replace(/ /g, '-'), t.title, [t.head].concat(t.rows), { name: t.title.split(' — ')[0], meta: ['العام الدراسي ' + F.CFG.SCHOOL_YEAR].concat(t.info).join(' · ') }).then(function () { b.disabled = false; });
    });
  }

  // o: box من شاشة العاملين. تُرسم التبويبة في عنصر منفصل ثم تُعرض، فلا تظهر نتيجة طلب تركه المستخدم
  S.tab = function (box, q) {
    var view = VIEWS.some(function (v) { return v[0] === q.view; }) ? q.view : 'day', me = ++draw;
    box.innerHTML = '<div class="chips no-print">' + VIEWS.map(function (v) { return '<a class="chip" aria-pressed="' + (v[0] === view) + '" href="' + url({ view: v[0] }) + '">' + v[1] + '</a>'; }).join('') + '</div>' +
      '<div class="af-say" id="af-say" role="status" hidden></div><div class="af" data-box><div class="loading">جارٍ التحميل…</div></div>';
    var at = box.querySelector('[data-box]'), stage = document.createElement('div');
    Promise.resolve().then(function () { return { day: dayView, month: monthView, report: reportView }[view](stage, q); }).then(function () {
      if (me !== draw || !document.contains(at)) return;
      at.textContent = ''; at.appendChild(stage); U.dirty = stage.dirty || null;
      if (U.next) { U.say.apply(null, U.next); U.next = null; }
    }).catch(function (e) { if (me === draw) at.innerHTML = '<div class="card empty">' + esc(S.message(e)) + '</div>'; });
  };

  // ---------- الكشف اليومي ----------
  function step(day, k) { do { day = U.addDays(day, k); } while (U.isOff(day)); return day; }
  function dayView(box, q) {
    var today = U.today(), day = U.isDay(q.day) && q.day <= today ? q.day : today;
    return Promise.all([records(day, day), leaves(day, day)]).then(function (res) {
      var rows = res[0], reqs = res[1], on = function (id) { return F.LEAVE.onDay(reqs, id, day); }, full = function (id) { return !!on(id).full; };
      var write = F.has('staff.attendance'), recorded = rows.length > 0, saved = {}, cur = {}, roll = S.roll(F.S.data.staff, day), inRoll = {};
      rows.forEach(function (r) { saved[r.staff_id] = r; });
      roll.forEach(function (p) { inRoll[p.id] = 1; cur[p.id] = S.start(saved[p.id], recorded, full(p.id)); });
      var others = rows.filter(function (r) { return !inRoll[r.staff_id]; });   // سُجّلوا ثم صاروا غير نشطين
      var list = write ? roll : roll.filter(function (p) { return saved[p.id] || full(p.id); });
      // «غائب» لصاحب الإجازة يُعرض «إجازة»
      function shownAs(id, status) { return status === 'absent' && full(id) ? 'leave' : status; }
      var who = recorded ? rows.slice().sort(function (a, b) { return a.updated_at < b.updated_at ? 1 : -1; })[0].recorded_by : '';
      var next = step(day, 1);

      box.innerHTML = '<div class="filters"><div class="af-day"><button type="button" class="btn" data-go="' + step(day, -1) + '">السابق</button><label class="field"><span>' + esc(U.dayName(day)) + (day === today ? ' (اليوم)' : '') + '</span><input type="date" data-day value="' + day + '" max="' + today + '"></label>' +
          '<button type="button" class="btn" data-go="' + next + '"' + (next > today ? ' disabled' : '') + '>التالي</button>' + (day === today ? '' : '<button type="button" class="btn" data-go="' + today + '">اليوم</button>') + '</div>' +
          '<label class="field"><span>الفئة</span><select data-pick>' + [''].concat(CATS).map(function (c) { return U.opt(c, c || 'الكل', category); }).join('') + '</select></label><div class="actions">' + EXPORTS + '</div></div>' +
        (U.isOff(day) ? '<div class="alert"><span>' + esc(U.dayName(day)) + ' عطلة أسبوعية في المركز. سجّل الدوام فيه إن كان يوم دوام بديلًا.</span></div>' : '') +
        '<div class="card"><h3><span>دوام العاملين — ' + esc(U.fullDay(day)) + '</span>' + (recorded ? '<small>سجّلها: ' + esc(who || '—') + '</small>' : '<span class="tag amber">لم يُسجَّل</span>') + '</h3>' +
          '<p class="save-state">' + (!write ? (recorded ? '' : 'لم يُسجَّل دوام هذا اليوم.') : recorded ? 'غيّر ما يلزم ثم احفظ.' : 'الجميع حاضرون ما لم تغيّر علامتهم. اكتب وقت الوصول لمن تأخر، ووقت المغادرة لمن خرج مبكرًا، ثم احفظ.') + '</p>' +
          (list.length ? '<div class="af-roll">' + list.map(row).join('') + '</div>' : write ? '<p class="save-state">لا عاملين نشطين في هذا اليوم.</p>' : '') +
          (others.length ? '<p class="save-state">سُجّلوا في هذا اليوم ولم يعودوا في الكشف: ' + others.map(function (r) { return esc(person(r.staff_id).name) + ' (' + S.ST[r.status] + ')'; }).join('، ') + '</p>' : '') +
          (write && roll.length ? '<div class="af-bar"><button type="button" class="btn primary" data-save></button><span class="save-state" data-count role="status"></span>' + (recorded && F.S.role === 'superadmin' ? '<button type="button" class="btn danger" data-clear>إلغاء تسجيل هذا اليوم</button>' : '') + '</div>' : '') + '</div>';

      function row(p, i) {
        var c = cur[p.id], l = on(p.id), head = '<span class="num">' + (i + 1) + '</span><div><b>' + esc(p.name) + '</b><small>' + esc(p.job || p.category) + '</small>' +
          (l.full ? '<small class="sa-leave">إجازة موافق عليها: ' + esc(l.full.reason) + '</small>' : '') + (l.periods.length ? '<small class="sa-leave">' + esc(F.LEAVE.note(l.periods)) + '</small>' : '') + '</div>';
        var marks = !l.full ? MARKS : MARKS.filter(function (m) { return m !== 'leave' || (c && c.status === 'leave'); });
        if (!write) { c = saved[p.id] ? c : S.start(undefined, false, true); return '<div class="af-row sa-row" data-cat="' + esc(p.category) + '" data-row="' + esc(p.id) + '">' + head + '<div><span class="tag">' + S.ST[shownAs(p.id, c.status)] + '</span></div><div class="num">' + (c.arrive ? 'وصول ' + c.arrive + ' ' : '') + (c.leave ? 'مغادرة ' + c.leave : '') + '</div><div>' + esc(c.note) + '</div></div>'; }
        function time(k, label) { return '<label>' + label + '<input type="time" data-' + k + ' value="' + (c ? c[k] : '') + '" aria-label="' + label + ' ' + esc(p.name) + '"></label>'; }
        return '<div class="af-row sa-row" data-cat="' + esc(p.category) + '" data-row="' + esc(p.id) + '">' + head +
          '<div class="af-marks" role="radiogroup" aria-label="دوام ' + esc(p.name) + '">' + marks.map(function (m) { var as = shownAs(p.id, m); return '<label><input type="radio" name="s-' + esc(p.id) + '" value="' + m + '"' + (c && c.status === m ? ' checked' : '') + '><span class="st-' + as + '">' + S.ST[as] + '</span></label>'; }).join('') + '</div>' +
          '<div class="sa-times' + (c && c.status === 'present' ? '' : ' off') + '">' + time('arrive', 'وصول') + time('leave', 'مغادرة') + '</div>' +
          '<input type="text" class="af-note" value="' + esc(c ? c.note : '') + '" maxlength="300" placeholder="ملاحظة أو سبب" aria-label="ملاحظة ' + esc(p.name) + '"' + (c ? '' : ' disabled') + '></div>';
      }
      function show() { box.querySelectorAll('[data-row]').forEach(function (el) { el.hidden = !!category && el.dataset.cat !== category; }); exportsFor(); }
      function exportsFor() {
        var all = rows.length ? F.LEAVE.apply(rows, reqs, [day], today, F.S.data.staffById) : [];
        var shown = all.filter(function (r) { return !category || person(r.staff_id).category === category; }).sort(function (a, b) { return order(person(a.staff_id), person(b.staff_id)); });
        wireExports(box, {
          title: 'دوام العاملين — ' + U.fullDay(day), head: ['الاسم', 'الوظيفة', 'الحالة', 'الوصول', 'المغادرة', 'ملاحظة'],
          rows: shown.map(function (r) { var p = person(r.staff_id), e = S.entry(r); return [p.name, p.job, S.ST[e.status], e.arrive, e.leave, join(e.note, F.LEAVE.note(on(r.staff_id).periods))]; }),
          info: [U.fullDay(day)].concat(category ? ['الفئة: ' + category] : []), file: 'دوام العاملين ' + day,
        }, function () { return box.dirty && box.dirty() ? 'احفظ التعديلات أولًا ثم صدّر.' : ''; });
      }
      var pick = box.querySelector('[data-pick]'); pick.onchange = function () { category = pick.value; show(); };
      show();

      // تغيير اليوم: يُسأل المستخدم قبل ترك ما لم يُحفظ
      var inp = box.querySelector('[data-day]');
      function go(d) { if (U.leave()) location.hash = url({ view: 'day', day: d }); else inp.value = day; }
      box.querySelectorAll('[data-go]').forEach(function (b) { b.onclick = function () { go(b.dataset.go); }; });
      inp.onchange = function () { if (!U.isDay(inp.value) || inp.value > today) { inp.value = day; return; } go(inp.value); };
      if (!write || !roll.length) return;

      var btn = box.querySelector('[data-save]'), count = box.querySelector('[data-count]');
      function changed() { return S.changes(roll, saved, cur, recorded, full); }
      function refresh() {
        var c = { present: 0, absent: 0, excused: 0, leave: 0 }, late = 0, early = 0, none = 0, ch = changed().length;
        roll.forEach(function (p) { var x = cur[p.id]; if (!x) return none++; c[shownAs(p.id, x.status)]++; if (x.status === 'present') { if (x.arrive) late++; if (x.leave) early++; } });
        btn.textContent = recorded ? 'حفظ التعديلات' : 'تسجيل دوام اليوم'; btn.disabled = recorded && !ch;
        count.textContent = 'حاضر ' + c.present + ' · غائب ' + c.absent + ' · مأذون ' + c.excused + ' · إجازة ' + c.leave + ' · تأخير ' + late + ' · مغادرة ' + early + (none ? ' · بلا علامة ' + none : '') + (ch ? ' — تعديلات لم تُحفظ' : '');
      }
      box.dirty = function () { return changed().length > 0; };
      box.querySelectorAll('[data-row]').forEach(function (el) {
        var id = el.dataset.row, times = el.querySelector('.sa-times'), note = el.querySelector('.af-note');
        el.querySelectorAll('[type=radio]').forEach(function (b) {
          b.onchange = function () {
            cur[id] = cur[id] || { status: '', arrive: '', leave: '', note: '' }; cur[id].status = b.value;
            times.classList.toggle('off', b.value !== 'present'); note.disabled = false; refresh();
          };
        });
        times.oninput = times.onchange = function (e) { if (!cur[id]) return; cur[id][e.target.hasAttribute('data-arrive') ? 'arrive' : 'leave'] = e.target.value; refresh(); };
        note.oninput = function () { cur[id].note = note.value; refresh(); };
      });
      btn.onclick = function () {
        var send = changed();
        btn.disabled = true; btn.textContent = 'جارٍ الحفظ…'; box.inert = true;
        sb().rpc('staff_attendance_save', { p_day: day, p_rows: send, p_roll: recorded ? [] : roll.map(function (p) { return p.id; }) }).then(U.ok).then(function () {
          if (!box.isConnected) return;
          U.dirty = null; U.after('حُفظ دوام العاملين ليوم ' + U.fullDay(day) + '.');
        }).catch(function (e) { box.inert = false; refresh(); U.say('لم يُحفظ دوام يوم ' + U.fullDay(day) + ': ' + S.message(e), true); });
      };
      var clear = box.querySelector('[data-clear]');
      if (clear) clear.onclick = function () {
        if (!confirm('سيُحذف دوام العاملين كله ليوم ' + U.fullDay(day) + '، وعدد سجلاته ' + rows.length + '. لا يمكن التراجع. هل تريد المتابعة؟')) return;
        sb().rpc('staff_attendance_clear', { p_day: day }).then(U.ok).then(function () { U.dirty = null; U.after('أُلغي تسجيل يوم ' + U.fullDay(day) + '.'); }).catch(function (e) { alert('تعذّر التنفيذ: ' + S.message(e)); });
      };
      refresh();
    });
  }

  // ---------- كشف الشهر: للقراءة والطباعة ----------
  var KEY = [['ح', 'present', 'حاضر'], ['ت', 'excused', 'تأخير'], ['خ', 'excused', 'خروج مبكر'], ['غ', 'absent', 'غائب'], ['م', 'excused', 'مأذون'], ['إ', 'leave', 'إجازة']];
  function monthView(box, q) {
    var months = U.months(), ym = months.indexOf(q.month) > -1 ? q.month : months[0], today = U.today(), all = U.monthDays(ym), last = all[all.length - 1];
    return Promise.all([records(all[0], last), leaves(all[0], last)]).then(function (res) {
      var reqs = res[1], rows = F.LEAVE.apply(res[0], reqs, all, today, F.S.data.staffById), at = {}, recorded = {}, T = S.tally(rows);
      rows.forEach(function (r) { at[r.staff_id + '|' + r.day] = r; });
      res[0].forEach(function (r) { recorded[r.day] = 1; });
      // الأيام القادمة التي فيها إجازة تظهر ولا تدخل في المجاميع
      var ahead = all.filter(function (d) { return d > today && reqs.some(function (q) { return F.LEAVE.onDay(reqs, q.staff_id, d).full; }); });
      var days = all.filter(function (d) { return d <= today && (recorded[d] || !U.isOff(d)); }).concat(ahead), people = S.people(F.S.data.staff, last < today ? last : today, rows);
      function cell(p, d) {
        var r = at[p.id + '|' + d], l = F.LEAVE.onDay(reqs, p.id, d);
        if (!r && d > today && l.full) r = { status: 'leave' };
        return { r: r, mark: S.mark(r), title: join(r && r.note, F.LEAVE.note(l.periods)) };
      }
      function sums(p) { var t = T[p.id] || {}; return [t.absent || 0, t.excused || 0, t.leave || 0, t.late || 0, t.early || 0]; }
      var HEAD = ['غ', 'م', 'إ', 'ت', 'خ'], TITLES = ['أيام الغياب', 'أيام الإذن', 'أيام الإجازة', 'مرات التأخير', 'مرات الخروج المبكر'];
      box.innerHTML = '<div class="filters"><label class="field"><span>الشهر</span><select data-month>' + months.map(function (m) { return U.opt(m, U.monthName(m), ym); }).join('') + '</select></label><div class="actions">' + EXPORTS + '</div></div>' +
        '<div class="af-key">' + KEY.map(function (k) { return '<span><i class="af-c st-' + k[1] + '">' + k[0] + '</i> ' + k[2] + '</span>'; }).join('') + '</div>' +
        '<p class="save-state">انقر رقم اليوم لفتح كشفه وتعديله. اليوم الفارغ لم يُسجَّل.</p>' +
        (days.length && people.length ? '<div class="table-wrap af-sheetwrap"><table class="af-month"><thead><tr><th class="i">م</th><th class="nm">العامل</th>' +
          days.map(function (d) { var head = '<small>' + esc(U.dayName(d).replace(/^ال/, '')) + '</small><b class="num">' + Number(d.slice(8)) + '</b>';
            return '<th' + (recorded[d] ? '' : ' class="none"') + '>' + (d > today ? head : '<a href="' + url({ view: 'day', day: d }) + '">' + head + '</a>') + '</th>'; }).join('') +
          HEAD.map(function (h, i) { return '<th title="' + TITLES[i] + '">' + h + '</th>'; }).join('') + '</tr></thead><tbody>' +
          people.map(function (p, i) {
            return '<tr><td class="i">' + (i + 1) + '</td><td class="nm">' + esc(p.name) + '</td>' + days.map(function (d) {
              var x = cell(p, d), r = x.r, m = x.mark, cls = r ? (m === 'ت' || m === 'خ' ? 'excused' : r.status) : '';
              return '<td><i class="af-c' + (cls ? ' st-' + cls : '') + '" title="' + esc(x.title) + '">' + m + '</i></td>';
            }).join('') + sums(p).map(function (v) { return '<td class="sum">' + (v || '') + '</td>'; }).join('') + '</tr>';
          }).join('') + '</tbody></table></div>' : '<div class="card empty">' + (people.length ? 'لم يبدأ دوام هذا الشهر بعد.' : 'لا عاملين نشطين.') + '</div>');
      var pick = box.querySelector('[data-month]'); pick.onchange = function () { location.hash = url({ view: 'month', month: pick.value }); };
      wireExports(box, {
        title: 'كشف دوام العاملين — ' + U.monthName(ym), head: ['الاسم'].concat(days.map(function (d) { return Number(d.slice(8)); }), HEAD),
        rows: rows.length || ahead.length ? people.map(function (p) { return [p.name].concat(days.map(function (d) { return cell(p, d).mark; }), sums(p)); }) : [],
        info: [U.monthName(ym), KEY.map(function (k) { return k[0] + ' ' + k[2]; }).join('، ')], file: 'دوام العاملين ' + ym, land: true, cls: 'af-monthprint',
      });
    });
  }

  // ---------- تقرير الفترة ----------
  function reportView(box, q) {
    var today = U.today(), from = U.isDay(q.from) ? q.from : today.slice(0, 8) + '01', to = U.isDay(q.to) ? q.to : today;
    if (from > to) { var x = from; from = to; to = x; }
    return Promise.all([records(from, to), leaves(from, to)]).then(function (res) {
      var rows = F.LEAVE.apply(res[0], res[1], range(from, to), today, F.S.data.staffById), T = S.tally(rows), people = Object.keys(T).map(person).sort(order), period = 'من ' + F.fmtDate(from) + ' إلى ' + F.fmtDate(to);
      var head = ['الاسم', 'الوظيفة', 'حضور', 'غياب', 'إذن', 'إجازة', 'تأخير', 'مغادرة', 'تواريخ الغياب'];
      var data = people.map(function (p) { var t = T[p.id]; return [p.name, p.job, t.present, t.absent, t.excused, t.leave, t.late, t.early, t.days.map(function (d) { return d.slice(8) + '/' + d.slice(5, 7); }).join('، ')]; });
      function total(k) { return people.reduce(function (a, p) { return a + T[p.id][k]; }, 0); }
      box.innerHTML = '<form class="filters"><label class="field"><span>من</span><input type="date" name="from" value="' + from + '" max="' + today + '" required></label><label class="field"><span>إلى</span><input type="date" name="to" value="' + to + '" max="' + today + '" required></label><div class="actions"><button class="btn primary">عرض</button>' + EXPORTS + '</div></form>' +
        U.stats([['أيام الغياب', total('absent'), total('absent') ? 'red' : ''], ['مأذون', total('excused')], ['إجازة', total('leave')], ['مرات التأخير', total('late')], ['مرات المغادرة', total('early')]]) +
        '<div class="card"><h3>دوام العاملين — ' + esc(period) + '</h3>' + (people.length ? U.table(head, data.map(function (r) { return r.map(esc); })) : '<p class="save-state">لم يُسجَّل دوام في هذه الفترة.</p>') + '</div>';
      box.querySelector('form').onsubmit = function (e) {
        e.preventDefault(); var f = e.target; if (!f.from.value || !f.to.value) return;
        location.hash = url({ view: 'report', from: f.from.value, to: f.to.value });
      };
      wireExports(box, { title: 'تقرير دوام العاملين — ' + period, head: head, rows: data, info: [period], file: 'تقرير دوام العاملين ' + from + ' ' + to, land: true });
    });
  }
})();
