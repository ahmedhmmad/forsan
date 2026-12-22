// شؤون الطلاب: «اليوم» و«كشف الشهر» و«التقارير». الحفظ كله عبر attendance_save: تُرسل العلامات التي غيّرها المستخدم فقط، والباقي يُسجَّل حاضرًا إن لم يكن له سجل.
(function () {
  var F = FG, esc = F.esc, n = F.n, U = F.AFF, sb = function () { return F.S.sb; };
  var MARKS = ['present', 'absent', 'excused'], lastSection = '';
  var ORDER = { absent: 0, excused: 1, leave: 2, suspension: 3, present: 4 };

  function save(sec, days) { return sb().rpc('attendance_save', { p_section: sec, p_days: days }).then(U.ok); }
  function base(mark, leave) { return mark || (leave ? 'absent' : 'present'); }   // ما يسجّله الخادم لمن لم تُحدَّد علامته

  // ---------- اليوم ----------
  U.todayTab = function (box, q) {
    var today = U.today(), day = U.isDay(q.day) && q.day <= today ? q.day : today;
    if (q.section && F.S.data.secById[q.section]) return rollView(box, day, q.section);
    var write = U.canWrite(), isToday = day === today;
    return Promise.all([
      U.all(function () { return sb().from('attendance_view').select('student_id,section_id,status,note,leave_reason').eq('day', day).order('student_id'); }),
      U.all(function () { return sb().from('student_permits').select('*').eq('day', day).order('created_at').order('id'); }),
      write && isToday ? F.MSG.told(day) : {},
    ]).then(function (r) {
      var rows = r[0], told = r[2], secs = U.sections(), by = {}, cnt = {};
      rows.forEach(function (x) { (by[x.section_id] = by[x.section_id] || []).push(x); cnt[x.status] = (cnt[x.status] || 0) + 1; });
      var done = secs.filter(function (s) { return by[s.id]; }).length;
      var gone = rows.filter(function (x) { return x.status !== 'present'; }).sort(function (a, b) { return ORDER[a.status] - ORDER[b.status] || U.bySection(U.student(a.student_id), U.student(b.student_id)); });
      var absent = gone.filter(function (x) { return x.status === 'absent'; }), fresh = absent.filter(function (x) { return !told[x.student_id] && U.student(x.student_id).status === 'نشط'; });
      box.innerHTML = '<div class="filters">' + dayField(day, today) + '<div class="actions">' + (gone.length ? '<button type="button" class="btn" data-print>طباعة الغياب</button>' : '') +
          (write && isToday && fresh.length ? '<button type="button" class="btn primary" data-notify>إبلاغ أولياء أمور الغائبين (' + fresh.length + ')</button>' : '') + '</div></div>' + offNote(day) +
        U.stats([['الشعب المسجَّلة', done + ' من ' + secs.length, done < secs.length ? 'amber' : 'green'], ['حاضر', cnt.present || 0], ['غائب', cnt.absent || 0, cnt.absent ? 'red' : ''], ['مأذون أو مجاز', (cnt.excused || 0) + (cnt.leave || 0) + (cnt.suspension || 0)], ['أذونات تأخير ومغادرة', r[1].length]]) +
        '<div class="card"><h3>الشعب <small>' + (write ? 'اختر الشعبة لتسجيل حضورها أو تعديله' : 'اختر الشعبة لعرض حضورها') + '</small></h3><div class="af-secs">' + secs.map(function (s) {
          var l = by[s.id], a = l ? l.filter(function (x) { return x.status === 'absent'; }).length : 0;
          return '<a class="af-sec' + (l ? '' : ' none') + '" href="#/affairs?tab=today&day=' + day + '&section=' + encodeURIComponent(s.id) + '"><b>' + esc(s.name) + '</b>' +
            (l ? '<span class="tag ' + (a ? 'red' : 'green') + '">' + (a ? F.plural(a, 'غائب واحد', 'غائبان', 'غائبين', 'غائبًا') : 'لا غياب') + '</span>' : '<span class="tag amber">لم تُسجَّل</span>') + '</a>';
        }).join('') + '</div></div>' +
        '<div class="card"><h3>من لم يحضر (' + gone.length + ')</h3>' + (gone.length ? U.table(['الطالب', 'الشعبة', 'الحالة', 'ملاحظة', 'ولي الأمر'].concat(write && isToday ? ['الإبلاغ'] : []), gone.map(function (x) {
          var s = U.student(x.student_id), sec = F.S.data.secById[x.section_id];
          return [U.link(x.student_id), esc(sec ? sec.name : ''), U.stTag(x.status), esc(x.note || x.leave_reason), F.phoneCell(s.phone)].concat(!(write && isToday) ? [] : [
            x.status !== 'absent' ? '' : (told[x.student_id] ? F.MSG.tag(told[x.student_id]) + ' ' : '') + ((!told[x.student_id] || told[x.student_id] === 'opened') && s.status === 'نشط' ? '<button type="button" class="btn sm" data-one="' + esc(x.student_id) + '">إبلاغ</button>' : '')]);
        })) : '<p class="save-state">' + (rows.length ? 'لا غياب في الشعب المسجَّلة.' : 'لم يُسجَّل حضور هذا اليوم بعد.') + '</p>') + '</div>' +
        '<div class="card"><h3>أذونات اليوم (' + r[1].length + ') <a class="btn sm" href="#/affairs?tab=permits">كل الأذونات</a></h3>' + (r[1].length ? U.table(['الطالب', 'الشعبة', 'النوع', 'الوصول', 'المغادرة', 'السبب'], r[1].map(function (p) {
          return [U.link(p.student_id), esc(U.student(p.student_id).section), U.PERMITS[p.kind], U.time(p.arrive_time), U.time(p.leave_time), esc(p.reason)];
        })) : '<p class="save-state">لا أذونات في هذا اليوم.</p>') + '</div>';
      wireDay(box, function (d) { F.go('affairs', { tab: 'today', day: d }); });
      var p = box.querySelector('[data-print]'), all = box.querySelector('[data-notify]');
      if (p) p.onclick = function () {
        U.printTable('كشف غياب الطلاب', ['م', 'اسم الطالب', 'الشعبة', 'الحالة', 'ملاحظة'], gone.map(function (x, i) { var sec = F.S.data.secById[x.section_id]; return [i + 1, U.student(x.student_id).name, sec ? sec.name : '', U.ST[x.status].t, x.note || x.leave_reason]; }),
          { info: [U.fullDay(day), 'الشعب المسجَّلة: ' + done + ' من ' + secs.length], file: 'غياب ' + day });
      };
      if (all) all.onclick = function () { F.MSG.absence(day, fresh.map(function (x) { return x.student_id; }), U.reload); };
      box.querySelectorAll('[data-one]').forEach(function (b) { b.onclick = function () { F.MSG.absence(day, [b.dataset.one], U.reload); }; });
    });
  };
  function step(day, k) { do { day = U.addDays(day, k); } while (U.isOff(day)); return day; }   // تخطّي العطلة الأسبوعية
  function dayField(day, today) {
    return '<div class="af-day"><button type="button" class="btn" data-go="' + step(day, -1) + '" aria-label="اليوم السابق">السابق</button><label class="field"><span>' + esc(U.dayName(day)) + (day === today ? ' (اليوم)' : '') + '</span><input type="date" data-day value="' + day + '" max="' + today + '"></label>' +
      '<button type="button" class="btn" data-go="' + step(day, 1) + '" aria-label="اليوم التالي"' + (step(day, 1) > today ? ' disabled' : '') + '>التالي</button>' + (day === today ? '' : '<button type="button" class="btn" data-go="' + today + '">اليوم</button>') + '</div>';
  }
  function wireDay(box, go) {
    box.querySelectorAll('[data-go]').forEach(function (b) { b.onclick = function () { go(b.dataset.go); }; });
    var inp = box.querySelector('[data-day]'), old = inp.value;
    inp.onchange = function () { if (!U.isDay(inp.value) || inp.value > U.today()) { inp.value = old; return; } go(inp.value); };
  }
  function offNote(day) { return U.isOff(day) ? '<div class="alert"><span>' + esc(U.dayName(day)) + ' عطلة أسبوعية في المركز. سجّل الحضور فيه إن كان يوم دوام بديلًا.</span></div>' : ''; }

  // ---------- كشف شعبة في يوم: مع الملاحظات ----------
  function rollView(box, day, sec) {
    var roll = U.roll(sec), write = U.canWrite(), section = F.S.data.secById[sec]; lastSection = sec;
    return Promise.all([
      U.all(function () { return sb().from('attendance_view').select('student_id,section_id,mark,status,note,leave_reason,recorded_by').eq('day', day).order('student_id'); }),
      U.leaves(day, day),
      U.all(function () { return sb().from('student_permits').select('student_id,kind,arrive_time,leave_time').eq('day', day).order('id'); }),
    ]).then(function (r) {
      var saved = {}, cur = {}, leave = {}, permits = {}, mine = r[0].filter(function (x) { return x.section_id === sec; }), recorded = mine.length > 0;
      r[0].forEach(function (x) { saved[x.student_id] = x; });
      r[2].forEach(function (p) { permits[p.student_id] = (permits[p.student_id] || '') + ' <span class="tag amber">' + U.PERMITS[p.kind] + ' ' + U.time(p.kind === 'late' ? p.arrive_time : p.leave_time) + '</span>'; });
      roll.forEach(function (s) { leave[s.id] = U.leaveOn(r[1], s.id, day); var x = saved[s.id]; cur[s.id] = { mark: start(s.id), note: x ? x.note : '' }; });
      // اليوم المسجَّل: من لا سجل له فيه (التحق بعده) يبقى بلا علامة حتى يختارها المستخدم
      function start(id) { var x = saved[id]; return x ? x.mark : recorded ? null : base(null, leave[id]); }
      var others = mine.filter(function (x) { return !cur[x.student_id]; });   // سُجّلوا في هذه الشعبة ثم نُقلوا أو أُوقفوا
      function changed() {
        return roll.filter(function (s) { var x = saved[s.id], c = cur[s.id]; return c.mark !== start(s.id) || (c.mark && c.mark !== 'present' && c.note.trim() !== (x ? x.note : '')); });
      }
      var day0 = '#/affairs?tab=today&day=' + day, waiting = U.sections().filter(function (s) { return s.id !== sec && !r[0].some(function (x) { return x.section_id === s.id; }); });
      box.innerHTML = '<div class="filters">' + dayField(day, U.today()) + '<label class="field grow"><span>الشعبة</span><select data-sec>' + U.sections().map(function (s) { return U.opt(s.id, s.name, sec); }).join('') + '</select></label><div class="actions"><a class="btn" href="' + day0 + '">كل الشعب</a></div></div>' + offNote(day) +
        '<div class="card"><h3><span>' + esc(section.name) + ' — ' + esc(U.fullDay(day)) + '</span>' + (recorded ? '<small>سجّلها: ' + esc(mine[0].recorded_by || '—') + '</small>' : '<span class="tag amber">لم تُسجَّل</span>') + '</h3>' +
        (!roll.length ? '<p class="save-state">لا طلاب نشطين في هذه الشعبة.</p>' : '<p class="save-state">' + (write ? (recorded ? 'غيّر ما يلزم ثم احفظ.' : 'كل الطلاب حاضرون ما لم تغيّر علامتهم. غيّر علامة الغائب ثم احفظ.') + (day < U.today() ? ' من لم يكن ملتحقًا بالشعبة في هذا اليوم اتركه بلا سجل من كشف الشهر.' : '') : recorded ? '' : 'لم يُسجَّل حضور هذه الشعبة في هذا اليوم.') + '</p>' +
          (write || recorded ? '<div class="af-roll">' + roll.map(row).join('') + '</div>' : '')) +
        (others.length ? '<p class="save-state">سُجّلوا في هذه الشعبة في هذا اليوم ولم يعودوا فيها: ' + others.map(function (x) { return U.link(x.student_id) + ' (' + U.ST[x.status].t + ')'; }).join('، ') + '</p>' : '') +
        (write && roll.length ? '<div class="af-bar"><button type="button" class="btn primary" data-save></button><span class="save-state" data-count role="status"></span>' + (recorded && F.S.role === 'superadmin' ? '<button type="button" class="btn danger" data-clear>إلغاء تسجيل هذا اليوم</button>' : '') + '</div>' : '') + '</div>';
      function row(s, i) {
        var c = cur[s.id], l = leave[s.id], x = saved[s.id];
        var state = l ? ' <span class="tag gray" title="' + esc(l.reason) + '">' + U.LEAVES[l.kind] + ' حتى ' + F.fmtDate(l.to_day) + '</span>' : '';
        if (!write) return '<div class="af-row"><span class="num">' + (i + 1) + '</span><div>' + U.link(s.id) + state + (permits[s.id] || '') + '</div><div>' + (x ? U.stTag(x.status) : '—') + '</div><div>' + esc(c.note) + '</div></div>';
        return '<div class="af-row" data-row="' + esc(s.id) + '"><span class="num">' + (i + 1) + '</span><div>' + U.link(s.id) + state + (permits[s.id] || '') + '</div>' +
          '<div class="af-marks" role="radiogroup" aria-label="حضور ' + esc(s.name) + '">' + MARKS.map(function (m) { return '<label><input type="radio" name="m-' + esc(s.id) + '" value="' + m + '"' + (c.mark === m ? ' checked' : '') + '><span class="st-' + m + '">' + U.ST[m === 'absent' && l ? l.kind : m].t + '</span></label>'; }).join('') + '</div>' +
          '<input type="text" class="af-note" value="' + esc(c.note) + '" maxlength="300" placeholder="ملاحظة أو سبب" aria-label="ملاحظة ' + esc(s.name) + '"' + (c.mark && c.mark !== 'present' ? '' : ' hidden') + '></div>';
      }
      function go(q) { if (U.leave()) F.go('affairs', Object.assign({ tab: 'today', day: day, section: sec }, q)); else box.querySelector('[data-day]').value = day; }
      wireDay(box, function (d) { go({ day: d }); });
      var pick = box.querySelector('[data-sec]'); pick.value = sec;
      pick.onchange = function () { if (!U.leave()) { pick.value = sec; return; } F.go('affairs', { tab: 'today', day: day, section: pick.value }); };
      if (!write || !roll.length) return;
      var btn = box.querySelector('[data-save]'), count = box.querySelector('[data-count]');
      function refresh() {
        var c = { present: 0, absent: 0, excused: 0, leave: 0, suspension: 0, none: 0 }, ch = changed().length;
        roll.forEach(function (s) { c[cur[s.id].mark ? U.effective(cur[s.id].mark, leave[s.id]) : 'none']++; });
        btn.textContent = recorded ? 'حفظ التعديلات' : 'تسجيل حضور الشعبة'; btn.disabled = recorded && !ch;
        count.textContent = 'حاضر ' + c.present + ' · غائب ' + c.absent + ' · مأذون ' + c.excused + (c.leave + c.suspension ? ' · في إجازة أو فصل ' + (c.leave + c.suspension) : '') + (c.none ? ' · بلا علامة ' + c.none : '') + (ch ? ' — تعديلات لم تُحفظ' : '');
      }
      box.dirty = function () { return changed().length > 0; };
      box.querySelectorAll('[data-row]').forEach(function (el) {
        var id = el.dataset.row, note = el.querySelector('.af-note');
        el.querySelectorAll('[type=radio]').forEach(function (b) { b.onchange = function () { cur[id].mark = b.value; note.hidden = b.value === 'present'; refresh(); }; });
        note.oninput = function () { cur[id].note = note.value; refresh(); };
      });
      btn.onclick = function () {
        var marks = changed().map(function (s) { var c = cur[s.id], x = saved[s.id], m = { id: s.id, status: c.mark }; if (c.mark !== 'present' && c.note.trim() !== (x ? x.note : '')) m.note = c.note.trim(); return m; });
        btn.disabled = true; btn.textContent = 'جارٍ الحفظ…'; box.inert = true;   // ما يُغيَّر أثناء الحفظ لن يكون فيه، فيُقفل الكشف
        save(sec, [{ day: day, marks: marks, roll: recorded ? [] : roll.map(function (s) { return s.id; }) }]).then(function () {
          if (!box.isConnected) return U.say('حُفظ حضور ' + section.name + ' ليوم ' + U.fullDay(day) + '.');   // انتقل المستخدم إلى شاشة أخرى: لا تُمس
          U.dirty = null; var next = waiting[0];
          U.after('حُفظ حضور ' + section.name + ' ليوم ' + U.fullDay(day) + '.' + (next ? ' لم تُسجَّل بعد: ' + waiting.length + ' من الشعب.' : ' كل الشعب مسجَّلة.'), next ? ['الشعبة التالية: ' + next.name, day0 + '&section=' + encodeURIComponent(next.id)] : ['كل الشعب', day0]);
        }).catch(function (e) { box.inert = false; refresh(); U.say('لم يُحفظ حضور ' + section.name + ' ليوم ' + U.fullDay(day) + ': ' + U.message(e), true); });
      };
      var clear = box.querySelector('[data-clear]');
      if (clear) clear.onclick = function () {
        if (!confirm('سيُحذف حضور ' + section.name + ' كله ليوم ' + U.fullDay(day) + '، وعدد سجلاته ' + mine.length + '. لا يمكن التراجع. هل تريد المتابعة؟')) return;
        sb().rpc('attendance_clear', { p_section: sec, p_day: day }).then(U.ok).then(function () { U.dirty = null; U.after('أُلغي تسجيل ' + section.name + ' ليوم ' + U.fullDay(day) + '.'); }).catch(U.fail);
      };
      refresh();
    });
  }

  // ---------- كشف الشهر: طلاب × أيام، لنقل الكشوف الورقية ----------
  U.monthTab = function (box, q) {
    var months = U.months(), secs = U.sections(), write = U.canWrite(), today = U.today();
    if (!secs.length) { box.innerHTML = '<div class="card empty">لا شعب فيها طلاب نشطون.</div>'; return; }
    var sec = [q.section, lastSection].find(function (x) { return secs.some(function (s) { return s.id === x; }); }) || secs[0].id, ym = months.indexOf(q.month) > -1 ? q.month : months[0], off = q.off === '1';
    lastSection = sec;
    // الموقوف حاليًا يظهر لأن له أيامًا قبل إيقافه قد تكون في الكشف الورقي، لكن لا يُسجَّل تلقائيًا
    var section = F.S.data.secById[sec], active = {}, roll = U.roll(sec).concat(F.S.data.students.filter(function (s) { return s.sectionId === sec && s.status === 'موقوف'; }).sort(U.bySection)), ids = {}, from = ym + '-01', to = U.monthDays(ym).slice(-1)[0];
    roll.forEach(function (s) { ids[s.id] = 1; if (s.status === 'نشط') active[s.id] = 1; });
    return Promise.all([
      U.all(function () { return sb().from('attendance_view').select('student_id,day,section_id,mark,status,note').gte('day', from).lte('day', to).eq('section_id', sec).order('day').order('student_id'); }),
      roll.length ? U.all(function () { return sb().from('attendance_view').select('student_id,day,section_id,mark,status,note').gte('day', from).lte('day', to).neq('section_id', sec).in('student_id', Object.keys(ids)).order('day').order('student_id'); }) : [],
      U.leaves(from, to),
    ]).then(function (r) {
      var saved = {}, recorded = {}, edit = {}, gone = {};   // edit[day] = { id: mark أو none }، ووجوده يعني أن اليوم سيُسجَّل عند الحفظ
      r[0].forEach(function (x) { recorded[x.day] = true; if (!ids[x.student_id]) gone[x.student_id] = 1; });
      r[0].concat(r[1]).forEach(function (x) { (saved[x.day] = saved[x.day] || {})[x.student_id] = x; });
      var days = U.monthDays(ym).filter(function (d) { return d <= today && (off || recorded[d] || !U.isOff(d)); });
      var people = roll.concat(Object.keys(gone).map(U.student).sort(U.bySection));   // من نُقل أو أُوقف: سجله للقراءة في آخر الكشف
      var leaveAt = {}; days.forEach(function (d) { leaveAt[d] = {}; r[2].forEach(function (l) { if (d >= l.from_day && d <= l.to_day && (!leaveAt[d][l.student_id] || l.kind === 'suspension')) leaveAt[d][l.student_id] = l; }); });
      function sv(d, id) { return (saved[d] || {})[id]; }
      function markOf(d, id) {   // null: لا سجل ولن يُسجَّل
        if (edit[d] && edit[d][id]) return edit[d][id] === 'none' ? null : edit[d][id];
        var x = sv(d, id); if (x) return x.mark;
        return edit[d] && auto(d, id) !== 'none' ? auto(d, id) : null;
      }
      // ما يُسجَّل لمن لا سجل له إن لم يُلمس: اليوم المسجَّل من قبل لا يُضاف إليه أحد تلقائيًا
      function auto(d, id) { return recorded[d] || !active[id] ? 'none' : base(null, leaveAt[d][id]); }
      function statusOf(d, id) { var x = sv(d, id), m = markOf(d, id); return !m ? null : x && x.mark === m ? x.status : U.effective(m, leaveAt[d][id]); }
      function isNew(d, id) { return !!(edit[d] && (edit[d][id] || (!sv(d, id) && auto(d, id) !== 'none'))); }
      function cycle(d, id, want) {
        var l = leaveAt[d][id], x = sv(d, id), was = x ? x.mark : auto(d, id), cur = edit[d] && edit[d][id] || was;
        var next = want || (l ? { absent: 'present', excused: 'present', present: 'none', none: 'absent' } : { present: 'absent', absent: 'excused', excused: 'none', none: 'present' })[cur];
        edit[d] = edit[d] || {};
        if (next === was) delete edit[d][id]; else edit[d][id] = next;
        if (recorded[d] && !Object.keys(edit[d]).length) delete edit[d];
      }
      box.dirty = function () { return Object.keys(edit).length > 0; };

      box.innerHTML = '<div class="filters"><label class="field grow"><span>الشعبة</span><select data-sec>' + secs.map(function (s) { return U.opt(s.id, s.name, sec); }).join('') + '</select></label><label class="field"><span>الشهر</span><select data-month>' + months.map(function (m) { return U.opt(m, U.monthName(m), ym); }).join('') + '</select></label>' +
        '<label class="af-check"><input type="checkbox" data-off' + (off ? ' checked' : '') + '> إظهار الخميس والجمعة</label><div class="actions"><button type="button" class="btn" data-print>طباعة الكشف</button></div></div>' +
        '<div class="af-key">' + Object.keys(U.ST).map(function (k) { return '<span><i class="af-c st-' + k + '">' + U.ST[k].m + '</i> ' + U.ST[k].t + '</span>'; }).join('') + '</div>' +
        (write ? '<p class="save-state">اليوم الفارغ لم يُسجَّل بعد. انقر خانة الطالب الغائب فيُسجَّل اليوم كله ويُعدّ الباقون حاضرين، وكل نقرة تبدّل العلامة: غائب، مأذون، بلا سجل، حاضر. إن لم يغب أحد فانقر رقم اليوم. اترك «بلا سجل» لمن لم يكن ملتحقًا بالشعبة في ذلك اليوم. من لوحة المفاتيح: الأسهم للتنقل، والحروف ح غ م، وDelete لإزالة السجل. ثم احفظ مرة واحدة.</p>' : '') +
        (days.length && people.length ? '<div class="table-wrap af-sheetwrap"><table class="af-month"><thead><tr><th class="i">م</th><th class="nm">الطالب</th>' + days.map(function (d) { return '<th data-h="' + d + '"></th>'; }).join('') + '<th title="أيام الغياب">غ</th><th title="أيام الإذن">م</th></tr></thead><tbody>' +
          people.map(function (s, i) {
            return '<tr data-r="' + esc(s.id) + '"' + (ids[s.id] ? '' : ' class="old"') + '><td class="i">' + (i + 1) + '</td><td class="nm">' + U.link(s.id) + (active[s.id] ? '' : ' <span class="tag gray">' + (s.status === 'نشط' ? 'نُقل' : esc(s.status || 'سابق')) + '</span>') + '</td>' + days.map(function (d) {
              return '<td>' + (write && ids[s.id] && (active[s.id] || d < today) ? '<button type="button" class="af-c" tabindex="-1" data-s="' + esc(s.id) + '" data-d="' + d + '"></button>' : '<i class="af-c" data-s="' + esc(s.id) + '" data-d="' + d + '"></i>') + '</td>';
            }).join('') + '<td class="sum" data-t="absent"></td><td class="sum" data-t="excused"></td></tr>';
          }).join('') + '</tbody><tfoot><tr><td></td><td class="nm">عدد الغائبين</td>' + days.map(function (d) { return '<td data-f="' + d + '"></td>'; }).join('') + '<td data-ft></td><td></td></tr></tfoot></table></div>' : '<div class="card empty">' + (people.length ? 'لم يبدأ دوام هذا الشهر بعد.' : 'لا طلاب نشطين في هذه الشعبة.') + '</div>') +
        (write ? '<div class="af-bar"><button type="button" class="btn primary" data-save disabled>حفظ</button><button type="button" class="btn" data-undo hidden>تراجع عن التعديلات</button><span class="save-state" data-count role="status"></span></div>' : '');
      var cells = {}; box.querySelectorAll('[data-d]').forEach(function (c) { cells[c.dataset.d + '|' + c.dataset.s] = c; });
      function paint(d) {
        var absent = 0;
        people.forEach(function (s) {
          var c = cells[d + '|' + s.id], st = statusOf(d, s.id), x = sv(d, s.id); if (!c) return;
          c.className = 'af-c' + (st ? ' st-' + st : '') + (isNew(d, s.id) ? ' new' : ''); c.textContent = st ? U.ST[st].m : edit[d] && edit[d][s.id] ? '–' : '';
          c.title = x && x.note ? x.note : ''; c.setAttribute('aria-label', s.name + '، ' + U.fullDay(d) + '، ' + (st ? U.ST[st].t : 'بلا سجل'));
          if (st === 'absent') absent++;
        });
        var h = box.querySelector('[data-h="' + d + '"]'), num = '<small>' + esc(U.dayName(d).replace(/^ال/, '')) + '</small><b class="num">' + Number(d.slice(8)) + '</b>';
        h.className = recorded[d] ? 'rec' : edit[d] ? 'new' : 'none';
        h.innerHTML = recorded[d] ? '<a href="#/affairs?tab=today&day=' + d + '&section=' + encodeURIComponent(sec) + '" title="فتح كشف اليوم والملاحظات">' + num + '</a>' : write ? '<button type="button" data-day="' + d + '" title="' + (edit[d] ? 'إلغاء تسجيل اليوم' : 'تسجيل اليوم: الكل حاضر') + '" aria-pressed="' + !!edit[d] + '">' + num + '</button>' : num;
        box.querySelector('[data-f="' + d + '"]').textContent = recorded[d] || edit[d] ? absent : '';
      }
      function totals() {
        var all = 0;
        box.querySelectorAll('[data-r]').forEach(function (tr) {
          var c = { absent: 0, excused: 0 }; days.forEach(function (d) { var st = statusOf(d, tr.dataset.r); if (st in c) c[st]++; });
          all += c.absent; tr.querySelectorAll('[data-t]').forEach(function (t) { t.textContent = c[t.dataset.t] || ''; });
        });
        var ft = box.querySelector('[data-ft]'); if (ft) ft.textContent = all;
        if (!write) return;
        var k = Object.keys(edit).length, btn = box.querySelector('[data-save]');
        btn.disabled = !k; btn.textContent = k ? 'حفظ ' + F.plural(k, 'يوم واحد', 'يومين', 'أيام', 'يومًا') : 'حفظ'; box.querySelector('[data-undo]').hidden = !k;
        box.querySelector('[data-count]').textContent = k ? 'تعديلات لم تُحفظ' : '';
      }
      days.forEach(paint); totals();
      var pick = box.querySelector('[data-sec]'), mon = box.querySelector('[data-month]'), chk = box.querySelector('[data-off]');
      function go() {
        if (!U.leave()) { pick.value = sec; mon.value = ym; chk.checked = off; return; }
        F.go('affairs', Object.assign({ tab: 'month', section: pick.value, month: mon.value }, chk.checked ? { off: '1' } : {}));
      }
      pick.onchange = mon.onchange = chk.onchange = go;
      box.querySelector('[data-print]').onclick = function () {
        if (box.dirty()) { alert('احفظ التعديلات أولًا ثم اطبع الكشف.'); return; }
        U.printTable('كشف الحضور والغياب', ['م', 'اسم الطالب'].concat(days.map(function (d) { return Number(d.slice(8)); }), ['غ', 'م']), people.map(function (s, i) {
          var c = { absent: 0, excused: 0 };
          return [i + 1, s.name].concat(days.map(function (d) { var st = statusOf(d, s.id); if (st in c) c[st]++; return st ? U.ST[st].m : ''; }), [c.absent, c.excused]);
        }), { land: true, cls: 'af-monthprint', info: [section.name, U.monthName(ym), 'ح حاضر، غ غائب، م مأذون، إ إجازة، ف فصل مؤقت'], file: 'كشف ' + section.name + ' ' + ym });
      };
      if (!write || !days.length || !roll.length) return;

      var table = box.querySelector('.af-month'), focus = cells[days[0] + '|' + roll[0].id]; focus.tabIndex = 0;
      function setFocus(c) { focus.tabIndex = -1; focus = c; c.tabIndex = 0; }
      function change(c, want) { cycle(c.dataset.d, c.dataset.s, want); paint(c.dataset.d); totals(); }
      table.onclick = function (e) {
        var c = e.target.closest('button.af-c'), h = e.target.closest('button[data-day]');
        if (c) { setFocus(c); change(c); }
        if (h) {
          var d = h.dataset.day;
          if (!edit[d]) edit[d] = {}; else if (!Object.keys(edit[d]).length || confirm('سيُترك ما أدخلته في يوم ' + U.fullDay(d) + '. هل تريد المتابعة؟')) delete edit[d];
          paint(d); totals(); var again = box.querySelector('button[data-day="' + d + '"]'); if (again) again.focus();
        }
      };
      table.onkeydown = function (e) {
        var c = e.target.closest('button.af-c'); if (!c || e.ctrlKey || e.metaKey || e.altKey) return;
        var i = days.indexOf(c.dataset.d), j = roll.findIndex(function (s) { return s.id === c.dataset.s; }), want = { KeyP: 'present', KeyY: 'absent', KeyL: 'excused', Delete: 'none', Backspace: 'none' }[e.code];   // مواضع ح غ م في لوحة المفاتيح العربية
        if (want) { e.preventDefault(); change(c, want); return; }
        var to = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!to) return;
        e.preventDefault(); var t = days[i + to[0]] && roll[j + to[1]] && cells[days[i + to[0]] + '|' + roll[j + to[1]].id]; if (t && t.tagName === 'BUTTON') { setFocus(t); t.focus(); }
      };
      box.querySelector('[data-undo]').onclick = function () { var list = Object.keys(edit); edit = {}; list.forEach(paint); totals(); };
      var btn = box.querySelector('[data-save]');
      btn.onclick = function () {
        var list = Object.keys(edit).sort(), odd = list.filter(function (d) { return !recorded[d] && U.isOff(d); });
        if (odd.length && !confirm('ستسجّل حضورًا في عطلة أسبوعية: ' + odd.map(U.fullDay).join('، ') + '. هل تريد المتابعة؟')) return;
        btn.disabled = true; btn.textContent = 'جارٍ الحفظ…'; box.inert = true;
        save(sec, list.map(function (d) {
          return { day: d, marks: Object.keys(edit[d]).map(function (id) { return { id: id, status: edit[d][id] }; }), roll: recorded[d] ? [] : Object.keys(active).filter(function (id) { return edit[d][id] !== 'none'; }) };
        })).then(function () {
          if (!box.isConnected) return U.say('حُفظ حضور ' + section.name + '.');
          U.dirty = null; U.after('حُفظ حضور ' + section.name + ' في ' + F.plural(list.length, 'يوم واحد', 'يومين', 'أيام', 'يومًا') + '.');
        }).catch(function (e) { box.inert = false; totals(); U.say('لم يُحفظ حضور ' + section.name + ': ' + U.message(e), true); });
      };
    });
  };

  // ---------- التقارير: نسب الفترة وتكرار الغياب ----------
  U.summaryTab = function (box, q) {
    var today = U.today(), from = U.isDay(q.from) ? q.from : today.slice(0, 8) + '01', to = U.isDay(q.to) ? q.to : today, sec = F.S.data.secById[q.section] ? q.section : '', min = Math.max(1, parseInt(q.min, 10) || 3);
    if (from > to) { var x = from; from = to; to = x; }
    return Promise.all([
      U.all(function () { return sb().rpc('attendance_summary', { p_from: from, p_to: to }).order('student_id'); }),
      U.canWrite() ? F.MSG.lastRepeat() : {},
    ]).then(function (r) {
      var rows = r[0], last = r[1], week = U.addDays(today, -6);
      rows.forEach(function (r) { r.s = U.student(r.student_id); });
      var secs = U.sections().filter(function (s) { return !sec || s.id === sec; }).map(function (s) {
        var t = { s: s, kids: U.roll(s.id).length, present: 0, absent: 0, excused: 0, leave: 0 };
        rows.forEach(function (r) { if (r.s.sectionId === s.id && r.s.status === 'نشط') { t.present += r.present; t.absent += r.absent; t.excused += r.excused; t.leave += r.leave + r.suspension; } });
        return t;
      }).filter(function (t) { return t.present + t.absent + t.excused + t.leave; });
      var many = rows.filter(function (r) { return r.absent >= min && r.s.status === 'نشط' && r.s.sectionId && (!sec || r.s.sectionId === sec); }).sort(function (a, b) { return b.absent - a.absent || U.bySection(a.s, b.s); });
      var due = many.filter(function (r) { return !last[r.student_id] || last[r.student_id] < week; });   // لا يُعاد إبلاغ من أُبلغ هذا الأسبوع
      var sum = secs.reduce(function (a, t) { a.p += t.present; a.a += t.absent; return a; }, { p: 0, a: 0 }), period = 'من ' + F.fmtDate(from) + ' إلى ' + F.fmtDate(to), info = [period].concat(sec ? [F.S.data.secById[sec].name] : []);
      box.innerHTML = '<form class="filters"><label class="field"><span>من</span><input type="date" name="from" value="' + from + '" max="' + today + '" required></label><label class="field"><span>إلى</span><input type="date" name="to" value="' + to + '" max="' + today + '" required></label>' +
          '<label class="field"><span>الشعبة</span><select name="section">' + U.sectionOpts(sec) + '</select></label><label class="field"><span>تكرار الغياب من (أيام)</span><input type="number" name="min" min="1" max="200" value="' + min + '" required></label><div class="actions"><button class="btn primary">عرض</button></div></form>' +
        U.stats([['نسبة الحضور', U.pct(sum.p, sum.a)], ['أيام غياب الطلاب', sum.a], ['طلاب تكرر غيابهم', many.length, many.length ? 'red' : '']]) +
        '<div class="card"><h3>تكرار الغياب (' + many.length + ')<span class="actions">' + (many.length ? '<button type="button" class="btn sm" data-p="many">طباعة</button><button type="button" class="btn sm" data-x="many">Excel</button>' + (U.canWrite() && min >= 2 && due.length ? '<button type="button" class="btn sm primary" data-notify>إبلاغ أولياء الأمور (' + due.length + ')</button>' : '') : '') + '</span></h3>' +
          (many.length ? U.table(['الطالب', 'الشعبة', 'أيام الغياب', 'أطول غياب متصل', 'التواريخ', 'ولي الأمر'].concat(U.canWrite() ? ['آخر إبلاغ بالتكرار'] : []), many.map(function (r) { return [U.link(r.student_id), esc(r.s.section), n(r.absent), n(r.longest), '<span class="af-dates">' + dates(r) + '</span>', F.phoneCell(r.s.phone)].concat(U.canWrite() ? [last[r.student_id] ? F.fmtDate(last[r.student_id]) : ''] : []); })) + (due.length < many.length ? '<p class="save-state">من أُبلغ خلال آخر 7 أيام لا يُعاد إبلاغه من هذا الزر.</p>' : '') : '<p class="save-state">لا طالب بلغ غيابه ' + min + ' في هذه الفترة.</p>') + '</div>' +
        '<div class="card"><h3>حضور الشعب<span class="actions">' + (secs.length ? '<button type="button" class="btn sm" data-p="secs">طباعة</button><button type="button" class="btn sm" data-x="secs">Excel</button>' : '') + '</span></h3>' +
          (secs.length ? U.table(['الشعبة', 'الطلاب', 'نسبة الحضور', 'غياب', 'مأذون', 'إجازة وفصل'], secs.map(function (t) { return [esc(t.s.name), n(t.kids), pctBar(t.present, t.absent), n(t.absent), n(t.excused), n(t.leave)]; })) : '<p class="save-state">لم يُسجَّل حضور في هذه الفترة.</p>') +
          '<p class="save-state">النسبة من الأيام المسجَّلة فقط، والمأذون والمجاز خارجها. الطلاب محسوبون على شعبهم الحالية.</p></div>';
      function dates(r) { return (r.absent_days || []).map(function (d) { return d.slice(8) + '/' + d.slice(5, 7); }).join('، '); }
      var T = {
        many: ['تكرار غياب الطلاب', ['اسم الطالب', 'الشعبة', 'أيام الغياب', 'أطول غياب متصل', 'التواريخ'], many.map(function (r) { return [r.s.name, r.s.section, r.absent, r.longest, dates(r)]; })],
        secs: ['حضور الشعب', ['الشعبة', 'الطلاب', 'نسبة الحضور', 'غياب', 'مأذون', 'إجازة وفصل'], secs.map(function (t) { return [t.s.name, t.kids, U.pct(t.present, t.absent), t.absent, t.excused, t.leave]; })],
      };
      box.querySelectorAll('[data-p]').forEach(function (b) { b.onclick = function () { var t = T[b.dataset.p]; U.printTable(t[0], ['م'].concat(t[1]), t[2].map(function (r, i) { return [i + 1].concat(r); }), { info: info, file: t[0] + ' ' + from + ' ' + to }); }; });
      box.querySelectorAll('[data-x]').forEach(function (b) { b.onclick = function () { var t = T[b.dataset.x]; b.disabled = true; F.exportXlsx(t[0].replace(/ /g, '-'), t[0] + ' ' + period.replace(/\//g, '-'), [t[1]].concat(t[2])).then(function () { b.disabled = false; }); }; });
      var nb = box.querySelector('[data-notify]');
      if (nb) nb.onclick = function () { F.MSG.repeat({ from: from, to: to, min: min, rows: due.map(function (r) { return { id: r.student_id, absent: r.absent }; }) }, U.reload); };
      box.querySelector('form').onsubmit = function (e) {
        e.preventDefault(); var f = e.target; if (!f.from.value || !f.to.value) return;
        F.go('affairs', Object.assign({ tab: 'summary', from: f.from.value, to: f.to.value, min: f.min.value || 3 }, f.section.value ? { section: f.section.value } : {}));
      };
    });
  };
  function pctBar(p, a) { var v = p + a ? Math.round(p / (p + a) * 100) : 0; return '<span class="af-pct"><i style="width:' + v + '%"></i></span> ' + U.pct(p, a); }
})();
