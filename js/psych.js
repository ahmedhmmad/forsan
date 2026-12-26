// شاشة «الدعم النفسي» (#/psych?tab=…): القائمة المشتركة ونموذجها، وسجلا الاستشارات والمتابعة، والإحصائيات. الجلسات والحصص في psych-docs.js.
// السجلات سرية: لا يظهر منها شيء خارج هذه الشاشة، ولا رابط منها إلى ملف الطالب. الفحص الفعلي في القاعدة.
(function () {
  var F = FG, esc = F.esc, P = F.PSY, U = F.AFF, sb = function () { return F.S.sb; }, PAGE = 200, MAX = 4000;
  var TABS = [['consultations', 'الاستشارات'], ['sessions', 'الجلسات الفردية'], ['groups', 'التوجيه الجمعي'], ['followups', 'المتابعة'], ['stats', 'الإحصائيات']];
  var state = {}, draw = 0;
  P.tabs = {};
  P.UNIT = 'وحدة الإرشاد النفسي والتوجيه الطلابي';

  P.message = function (e) {
    var m = String((e && e.message) || '') + ' ' + String((e && e.code) || '');
    return /schema cache|does not exist|PGRST20[25]|42P01/i.test(m) ? 'الدعم النفسي لم يُجهَّز في قاعدة البيانات بعد: شغّل supabase/23_psych_support.sql ثم أعد تشغيل 17_permissions.sql، ثم حدّث الصفحة.' : U.message(e);
  };
  P.opts = function (map) { return Object.keys(map).map(function (k) { return [k, map[k]]; }); };
  P.load = function (table) {
    return U.all(function () { return sb().from(table).select('*').order('day', { ascending: false }).order('created_at', { ascending: false }).order('id'); });
  };
  // التعديل يشترط النسخة التي فُتحت (updated_at): إن تغيّر السجل بعدها لا يتأثر صف
  P.write = function (table, rec, v) {
    var t = sb().from(table);
    return rec ? t.update(v).eq('id', rec.id).eq('updated_at', rec.updated_at) : t.insert(v);
  };
  P.text = function (v) { return v ? '<div class="psy-text">' + esc(v) + '</div>' : ''; };
  P.period = function (f) { return f.from || f.to ? 'الفترة' + (f.from ? ' من ' + F.fmtDate(f.from) : '') + (f.to ? ' إلى ' + F.fmtDate(f.to) : '') : ''; };

  F.register('psych', function (app, q) {
    var tabs = TABS.filter(function (t) { return P.tabs[t[0]]; }), me = ++draw;
    var tab = tabs.some(function (t) { return t[0] === q.tab; }) ? q.tab : 'consultations';
    var head = '<div class="page-head no-print"><div><h2>الدعم النفسي</h2><p>' + P.UNIT + ' — سجلات سرية</p></div></div>';
    if (F.S.local) { app.innerHTML = head + '<div class="card empty">القسم يحتاج الربط بـ Supabase (docs/SETUP.md).</div>'; return; }
    app.innerHTML = head + '<div class="tabs af-tabs no-print" role="tablist">' + tabs.map(function (t) {
      return '<a class="tab" role="tab" href="#/psych?tab=' + t[0] + '" aria-selected="' + (t[0] === tab) + '">' + t[1] + '</a>';
    }).join('') + '</div><div class="af-say" id="af-say" role="status" hidden></div><div id="psy-box" class="af psy"><div class="loading">جارٍ التحميل…</div></div>';
    var box = app.querySelector('#psy-box'), stage = document.createElement('div');
    Promise.resolve().then(function () { return P.tabs[tab](stage, q); }).then(function () {
      if (me !== draw || !document.contains(box)) return;
      box.textContent = ''; box.appendChild(stage); U.dirty = null;
      if (U.next) { U.say.apply(null, U.next); U.next = null; }
      if (stage.ready) stage.ready();
    }).catch(function (e) { if (me === draw) box.innerHTML = '<div class="card empty">' + esc(P.message(e)) + '</div>'; });
  });

  // ---------- القائمة المشتركة ----------
  // D: { tab, table, title, add, none, noun, student: هل السجل لطالب واحد, kindLabel, kinds, head, cells(r), textHead, textRow(r),
  //      form: [حقول], blank(), values(r), acts(r) → أزرار HTML, on(action, r, button), mount(dlg, r) → values(), gone }
  P.list = function (box, q, D) {
    var write = F.has('psych.write'), st = state[D.tab] = state[D.tab] || { from: U.yearStart(), to: '', kind: '', section: '', name: '' };
    return P.load(D.table).then(function (all) {
      box.innerHTML = '<div class="filters"><label class="field"><span>من</span><input type="date" data-f="from" value="' + st.from + '"></label><label class="field"><span>إلى</span><input type="date" data-f="to" value="' + st.to + '"></label>' +
        '<label class="field"><span>' + D.kindLabel + '</span><select data-f="kind">' + U.opt('', 'الكل', st.kind) + P.opts(D.kinds).map(function (o) { return U.opt(o[0], o[1], st.kind); }).join('') + '</select></label>' +
        '<label class="field"><span>الشعبة</span><select data-f="section"></select></label>' +
        '<label class="field grow"><span>' + (D.student ? 'اسم الطالب' : 'الموضوع') + '</span><input type="search" data-f="name" value="' + esc(st.name) + '" placeholder="بحث"></label></div>' +
        '<div class="af-tools"><div class="actions">' + (write ? '<button type="button" class="btn primary" data-add>' + D.add + '</button>' : '') + '<button type="button" class="btn" data-print>طباعة السجل</button><button type="button" class="btn" data-xlsx>Excel</button></div><span class="save-state" data-n role="status"></span></div><div data-list></div>';
      var out = box.querySelector('[data-list]'), shown = PAGE, rows = [];
      box.querySelector('[data-f=section]').innerHTML = sectionOpts(D, all, st.section);
      function acts(r) {
        return (D.acts ? D.acts(r) : (write ? '<button type="button" class="btn sm" data-act="edit">تعديل</button><button type="button" class="btn sm danger" data-act="delete">حذف</button>' : ''));
      }
      function draw() {
        rows = P.filter(all, st, U.student);
        box.querySelector('[data-n]').textContent = 'عدد السجلات: ' + rows.length + (rows.length < all.length ? ' من ' + all.length : '');
        ['print', 'xlsx'].forEach(function (k) { box.querySelector('[data-' + k + ']').disabled = !rows.length; });
        out.innerHTML = rows.length ? U.table((D.student ? ['الطالب', 'الصف'] : []).concat(D.head, 'سجّله', ''), rows.slice(0, shown).map(function (r) {
          var a = acts(r);
          return (D.student ? ['<b>' + esc(U.student(r.student_id).name) + '</b>', esc(r.section_name)] : []).concat(D.cells(r), '<small>' + esc(r.created_by_name) + '</small>', a ? '<div class="af-acts">' + a + '</div>' : '');
        }), function (i) { return 'data-id="' + esc(rows[i].id) + '"'; }) + (rows.length > shown ? '<p><button type="button" class="btn" data-more>عرض المزيد</button></p>' : '') : '<div class="card empty">' + (all.length ? 'لا سجلات بهذه الفلاتر.' : D.none) + '</div>';
      }
      // الأقدم أولًا في المطبوع، كما يُملأ السجل
      function table() {
        return { head: (D.student ? ['اسم الطالب', 'الصف'] : []).concat(D.textHead),
          body: rows.slice().reverse().map(function (r) { return (D.student ? [U.student(r.student_id).name, r.section_name] : []).concat(D.textRow(r)); }) };
      }
      box.querySelectorAll('[data-f]').forEach(function (c) { c.oninput = function () { st[c.dataset.f] = c.value; shown = PAGE; draw(); }; });
      box.querySelector('[data-print]').onclick = function () {
        var t = table();
        U.printTable(D.title, ['م'].concat(t.head), t.body.map(function (r, i) { return [i + 1].concat(r); }), { info: [P.UNIT, P.period(st)].filter(Boolean), land: true, cls: 'psy-sheet' });
      };
      box.querySelector('[data-xlsx]').onclick = function (e) { var b = e.target, t = table(); b.disabled = true; F.exportXlsx(D.title.replace(/ /g, '-'), D.title, [t.head].concat(t.body)).then(function () { b.disabled = false; }); };
      out.onclick = function (e) {
        var b = e.target.closest('button'); if (!b) return;
        if ('more' in b.dataset) { shown += PAGE; draw(); return; }
        var tr = b.closest('tr'), r = tr && all.find(function (x) { return x.id === tr.dataset.id; }), act = b.dataset.act; if (!r) return;
        if (act === 'edit') P.form(D, r);
        else if (act === 'delete') P.remove(D, r, b);
        else D.on(act, r, b);
      };
      if (write) box.querySelector('[data-add]').onclick = function () { P.form(D, null); };
      draw();
      // من سطر استشارة: يُفتح نموذج الإضافة للطالب نفسه
      var s = write && D.student && q.student && F.S.data.students.find(function (x) { return x.id === q.student; });
      if (s) box.ready = function () { history.replaceState(null, '', '#/psych?tab=' + D.tab); P.form(D, null, s.id); };
    });
  };
  // سجلات الطلاب تُفلتر باسم الشعبة المحفوظ (ولو لم يبق فيها طالب نشط)، والحصص بمعرّفها
  function sectionOpts(D, all, cur) {
    var seen = {}, list = [];
    function add(value, label) { if (value && !seen[value]) { seen[value] = 1; list.push([value, label]); } }
    U.sections().forEach(function (x) { add(D.student ? x.name : x.id, x.name); });
    all.forEach(function (r) {
      if (D.student) add(r.section_name, r.section_name);
      else (r.section_ids || []).forEach(function (id) { var x = F.S.data.secById[id]; if (x) add(id, x.name); });
    });
    return U.opt('', 'كل الشعب', cur) + list.map(function (o) { return U.opt(o[0], o[1], cur); }).join('');
  }
  function who(D, r) { return D.noun + (D.student ? ' — ' + U.student(r.student_id).name : '') + ' بتاريخ ' + F.fmtDate(r.day); }
  P.remove = function (D, r, button) {
    if (!confirm('سيُحذف ' + who(D, r) + ' نهائيًا. هل تريد المتابعة؟')) return;
    button.disabled = true;
    sb().from(D.table).delete().eq('id', r.id).select('id').then(U.ok).then(function (g) { U.after(g.length ? 'حُذف السجل.' : D.gone || 'هذا السجل محذوف من قبل.'); })
      .catch(function (er) { button.disabled = false; alert('تعذّر التنفيذ: ' + P.message(er)); });
  };

  P.form = function (D, rec, forId) {
    var pick = null, extra = null;
    F.openEditor({
      title: (rec ? 'تعديل: ' : 'إضافة: ') + D.noun,
      sub: rec && D.student ? U.student(rec.student_id).name + ' — ' + rec.section_name : '',
      groups: [{ fields: D.form }], values: rec ? D.values(rec) : D.blank(),
      onSave: function (v) {
        if (pick) { if (pick.ids().length !== 1) return { error: 'اختر طالبًا واحدًا' }; v.student_id = pick.ids()[0]; }
        if (extra) Object.assign(v, extra());
        if (v.section_ids && !v.section_ids.length) return { error: 'اختر شعبة واحدة على الأقل' };
        var long = D.form.find(function (f) { return String(v[f.k] || '').length > MAX; });
        if (long) return { error: long.label + ': النص أطول من ' + MAX + ' حرف' };
        return P.write(D.table, rec, v).select('id').then(U.ok).then(function (rows) {
          if (!rows.length) return { error: D.gone || 'تغيّر هذا السجل أو حُذف بعد أن فتحته. انسخ ما كتبت ثم حدّث الصفحة.' };
          U.after(rec ? 'حُفظ التعديل.' : 'حُفظ السجل.');
        }).catch(function (e) { return { error: P.message(e) }; });
      },
    });
    var dlg = document.body.lastElementChild, holder;
    if (D.mount) extra = D.mount(dlg, rec);
    if (rec || !D.student) return;
    holder = document.createElement('div'); holder.className = 'full'; dlg.querySelector('.ed-body').prepend(holder);
    // طالب واحد لكل سجل: يختفي البحث بعد الاختيار
    pick = U.picker(holder, forId ? [forId] : [], function (sel) { var i = holder.querySelector('input'); if (i) i.hidden = sel.length > 0; });
    if (!forId) pick.focus();
  };

  // ---------- الاستشارات ----------
  P.tabs.consultations = function (box, q) {
    var write = F.has('psych.write');
    return P.list(box, q, {
      tab: 'consultations', table: 'psych_consultations', student: true, title: 'سجل الاستشارات التربوية والنفسية', noun: 'استشارة', add: '+ استشارة', none: 'لا استشارات مسجَّلة.',
      kindLabel: 'نوع الاستشارة', kinds: P.KINDS,
      head: ['اليوم / التاريخ', 'نوع الاستشارة', 'المشكلة', 'الملاحظة', 'مصدر الإحالة'],
      cells: function (r) { return [esc(U.fullDay(r.day)), '<span class="tag' + (r.kind === 'urgent' ? ' red' : '') + '">' + P.KINDS[r.kind] + '</span>', P.text(r.problem), P.text(r.note), esc(P.SOURCES[r.source])]; },
      textHead: ['اليوم / التاريخ', 'نوع الاستشارة', 'المشكلة', 'الملاحظة', 'مصدر الإحالة'],
      textRow: function (r) { return [U.fullDay(r.day), P.KINDS[r.kind], r.problem, r.note, P.SOURCES[r.source]]; },
      form: [{ k: 'day', label: 'التاريخ', type: 'date', required: true }, { k: 'kind', label: 'نوع الاستشارة', type: 'select', options: P.opts(P.KINDS) },
        { k: 'source', label: 'مصدر الإحالة', type: 'select', options: P.opts(P.SOURCES), full: true }, { k: 'problem', label: 'المشكلة', type: 'textarea', full: true, required: true }, { k: 'note', label: 'الملاحظة', type: 'textarea', full: true }],
      blank: function () { return { day: U.today(), kind: 'individual', source: 'self', problem: '', note: '' }; },
      values: function (r) { return r; },
      acts: function () { return write ? '<button type="button" class="btn sm" data-act="session">فتح جلسة</button><button type="button" class="btn sm" data-act="follow">إضافة للمتابعة</button><button type="button" class="btn sm" data-act="edit">تعديل</button><button type="button" class="btn sm danger" data-act="delete">حذف</button>' : ''; },
      on: function (act, r) { F.go('psych', { tab: act === 'session' ? 'sessions' : 'followups', student: r.student_id }); },
    });
  };

  // ---------- المتابعة ----------
  P.tabs.followups = function (box, q) {
    return P.list(box, q, {
      tab: 'followups', table: 'psych_followups', student: true, title: 'سجل المتابعة', noun: 'قيد متابعة', add: '+ قيد متابعة', none: 'لا حالات مسجَّلة.',
      kindLabel: 'نوع المشكلة', kinds: P.PROBLEMS,
      head: ['اليوم / التاريخ', 'نوع المشكلة', 'الملاحظة'],
      cells: function (r) { return [esc(U.fullDay(r.day)), '<span class="tag">' + P.PROBLEMS[r.problem] + '</span>', P.text(r.note)]; },
      textHead: ['اليوم / التاريخ', 'نوع المشكلة', 'الملاحظة'],
      textRow: function (r) { return [U.fullDay(r.day), P.PROBLEMS[r.problem], r.note]; },
      form: [{ k: 'day', label: 'التاريخ', type: 'date', required: true }, { k: 'problem', label: 'نوع المشكلة', type: 'select', options: P.opts(P.PROBLEMS) }, { k: 'note', label: 'الملاحظة', type: 'textarea', full: true }],
      blank: function () { return { day: U.today(), problem: 'psych', note: '' }; },
      values: function (r) { return r; },
    });
  };

  // ---------- الإحصائيات ----------
  P.tabs.stats = function (box) {
    var f = state.stats = state.stats || { from: U.yearStart(), to: '' };
    return Promise.all(['psych_consultations', 'psych_followups', 'psych_sessions', 'psych_groups'].map(P.load)).then(function (r) {
      box.innerHTML = '<div class="filters"><label class="field"><span>من</span><input type="date" data-f="from" value="' + f.from + '"></label><label class="field"><span>إلى</span><input type="date" data-f="to" value="' + f.to + '"></label></div>' +
        '<div class="af-tools"><div class="actions"><button type="button" class="btn" data-print>طباعة</button><button type="button" class="btn" data-xlsx>Excel</button></div></div><div data-out></div>';
      var rows = [];
      function draw() {
        var s = P.stats({ consultations: r[0], followups: r[1], sessions: r[2], groups: r[3] }, f);
        var kinds = Object.keys(P.KINDS).map(function (k) { return [P.KINDS[k], s.byKind[k]]; }), sources = Object.keys(P.SOURCES).map(function (k) { return [P.SOURCES[k], s.bySource[k]]; });
        var totals = [['إجمالي الاستشارات', s.consultations], ['حالات المتابعة المسجلة', s.followups], ['الجلسات الفردية', s.sessions], ['منها معتمدة', s.sessionsApproved], ['حصص التوجيه', s.groups], ['منها معتمدة', s.groupsApproved]];
        rows = [['البيان', 'العدد']].concat(totals.slice(0, 2), [['الجلسات الفردية', s.sessions], ['الجلسات الفردية المعتمدة', s.sessionsApproved], ['حصص التوجيه الجمعي', s.groups], ['حصص التوجيه المعتمدة', s.groupsApproved]],
          kinds.map(function (x) { return ['استشارة: ' + x[0], x[1]]; }), sources.map(function (x) { return ['إحالة: ' + x[0], x[1]]; }));
        function card(title, head, list) { return '<div class="card"><h3>' + title + '</h3>' + U.table([head, 'العدد'], list.map(function (x) { return [esc(x[0]), F.n(x[1])]; })) + '</div>'; }
        box.querySelector('[data-out]').innerHTML = U.stats(totals) + card('حسب نوع الاستشارة', 'نوع الاستشارة', kinds) + card('حسب مصدر الإحالة', 'مصدر الإحالة', sources);
      }
      box.querySelectorAll('[data-f]').forEach(function (c) { c.oninput = function () { f[c.dataset.f] = c.value; draw(); }; });
      box.querySelector('[data-print]').onclick = function () { U.printTable('ملخص إحصائيات الدعم النفسي', rows[0], rows.slice(1), { info: [P.UNIT, P.period(f)].filter(Boolean) }); };
      box.querySelector('[data-xlsx]').onclick = function (e) { var b = e.target; b.disabled = true; F.exportXlsx('إحصائيات-الدعم-النفسي', 'ملخص إحصائيات الدعم النفسي', rows).then(function () { b.disabled = false; }); };
      draw();
    });
  };
})();
