// شاشة «الطلاب»، تبويب «تقرير الغياب»: تقرير المركز عن يوم أو أسبوع (السبت إلى الجمعة) أو شهر: الشعب بأعدادها ونسبها وأسماء غائبيها. طباعة (PDF) وExcel.
(function () {
  var F = FG, esc = F.esc, n = F.n, U = F.AFF, sb = function () { return F.S.sb; };
  var KINDS = [['day', 'يومي'], ['week', 'أسبوعي'], ['month', 'شهري']], notes = {};   // الملاحظات للطباعة فقط، ولا تُحفظ

  function range(kind, day) {
    if (kind === 'day') return { from: day, to: day, label: U.fullDay(day) };
    if (kind === 'month') { var l = U.monthDays(day.slice(0, 7)); return { from: l[0], to: l[l.length - 1], label: U.monthName(day.slice(0, 7)) }; }
    var from = U.addDays(day, -((new Date(day + 'T00:00:00Z').getUTCDay() + 1) % 7)), to = U.addDays(from, 6);
    return { from: from, to: to, label: 'من ' + F.fmtDate(from) + ' إلى ' + F.fmtDate(to) };
  }
  // سجلات الشهر آلاف: تُطلب الأسابيع معًا
  function fetchRows(from, to) {
    var parts = []; for (var d = from; d <= to; d = U.addDays(d, 7)) parts.push(d);
    return Promise.all(parts.map(function (a) {
      var b = U.addDays(a, 6); if (b > to) b = to;
      return U.all(function () { return sb().from('attendance_view').select('student_id,day,section_id,status,note').gte('day', a).lte('day', b).order('day').order('student_id'); });
    })).then(function (r) { return [].concat.apply([], r); });
  }
  // الاسم الأول والعائلة («أبو فلان» كاملة). من تشابه مع غيره في شعبته يُكتب اسمه كاملًا
  function short(name) {
    var w = String(name).trim().split(/\s+/), k = w.length - 1;
    while (k > 1 && /^([أاآ]بو|[أا]بي|[أا]م|آل|بن|ابن|عبد)$/.test(w[k - 1])) k--;
    return w.length < 3 ? w.join(' ') : w[0] + ' ' + w.slice(k).join(' ');
  }
  // سجل من أُوقف أو نُقل من الشعبة لا يُحسب عليها، فتطابق الأعداد طلابها الحاليين
  function collect(rows, kind) {
    var by = {}, per = {}, all = { students: 0, present: 0, absent: 0, off: 0 };
    rows.forEach(function (r) {
      var s = idx(r.student_id); if (!s || s.status !== 'نشط' || s.sectionId !== r.section_id) return;
      var c = by[r.section_id] = by[r.section_id] || { days: {}, present: 0, absent: 0, off: 0 }, p = per[r.student_id] = per[r.student_id] || { absent: 0, off: 0, notes: [] };
      var k = r.status === 'present' || r.status === 'absent' ? r.status : 'off';   // off: مأذون أو في إجازة أو مفصول مؤقتًا
      c[k]++; c.days[r.day] = (c.days[r.day] || 0) + (k === 'absent' ? 1 : 0);
      if (k !== 'present') p[k]++;
      if (k === 'absent' && r.note && p.notes.indexOf(r.note) < 0) p.notes.push(r.note);
    });
    var secs = U.sections().map(function (s) {
      var roll = U.roll(s.id), c = by[s.id], used = {}; all.students += roll.length;
      roll.forEach(function (x) { var t = short(x.name); used[t] = (used[t] || 0) + 1; });
      function names(k) {
        return roll.filter(function (x) { return per[x.id] && per[x.id][k]; }).sort(function (a, b) { return per[b.id][k] - per[a.id][k] || a.name.localeCompare(b.name, 'ar'); })
          .map(function (x) { var t = short(x.name); return (used[t] > 1 ? x.name : t) + (kind === 'day' ? '' : ' (' + per[x.id][k] + ')'); }).join('، ');
      }
      if (c) ['present', 'absent', 'off'].forEach(function (k) { all[k] += c[k]; });
      return { s: s, students: roll.length, c: c, absent: names('absent'), off: names('off') };
    });
    return { secs: secs, all: all, per: per };
  }
  var map = null, mapOf = null;
  function idx(id) { if (mapOf !== F.S.data.students) { mapOf = F.S.data.students; map = {}; mapOf.forEach(function (s) { map[s.id] = s; }); } return map[id]; }

  U.absenceTab = function (box, q) {
    var today = U.today(), kind = KINDS.some(function (k) { return k[0] === q.kind; }) ? q.kind : 'day', day = U.isDay(q.day) && q.day <= today ? q.day : today, R = range(kind, day);
    var kindName = KINDS.find(function (k) { return k[0] === kind; })[1], title = 'تقرير الغياب ال' + kindName, key = kind + R.from;
    function url(o) { return '#/students?tab=absence&kind=' + (o.kind || kind) + '&day=' + (o.day || day); }
    return fetchRows(R.from, R.to).then(function (rows) {
      var D = collect(rows, kind), all = D.all, multi = kind !== 'day', done = D.secs.filter(function (x) { return x.c; }).length;
      var prev = kind === 'day' ? U.addDays(day, -1) : U.addDays(R.from, -1), next = U.addDays(R.to, 1);
      if (kind === 'day') { while (U.isOff(prev)) prev = U.addDays(prev, -1); while (U.isOff(next)) next = U.addDays(next, 1); }
      var head = ['الشعبة', 'الطلاب', 'حاضر', 'غائب', 'مأذون', 'نسبة الحضور', 'أسماء الغائبين' + (multi ? ' (عدد أيام الغياب)' : '')];
      // الاسم وعدده لا ينكسران بين سطرين
      function keep(t) { return esc(t).split('، ').map(function (w) { return w.replace(/ /g, '&nbsp;'); }).join('، '); }
      function nm(x) { return [keep(x.absent), x.off ? '<small>مأذون: ' + keep(x.off) + '</small>' : ''].filter(Boolean).join('<br>') || '—'; }
      box.innerHTML = '<div class="chips">' + KINDS.map(function (k) { return '<a class="chip" aria-pressed="' + (k[0] === kind) + '" href="' + url({ kind: k[0] }) + '">' + k[1] + '</a>'; }).join('') + '</div>' +
        '<div class="filters"><div class="af-day"><a class="btn" href="' + url({ day: prev }) + '">السابق</a><label class="field"><span>' + (kind === 'day' ? esc(U.dayName(day)) : kind === 'week' ? 'أي يوم من الأسبوع' : 'أي يوم من الشهر') + '</span><input type="date" data-day value="' + day + '" max="' + today + '"></label>' +
          (next > today ? '<button type="button" class="btn" disabled>التالي</button>' : '<a class="btn" href="' + url({ day: next }) + '">التالي</a>') + '</div><div class="actions"><button type="button" class="btn primary" data-pdf>طباعة أو PDF</button><button type="button" class="btn" data-xlsx>Excel</button></div></div>' +
        U.stats([['الشعب المسجَّلة', done + ' من ' + D.secs.length, done < D.secs.length ? 'amber' : 'green'], ['عدد الطلاب', all.students], [multi ? 'أيام الحضور' : 'الحاضرون', all.present], [multi ? 'أيام الغياب' : 'الغائبون', all.absent, all.absent ? 'red' : ''], ['نسبة الحضور', U.pct(all.present, all.absent)]]) +
        '<div class="card"><h3>' + esc(title + ' — ' + R.label) + '</h3>' +
          U.table(head, D.secs.map(function (x) {
            return ['<b>' + esc(x.s.name) + '</b>', n(x.students)].concat(x.c ? [n(x.c.present), x.c.absent ? '<b>' + n(x.c.absent) + '</b>' : n(0), n(x.c.off), U.pct(x.c.present, x.c.absent), nm(x)] : ['<span class="tag amber">لم يُسجَّل</span>', '', '', '', '']);
          }).concat([['<b>المركز</b>', all.students, all.present, all.absent, all.off, U.pct(all.present, all.absent)].map(function (v, i) { return i ? '<b class="num">' + v + '</b>' : v; }).concat(['&nbsp;'])])) +
          '<p class="save-state">' + (multi ? 'الحاضر والغائب والمأذون: مجموع أيام الطلاب في الفترة. ' + (kind === 'week' ? 'الأسبوع من السبت إلى الجمعة. ' : '') : '') + 'النسبة من الأيام المسجَّلة فقط، والمأذون والمجاز خارجها. من نُقل أو أُوقف لا يُحسب على شعبته السابقة.</p></div>' +
        '<div class="card"><h3>ملاحظات التقرير</h3><textarea class="af-text" rows="3" maxlength="1500" data-notes aria-label="ملاحظات التقرير" placeholder="اتركها فارغة لتُطبع أسطرًا للكتابة باليد"></textarea><p class="save-state">تظهر في المطبوع وفي Excel، ولا تُحفظ في البرنامج.</p></div>';
      var ta = box.querySelector('[data-notes]'); ta.value = notes[key] || ''; ta.oninput = function () { notes[key] = ta.value; };
      var inp = box.querySelector('[data-day]');
      inp.onchange = function () { if (!U.isDay(inp.value) || inp.value > today) { inp.value = day; return; } location.hash = url({ day: inp.value }); };

      box.querySelector('[data-pdf]').onclick = function () {
        var per = multi ? ' (طالب×يوم)' : '', c = function (v) { return '<td class="c">' + v + '</td>'; }, gap = function (t) { return '<tr class="pr-gap"><' + t + ' colspan="8"></' + t + '></tr>'; };
        var info = [[multi ? 'الفترة' : 'اليوم', R.label], ['عدد الطلاب', all.students], ['الحاضرون' + per, all.present], ['الغائبون' + per, all.absent]].concat(all.off ? [['المأذونون' + per, all.off]] : [], [['نسبة الحضور', U.pct(all.present, all.absent)], ['العام الدراسي', F.CFG.SCHOOL_YEAR], ['تاريخ الإصدار', F.fmtDate(today)]]);
        F.printReport(title, '<p class="pr-meta">' + info.map(function (p) { return '<span><b>' + p[0] + ':</b> <bdi' + (/%$/.test(p[1]) ? ' dir="ltr"' : '') + '>' + esc(p[1]) + '</bdi></span>'; }).join('') + '</p><table class="pr-t"><thead>' + gap('th') + '<tr>' + ['م'].concat(head).map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' +
          D.secs.map(function (x, i) {
            return '<tr>' + c(i + 1) + '<td class="c"><b>' + esc(x.s.name) + '</b></td>' + c(x.students) + (x.c ? c(x.c.present) + c(x.c.absent ? '<b>' + x.c.absent + '</b>' : 0) + c(x.c.off) + c(U.pct(x.c.present, x.c.absent)) + '<td>' + nm(x) + '</td>' : '<td class="c" colspan="4">لم يُسجَّل</td><td></td>') + '</tr>';
          }).join('') + '<tr class="total"><td class="c" colspan="2">المركز</td>' + c(all.students) + c(all.present) + c(all.absent) + c(all.off) + c(U.pct(all.present, all.absent)) + '<td></td></tr></tbody><tfoot>' + gap('td') + '</tfoot></table>' +
          '<div class="af-notesbox"><div class="af-notes"><b>ملاحظات حول ' + { day: 'اليوم', week: 'الأسبوع', month: 'الشهر' }[kind] + ' الدراسي:</b><div>' + esc(ta.value.trim()) + '</div></div></div>', { cls: 'af-sheet af-absrep' + (multi ? '' : ' one'), file: title + ' ' + (kind === 'month' ? R.from.slice(0, 7) : R.from) });
      };
      box.querySelector('[data-xlsx]').onclick = function (e) {
        var b = e.target, meta = R.label + ' · العام الدراسي ' + F.CFG.SCHOOL_YEAR, note = ta.value.trim(), days = U.monthDays(day.slice(0, 7)), more = [];
        if (kind === 'week') { days = []; for (var d = R.from; d <= R.to; d = U.addDays(d, 1)) days.push(d); }
        if (multi) {   // العطلة الأسبوعية تظهر فقط إن سُجّل فيها حضور
          days = days.filter(function (d) { return !U.isOff(d) || D.secs.some(function (x) { return x.c && d in x.c.days; }); });
          more.push({ name: 'الغياب حسب اليوم', title: 'الغياب حسب اليوم', meta: meta + ' · الخانة الفارغة: لم يُسجَّل حضور الشعبة', rows: [['الشعبة'].concat(days.map(function (d) { return Number(d.slice(8)) + ' ' + U.dayName(d).replace(/^ال/, ''); }), ['المجموع'])].concat(D.secs.map(function (x) {
            return [x.s.name].concat(days.map(function (d) { return x.c && d in x.c.days ? x.c.days[d] : ''; }), [x.c ? x.c.absent : '']);
          })) });
        }
        var gone = U.active().filter(function (s) { return D.per[s.id] && D.per[s.id].absent; }).sort(function (a, z) { return U.secOrder(a) - U.secOrder(z) || D.per[z.id].absent - D.per[a.id].absent || a.name.localeCompare(z.name, 'ar'); });
        more.push({ name: 'الغائبون', title: 'الطلاب الغائبون', meta: meta, rows: [['الطالب', 'الشعبة', 'أيام الغياب', 'ملاحظات', 'هاتف ولي الأمر']].concat(gone.map(function (s) { var p = D.per[s.id]; return [s.name, s.section, p.absent, p.notes.join(' · '), s.phone]; })) });
        b.disabled = true;
        F.exportXlsx(title.replace(/ /g, '-') + '-' + R.from, title, [['الشعبة', 'الطلاب', 'أيام التسجيل', 'حاضر', 'غائب', 'مأذون', 'نسبة الحضور', 'أسماء الغائبين', 'أسماء المأذونين']].concat(D.secs.map(function (x) {
          return [x.s.name, x.students].concat(x.c ? [Object.keys(x.c.days).length, x.c.present, x.c.absent, x.c.off, U.pct(x.c.present, x.c.absent), x.absent, x.off] : [0, '', '', '', 'لم يُسجَّل', '', '']);
        })), { name: 'ملخص الشعب', meta: meta, foot: [['المركز', all.students, '', all.present, all.absent, all.off, U.pct(all.present, all.absent), '', '']].concat(note ? [['ملاحظات: ' + note]] : []), more: more }).then(function () { b.disabled = false; });
      };
    });
  };
})();
