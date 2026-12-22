// شاشة «الطلاب»: الإجازات والفصل المؤقت، والأذونات، والمخالفات. الثلاثة قائمة واحدة (list) بأعمدة ونموذج ومطبوعات مختلفة.
(function () {
  var F = FG, esc = F.esc, U = F.AFF, sb = function () { return F.S.sb; }, PAGE = 200;
  var state = {};   // فلاتر كل تبويب تبقى أثناء التنقل
  function opts(map) { return Object.keys(map).map(function (k) { return [k, map[k]]; }); }

  // D: { tab, table, from, kinds, add, head, cells(r), form: [حقول], blank(), check(v), saved(v, ids), what(r), msg(r), print(rows, info), col }
  function list(box, q, D) {
    var write = U.can(D.tab), tell = U.can('messages'), acts = write || tell, st = state[D.tab] = state[D.tab] || Object.assign({ from: U.yearStart(), to: '', kind: '', section: '', name: '', when: '' }, D.start && D.start());
    return U.all(function () { return sb().from(D.table).select('*').gte(D.col, U.yearStart()).order(D.col, { ascending: false }).order('id'); }).then(function (all) {
      box.innerHTML = '<div class="filters"><label class="field"><span>من</span><input type="date" data-f="from" value="' + st.from + '"></label><label class="field"><span>إلى</span><input type="date" data-f="to" value="' + st.to + '"></label>' +
          '<label class="field"><span>النوع</span><select data-f="kind">' + U.opt('', 'الكل', st.kind) + opts(D.kinds).map(function (o) { return U.opt(o[0], o[1], st.kind); }).join('') + '</select></label>' +
          (D.when ? '<label class="field"><span>الحالة</span><select data-f="when">' + U.opt('', 'الكل', st.when) + opts(D.when).map(function (o) { return U.opt(o[0], o[1], st.when); }).join('') + '</select></label>' : '') +
          '<label class="field"><span>الشعبة</span><select data-f="section">' + U.sectionOpts(st.section) + '</select></label><label class="field grow"><span>اسم الطالب</span><input type="search" data-f="name" value="' + esc(st.name) + '" placeholder="بحث بالاسم"></label></div>' +
        '<div class="af-tools"><div class="actions">' + (write ? '<button type="button" class="btn primary" data-add>' + D.add + '</button>' : '') + '<button type="button" class="btn" data-print>' + D.printLabel + '</button><button type="button" class="btn" data-xlsx>Excel</button></div><span class="save-state" data-n role="status"></span></div><div data-list></div>';
      var out = box.querySelector('[data-list]'), shown = PAGE, rows = [];
      function filter() {
        var words = F.norm(st.name).split(' ').filter(Boolean);
        return all.filter(function (r) {
          var s = U.student(r.student_id), nm = F.norm(s.name), a = r.from_day || r.day, b = r.to_day || r.day;
          return (!st.from || b >= st.from) && (!st.to || a <= st.to) && (!st.kind || r.kind === st.kind) && (!st.section || s.sectionId === st.section) && (!st.when || when(r) === st.when) && words.every(function (w) { return nm.indexOf(w) > -1; });
        });
      }
      function draw() {
        rows = filter(); box.querySelector('[data-n]').textContent = 'عدد السجلات: ' + rows.length + (rows.length < all.length ? ' من ' + all.length + ' هذا العام' : '');
        ['print', 'xlsx'].forEach(function (k) { box.querySelector('[data-' + k + ']').disabled = !rows.length; });
        out.innerHTML = rows.length ? U.table(['الطالب', 'الشعبة'].concat(D.head, 'سجّله', acts ? [''] : []), rows.slice(0, shown).map(function (r) {
          var s = U.student(r.student_id);
          return [U.link(r.student_id), esc(s.section)].concat(D.cells(r, all), '<small>' + esc(r.created_by) + '</small>', acts ? ['<div class="af-acts">' +
            (tell && s.status === 'نشط' ? '<button type="button" class="btn sm" data-msg="' + r.id + '">رسالة</button>' : '') + (write && D.letter ? '<button type="button" class="btn sm" data-letter="' + r.id + '">كتاب</button>' : '') +
            (write ? '<button type="button" class="btn sm" data-edit="' + r.id + '">تعديل</button><button type="button" class="btn sm danger" data-del="' + r.id + '">حذف</button>' : '') + '</div>'] : []);
        })) + (rows.length > shown ? '<p><button type="button" class="btn" data-more>عرض المزيد</button></p>' : '') : '<div class="card empty">' + (all.length ? 'لا سجلات بهذه الفلاتر.' : D.none) + '</div>';
      }
      function find(id) { return all.find(function (r) { return r.id === id; }); }
      function info() { return [st.from || st.to ? 'الفترة' + (st.from ? ' من ' + F.fmtDate(st.from) : '') + (st.to ? ' إلى ' + F.fmtDate(st.to) : '') : ''].concat(st.section ? [F.S.data.secById[st.section].name] : []).filter(Boolean); }
      box.querySelectorAll('[data-f]').forEach(function (c) { c.oninput = function () { st[c.dataset.f] = c.value; shown = PAGE; draw(); }; });
      box.querySelector('[data-print]').onclick = function () { D.print(rows, info()); };
      box.querySelector('[data-xlsx]').onclick = function (e) { var b = e.target, x = D.sheet(rows); b.disabled = true; F.exportXlsx(x[0].replace(/ /g, '-'), x[0], [x[1]].concat(x[2])).then(function () { b.disabled = false; }); };
      out.onclick = function (e) {
        var b = e.target.closest('button'); if (!b) return; var d = b.dataset;
        if ('more' in d) { shown += PAGE; draw(); }
        if (d.edit) form(D, find(d.edit));
        if (d.msg) { var r = find(d.msg); F.MSG.compose(Object.assign({ ids: [r.student_id] }, D.msg(r))); }
        if (d.letter) D.letter(find(d.letter), all);
        if (d.del) {
          var x = find(d.del); if (!confirm('سيُحذف ' + D.what(x) + ' نهائيًا. هل تريد المتابعة؟')) return;
          b.disabled = true;
          sb().from(D.table).delete().eq('id', x.id).select('id').then(U.ok).then(function (g) { U.after(g.length ? 'حُذف ' + D.what(x) + '.' : 'هذا السجل محذوف من قبل.'); }).catch(function (er) { b.disabled = false; U.fail(er); });
        }
      };
      if (write) box.querySelector('[data-add]').onclick = function () { form(D, null); };
      draw();
      // من سجل الطالب: يُفتح نموذج الإضافة له، ثم يعود إلى سجله
      var s = write && q.student && F.S.data.students.find(function (x) { return x.id === q.student && x.status === 'نشط'; });
      if (s) box.ready = function () { history.replaceState(null, '', '#/students?tab=' + D.tab); form(D, null, s.id); };
    });
  }
  function when(r) { var t = U.today(); return r.to_day < t ? 'past' : r.from_day > t ? 'next' : 'now'; }

  function form(D, rec, forId) {
    var pick = null, back = forId ? '#/students?tab=student&id=' + encodeURIComponent(forId) : '';
    F.openEditor({
      title: rec ? 'تعديل ' + D.name : D.add.replace('+ ', 'إضافة '), sub: rec ? U.student(rec.student_id).name + ' — ' + U.student(rec.student_id).section : 'يمكن اختيار أكثر من طالب إن كانت البيانات واحدة',
      groups: [{ fields: D.form }], values: rec ? D.values(rec) : D.blank(),
      onSave: function (v) {
        var ids = rec ? [rec.student_id] : pick.ids();
        if (!ids.length) return { error: 'اختر طالبًا واحدًا على الأقل' };
        D.form.forEach(function (f) { if (f.type === 'time') v[f.k] = v[f.k] || null; });
        var bad = D.check(v); if (bad) return { error: bad };
        return Promise.resolve(D.before ? D.before(v, ids, rec) : true).then(function (go) {
          if (!go) return { error: 'لم يُحفظ.' };
          var t = sb().from(D.table);
          return (rec ? t.update(v).eq('id', rec.id) : t.insert(ids.map(function (id) { return Object.assign({ student_id: id }, v); }))).select('*').then(U.ok).then(function (rows) {
            if (!rows.length) return { error: 'هذا السجل محذوف من قبل. حدّث الصفحة.' };
            return Promise.resolve(D.saved ? D.saved(v, ids) : '').then(function (note) {
              U.after((rec ? 'حُفظ التعديل.' : 'حُفظ السجل' + (ids.length > 1 ? ' لعدد ' + ids.length + ' من الطلاب' : '') + '.') + (note ? ' ' + note : ''),
                U.can('messages') ? ['إبلاغ ولي الأمر', function () { F.MSG.compose(Object.assign({ ids: ids }, D.msg(rows[0]))); }] : null, back);
            });
          });
        }).catch(function (e) { return { error: U.message(e) }; });
      },
    });
    var dlg = document.body.lastElementChild, btn = dlg.querySelector('#ed-save');
    if (rec) return;
    btn.addEventListener('click', function () { dlg.querySelector('#ed-err').hidden = true; });
    var holder = document.createElement('div'); holder.className = 'full'; dlg.querySelector('.ed-body').prepend(holder);
    pick = U.picker(holder, forId ? [forId] : []); if (!forId) pick.focus();
  }
  function per(rows, D) { return rows.map(function (r, i) { return [i + 1].concat(D(r, U.student(r.student_id))); }); }

  // ---------- الإجازات والفصل المؤقت ----------
  var WHEN = { now: 'سارية', next: 'قادمة', past: 'منتهية' };
  function days(l) { return U.daysBetween(l.from_day, l.to_day); }
  var LEAVE_HEAD = ['النوع', 'من', 'إلى', 'الأيام', 'السبب'];
  function leaveRow(l) { return [U.LEAVES[l.kind], F.fmtDate(l.from_day), F.fmtDate(l.to_day), days(l), l.reason]; }
  U.leavesTab = function (box, q) {
    return list(box, q, {
      tab: 'leaves', table: 'student_leaves', col: 'to_day', name: 'الإجازة أو الفصل', add: '+ إجازة أو فصل مؤقت', kinds: U.LEAVES, when: WHEN, none: 'لا إجازات مسجَّلة هذا العام.', printLabel: 'طباعة الكشف',
      head: LEAVE_HEAD.concat('الحالة'),
      cells: function (l) { return ['<span class="tag ' + (l.kind === 'suspension' ? 'red' : '') + '">' + U.LEAVES[l.kind] + '</span>', F.fmtDate(l.from_day), F.fmtDate(l.to_day), F.n(days(l)), esc(l.reason), '<span class="tag ' + { now: 'green', next: 'amber', past: 'gray' }[when(l)] + '">' + WHEN[when(l)] + '</span>']; },
      form: [{ k: 'kind', label: 'النوع', type: 'select', options: opts(U.LEAVES), full: true }, { k: 'from_day', label: 'من', type: 'date', required: true }, { k: 'to_day', label: 'إلى (آخر يوم)', type: 'date', required: true }, { k: 'reason', label: 'السبب', type: 'textarea', full: true }],
      blank: function () { return { kind: 'leave', from_day: U.today(), to_day: U.today(), reason: '' }; },
      values: function (l) { return l; },
      check: function (v) { return v.to_day < v.from_day ? 'تاريخ النهاية قبل البداية' : U.daysBetween(v.from_day, v.to_day) > 367 ? 'المدة أطول من سنة' : v.kind === 'suspension' && !v.reason ? 'اكتب سبب الفصل' : ''; },
      before: function (v, ids, rec) {
        return U.leaves(v.from_day, v.to_day).then(function (l) {
          var same = l.filter(function (x) { return ids.indexOf(x.student_id) > -1 && (!rec || x.id !== rec.id); });
          return !same.length || confirm('في هذه المدة إجازة أو فصل مسجَّل من قبل: ' + same.map(function (x) { return U.student(x.student_id).name + ' (' + F.fmtDate(x.from_day) + ' – ' + F.fmtDate(x.to_day) + ')'; }).join('، ') + '. هل تريد الحفظ؟');
        });
      },
      saved: function (v, ids) {   // الإجازة لا تغيّر علامة سُجّلت حضورًا
        return U.all(function () { return sb().from('attendance').select('student_id,day').eq('status', 'present').in('student_id', ids).gte('day', v.from_day).lte('day', v.to_day).order('day').order('student_id'); })
          .then(function (d) { return d.length ? 'تنبيه: في هذه المدة ' + F.plural(d.length, 'يوم مسجَّل', 'يومان مسجَّلان', 'أيام مسجَّلة', 'يومًا مسجَّلًا') + ' حضورًا، وتبقى حضورًا. عدّلها من كشف الشهر إن كانت خطأ.' : ''; }, function () { return ''; });
      },
      what: function (l) { return U.LEAVES[l.kind] + ' ' + U.student(l.student_id).name + ' من ' + F.fmtDate(l.from_day) + ' إلى ' + F.fmtDate(l.to_day); },
      msg: function (l) { return { kind: l.kind, vars: { 'من': F.fmtDate(l.from_day), 'إلى': F.fmtDate(l.to_day), 'السبب': l.reason } }; },
      print: function (rows, info) { U.printTable('كشف إجازات الطلاب', ['م', 'اسم الطالب', 'الشعبة'].concat(LEAVE_HEAD), per(rows, function (l, s) { return [s.name, s.section].concat(leaveRow(l)); }), { info: info }); },
      sheet: function (rows) { return ['كشف إجازات الطلاب', ['اسم الطالب', 'الشعبة'].concat(LEAVE_HEAD), rows.map(function (l) { var s = U.student(l.student_id); return [s.name, s.section].concat(leaveRow(l)); })]; },
    });
  };

  // ---------- الأذونات: أعمدة «كشف أذونات الطلاب» في السجل الإداري ----------
  var PERMIT_HEAD = ['اليوم', 'التاريخ', 'اسم الطالب', 'الصف', 'نوع الإذن', 'وقت الوصول', 'وقت المغادرة', 'سبب الإذن', 'ملاحظات'];
  function permitRow(p) { var s = U.student(p.student_id); return [U.dayName(p.day), F.fmtDate(p.day), s.name, s.section, U.PERMITS[p.kind], U.time(p.arrive_time), U.time(p.leave_time), p.reason, p.notes]; }
  U.permitsTab = function (box, q) {
    return list(box, q, {
      tab: 'permits', table: 'student_permits', col: 'day', name: 'الإذن', add: '+ إذن تأخير أو مغادرة', kinds: U.PERMITS, none: 'لا أذونات مسجَّلة هذا العام.', printLabel: 'طباعة كشف الأذونات',
      start: function () { return { from: U.today().slice(0, 8) + '01' }; },
      head: ['اليوم', 'النوع', 'الوصول', 'المغادرة', 'السبب', 'ملاحظات'],
      cells: function (p) { return [esc(U.fullDay(p.day)), '<span class="tag ' + (p.kind === 'late' ? 'amber' : '') + '">' + U.PERMITS[p.kind] + '</span>', U.time(p.arrive_time), U.time(p.leave_time), esc(p.reason), esc(p.notes)]; },
      form: [{ k: 'kind', label: 'نوع الإذن', type: 'select', options: opts(U.PERMITS) }, { k: 'day', label: 'اليوم', type: 'date', required: true }, { k: 'arrive_time', label: 'وقت الوصول (للتأخير)', type: 'time' }, { k: 'leave_time', label: 'وقت المغادرة', type: 'time' }, { k: 'reason', label: 'سبب الإذن', full: true }, { k: 'notes', label: 'ملاحظات', full: true }],
      blank: function () { return { kind: 'late', day: U.today(), arrive_time: '', leave_time: '', reason: '', notes: '' }; },
      values: function (p) { return Object.assign({}, p, { arrive_time: U.time(p.arrive_time), leave_time: U.time(p.leave_time) }); },
      check: function (v) { return v.kind === 'late' && !v.arrive_time ? 'أدخل وقت الوصول' : v.kind === 'exit' && !v.leave_time ? 'أدخل وقت المغادرة' : ''; },
      what: function (p) { return 'إذن ' + U.PERMITS[p.kind] + ' ' + U.student(p.student_id).name + ' يوم ' + F.fmtDate(p.day); },
      msg: function (p) { return { kind: 'permit', vars: { 'النوع': U.PERMITS[p.kind], 'اليوم': U.fullDay(p.day), 'الوقت': U.time(p.kind === 'late' ? p.arrive_time : p.leave_time), 'السبب': p.reason } }; },
      print: function (rows, info) { U.printTable('كشف أذونات الطلاب', ['م'].concat(PERMIT_HEAD), rows.slice().reverse().map(function (p, i) { return [i + 1].concat(permitRow(p)); }), { info: info, land: true }); },
      sheet: function (rows) { return ['كشف أذونات الطلاب', PERMIT_HEAD, rows.slice().reverse().map(permitRow)]; },
    });
  };

  // ---------- المخالفات: «سجل الضبط» في السجل الإداري، ثلاث مخالفات في الصف ----------
  var NTH = ['الأولى', 'الثانية', 'الثالثة'];
  function bookRows(rows) {
    var by = {}, out = [];
    rows.slice().reverse().forEach(function (d) { (by[d.student_id] = by[d.student_id] || []).push(d); });
    Object.keys(by).map(U.student).sort(U.bySection).forEach(function (s) {
      for (var i = 0; i < by[s.id].length; i += 3) out.push([s.name, s.section].concat([0, 1, 2].reduce(function (a, k) { var d = by[s.id][i + k]; return a.concat(d ? [F.fmtDate(d.day), (d.kind === 'warning' ? 'إنذار: ' : '') + d.violation, d.action] : ['', '', '']); }, [])));
    });
    return out;
  }
  var BOOK_HEAD = ['اسم الطالب', 'الصف'].concat(NTH.reduce(function (a, x) { return a.concat(['تاريخ المخالفة ' + x, 'المخالفة', 'الإجراء']); }, []));
  function before(d, all) { return all.filter(function (x) { return x.student_id === d.student_id && x.id !== d.id && (x.day < d.day || (x.day === d.day && x.created_at < d.created_at)); }).reverse(); }
  U.disciplineTab = function (box, q) {
    return list(box, q, {
      tab: 'discipline', table: 'discipline_records', col: 'day', name: 'المخالفة أو الإنذار', add: '+ مخالفة أو إنذار', kinds: U.DISC, none: 'لا مخالفات مسجَّلة هذا العام.', printLabel: 'طباعة سجل الضبط',
      head: ['التاريخ', 'النوع', 'المخالفة', 'الإجراء', 'سوابق العام'],
      cells: function (d, all) { return [F.fmtDate(d.day), '<span class="tag ' + (d.kind === 'warning' ? 'red' : 'amber') + '">' + U.DISC[d.kind] + '</span>', esc(d.violation), esc(d.action), F.n(before(d, all).length)]; },
      form: [{ k: 'kind', label: 'النوع', type: 'select', options: opts(U.DISC) }, { k: 'day', label: 'التاريخ', type: 'date', required: true }, { k: 'violation', label: 'المخالفة', type: 'textarea', full: true, required: true }, { k: 'action', label: 'الإجراء المتخذ', type: 'textarea', full: true }],
      blank: function () { return { kind: 'violation', day: U.today(), violation: '', action: '' }; },
      values: function (d) { return d; },
      check: function (v) { return v.day > U.today() ? 'التاريخ لم يأتِ بعد' : v.violation.length > 2000 ? 'نص المخالفة طويل جدًا' : ''; },
      what: function (d) { return U.DISC[d.kind] + ' ' + U.student(d.student_id).name + ' بتاريخ ' + F.fmtDate(d.day); },
      msg: function (d) { return { kind: 'discipline', vars: { 'النوع': U.DISC[d.kind], 'اليوم': U.fullDay(d.day), 'المخالفة': d.violation, 'الإجراء': d.action } }; },
      letter: function (d, all) {
        var s = U.student(d.student_id), old = before(d, all), warn = d.kind === 'warning';
        F.printReport(warn ? 'إنذار طالب' : 'إشعار مخالفة', '<p class="pr-meta">' + esc('العام الدراسي ' + F.CFG.SCHOOL_YEAR + ' · التاريخ: ' + F.fmtDate(d.day)) + '</p><p><b>ولي أمر الطالب/ة:</b> ' + esc(s.name) + '</p><p><b>الشعبة:</b> ' + esc(s.section) + '</p>' +
          '<p>السلام عليكم ورحمة الله وبركاته،</p><p>نحيطكم علمًا بأنه ' + (warn ? 'وُجّه إنذار إلى' : 'سُجّلت مخالفة على') + ' الطالب/ة المذكور/ة أعلاه يوم ' + esc(U.fullDay(d.day)) + '، وتفصيلها:</p><p class="af-quote">' + esc(d.violation) + '</p>' +
          (d.action ? '<p><b>الإجراء المتخذ:</b></p><p class="af-quote">' + esc(d.action) + '</p>' : '') +
          (old.length ? '<p><b>ما سبق تسجيله هذا العام:</b></p><ol>' + old.map(function (x) { return '<li>' + esc(F.fmtDate(x.day) + ' — ' + U.DISC[x.kind] + ': ' + x.violation) + '</li>'; }).join('') + '</ol>' : '') +
          '<p>نأمل تعاونكم في المتابعة لما فيه مصلحة الطالب/ة.</p>' + U.signs([['ولي الأمر'], ['مدير المركز', U.principal()]]), { cls: 'af-sheet af-letter', file: (warn ? 'إنذار ' : 'مخالفة ') + s.name });
      },
      print: function (rows, info) { U.printTable('سجل الضبط للطلبة', ['م'].concat(BOOK_HEAD), bookRows(rows).map(function (r, i) { return [i + 1].concat(r); }), { info: info, land: true, cls: 'af-book', foot: U.signs([['مدير المركز', U.principal()]]) }); },
      sheet: function (rows) { return ['سجل الضبط للطلبة', BOOK_HEAD, bookRows(rows)]; },
    });
  };
})();
