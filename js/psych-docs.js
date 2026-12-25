// الدعم النفسي: الجلسات الفردية وحصص التوجيه الجمعي: الإدخال، والاعتماد (set_psych_status)، ومطبوعة النموذج.
// ما أُرسل أو اعتُمد لا يُعدَّل ولا يُحذف؛ القاعدة تفرض ذلك (supabase/17_permissions.sql).
(function () {
  var F = FG, esc = F.esc, P = F.PSY, U = F.AFF, sb = function () { return F.S.sb; };
  var GONE = 'تغيّر هذا السجل أو أُرسل للاعتماد أو حُذف بعد أن فتحته. انسخ ما كتبت ثم حدّث الصفحة.';
  var TITLE = { session: 'نموذج جلسة إرشاد فردي', group: 'نموذج حصة توجيه جمعي' };

  P.actions = function (row) {
    var write = F.has('psych.write') && row.status === 'draft', boss = F.has('psych.approve'), out = [write ? 'edit' : 'view'];
    if (write) out.push('send', 'delete');
    if (boss && row.status === 'review') out.push('approve');
    if (boss && row.status !== 'draft') out.push('return');
    return out.concat('print');
  };

  // متن المطبوعة بأقسام نموذج الوحدة الأصلي
  P.docHtml = function (kind, r, student) {
    function kv(list) { return '<table class="psy-kv">' + list.map(function (x) { return '<tr><th>' + x[0] + '</th><td>' + esc(x[1]) + '</td></tr>'; }).join('') + '</table>'; }
    var day = [['اليوم', U.dayName(r.day)], ['التاريخ', F.fmtDate(r.day)]];
    var basics = kind === 'session' ? [['الاسم', student.name], ['الصف', r.section_name]].concat(day, [['مجال الجلسة', P.DOMAINS[r.domain]]])
      : day.concat([['الصف', r.section_names], ['الموضوع', r.topic]]);
    var parts = kind === 'session' ? [['ثانياً: الهدف من الجلسة', r.goal], ['ثالثاً: الفنيات المستخدمة', r.techniques], ['رابعاً: سير الجلسة', r.process], ['خامساً: التوصيات', r.recommendations]]
      : [['ثانياً: الأهداف', r.goals], ['ثالثاً: الأدوات المستخدمة', r.tools], ['رابعاً: النقاط التي تم مناقشتها', r.points], ['خامساً: التوصيات', r.recommendations]];
    var done = r.status === 'approved';
    return '<p class="pr-meta">' + P.UNIT + '</p><h3>أولاً: البيانات الأساسية</h3>' + kv(basics) +
      parts.map(function (x) { return '<h3>' + x[0] + '</h3><div class="psy-part">' + esc(x[1]) + '</div>'; }).join('') +
      (done && r.approved_at ? '<p class="psy-ok">تاريخ الاعتماد: ' + F.fmtDate(U.dayOf(r.approved_at)) + '</p>' : '') +
      U.signs([['المشرفة التربوية', r.sent_by || r.created_by_name], ['اعتماد مدير المركز', done ? r.approved_by : U.principal()]]);
  };
  function print(kind, r) {
    var s = kind === 'session' ? U.student(r.student_id) : null;
    F.printReport(TITLE[kind], P.docHtml(kind, r, s), { cls: 'af-sheet psy-doc', file: TITLE[kind] + ' - ' + (s ? s.name : F.fmtDate(r.day).replace(/\//g, '-')) });
  }

  var LABEL = { edit: 'تعديل', view: 'عرض', send: 'إرسال للاعتماد', delete: 'حذف', approve: 'اعتماد', 'return': 'إعادة للتحرير', print: 'طباعة' };
  function buttons(r) {
    return P.actions(r).map(function (a) { return '<button type="button" class="btn sm' + (a === 'delete' ? ' danger' : a === 'send' || a === 'approve' ? ' primary' : '') + '" data-act="' + a + '">' + LABEL[a] + '</button>'; }).join('');
  }
  function status(r) {
    return '<span class="tag ' + { draft: 'gray', review: 'amber', approved: 'green' }[r.status] + '">' + P.STATUS[r.status] + '</span>' +
      (r.approver_note ? '<div class="psy-note">ملاحظة المدير: ' + esc(r.approver_note) + '</div>' : '');
  }

  function move(kind, r, to, note, done, button) {
    button.disabled = true;
    sb().rpc('set_psych_status', { p_kind: kind, p_id: r.id, p_to: to, p_note: note, p_seen: r.updated_at }).then(U.ok)
      .then(function () { U.after(done); })
      .catch(function (e) { alert('تعذّر التنفيذ: ' + P.message(e)); U.reload(); });
  }
  function on(D, kind) {
    return function (act, r, b) {
      if (act === 'print') print(kind, r);
      if (act === 'view') {
        F.openEditor({ title: TITLE[kind], sub: (kind === 'session' ? U.student(r.student_id).name + ' — ' + r.section_name : r.section_names) + ' · ' + P.STATUS[r.status], readonly: true,
          groups: [{ fields: D.form.concat(r.approver_note ? [{ k: 'approver_note', label: 'ملاحظة المدير', type: 'textarea', full: true }] : []) }], values: r });
      }
      if (act === 'send' && confirm('سيُرسل السجل إلى المدير للاعتماد، ولن يمكن تعديله ما لم يُعده إليك. هل تريد المتابعة؟')) move(kind, r, 'review', '', 'أُرسل للاعتماد.', b);
      if (act === 'approve' && confirm('هل تعتمد هذا السجل؟ اقرأه من زر «عرض» قبل الاعتماد.')) move(kind, r, 'approved', '', 'اعتُمد السجل.', b);
      if (act === 'return') {
        var note = prompt('ما المطلوب تعديله؟ تظهر الملاحظة للمشرفة.');
        if (note === null) return;
        if (!note.trim()) { alert('اكتب ملاحظة تبيّن المطلوب تعديله'); return; }
        move(kind, r, 'draft', note.trim(), 'أُعيد للتحرير.', b);
      }
    };
  }
  function area(k, label) { return { k: k, label: label, type: 'textarea', full: true }; }

  P.tabs.sessions = function (box, q) {
    var D = {
      tab: 'sessions', table: 'psych_sessions', student: true, title: 'سجل جلسات الإرشاد الفردي', noun: 'جلسة إرشاد فردي', add: '+ جلسة فردية', none: 'لا جلسات مسجَّلة.', gone: GONE,
      kindLabel: 'مجال الجلسة', kinds: P.DOMAINS,
      head: ['اليوم / التاريخ', 'المجال', 'الهدف', 'الحالة'],
      cells: function (r) { return [esc(U.fullDay(r.day)), '<span class="tag">' + P.DOMAINS[r.domain] + '</span>', P.text(r.goal), status(r)]; },
      textHead: ['اليوم / التاريخ', 'المجال', 'الهدف', 'التوصيات', 'الحالة'],
      textRow: function (r) { return [U.fullDay(r.day), P.DOMAINS[r.domain], r.goal, r.recommendations, P.STATUS[r.status]]; },
      form: [{ k: 'day', label: 'التاريخ', type: 'date', required: true }, { k: 'domain', label: 'مجال الجلسة', type: 'select', options: P.opts(P.DOMAINS) },
        area('goal', 'الهدف من الجلسة'), area('techniques', 'الفنيات المستخدمة'), area('process', 'سير الجلسة'), area('recommendations', 'التوصيات')],
      blank: function () { return { day: U.today(), domain: 'psych', goal: '', techniques: '', process: '', recommendations: '' }; },
      values: function (r) { return r; },
      acts: buttons,
    };
    D.on = on(D, 'session');
    return P.list(box, q, D);
  };

  P.tabs.groups = function (box, q) {
    var D = {
      tab: 'groups', table: 'psych_groups', student: false, title: 'سجل حصص التوجيه الجمعي', noun: 'حصة توجيه جمعي', add: '+ حصة توجيه', none: 'لا حصص مسجَّلة.', gone: GONE,
      kindLabel: 'الحالة', kinds: P.STATUS,
      head: ['اليوم / التاريخ', 'الصف', 'الموضوع', 'الحالة'],
      cells: function (r) { return [esc(U.fullDay(r.day)), esc(r.section_names), P.text(r.topic), status(r)]; },
      textHead: ['اليوم / التاريخ', 'الصف', 'الموضوع', 'التوصيات', 'الحالة'],
      textRow: function (r) { return [U.fullDay(r.day), r.section_names, r.topic, r.recommendations, P.STATUS[r.status]]; },
      form: [{ k: 'day', label: 'التاريخ', type: 'date', required: true }, { k: 'topic', label: 'الموضوع', full: true, required: true },
        area('goals', 'الأهداف'), area('tools', 'الأدوات المستخدمة'), area('points', 'النقاط التي تم مناقشتها'), area('recommendations', 'التوصيات')],
      blank: function () { return { day: U.today(), topic: '', goals: '', tools: '', points: '', recommendations: '' }; },
      values: function (r) { return r; },
      acts: buttons,
      // الصف: شعبة أو أكثر
      mount: function (dlg, rec) {
        var chosen = rec ? rec.section_ids : [], list = U.sections();
        F.S.data.sections.forEach(function (x) { if (chosen.indexOf(x.id) > -1 && list.indexOf(x) < 0) list = list.concat(x); });
        var holder = document.createElement('fieldset'); holder.className = 'full psy-secs';
        holder.innerHTML = '<legend>الصف *</legend>' + list.map(function (x) { return '<label><input type="checkbox" value="' + esc(x.id) + '"' + (chosen.indexOf(x.id) > -1 ? ' checked' : '') + '> ' + esc(x.name) + '</label>'; }).join('');
        dlg.querySelector('.ed-body').prepend(holder);
        return function () { return { section_ids: [].map.call(holder.querySelectorAll('input:checked'), function (c) { return c.value; }) }; };
      },
    };
    // «عرض» يبدأ بالشعب، وهي ليست من حقول نموذج الإدخال
    D.on = on(Object.assign({}, D, { form: [{ k: 'section_names', label: 'الصف', full: true }].concat(D.form) }), 'group');
    return P.list(box, q, D);
  };
})();
