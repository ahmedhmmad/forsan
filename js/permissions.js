// قائمة الصلاحيات وأسماؤها، ونافذة صلاحيات الشخص، وتبويب المجموعات في شاشة المستخدمين.
// الفحص الفعلي في القاعدة (supabase/17_permissions.sql). المفاتيح وما تحتاجه كل صلاحية هنا مطابقة لدالة perm_catalog فيه: أي تعديل يكون في الملفين معًا.
(function () {
  var F = FG, esc = F.esc;

  // [المفتاح، الاسم، ما لا تعمل بدونه]
  var CATALOG = [
    ['الطلاب: البيانات', [
      ['students.view', 'الاطلاع على قائمة الطلاب وهواتف أولياء الأمور', ''],
      ['students.file', 'الاطلاع على ملف الطالب الكامل (الهوية والصحة والوضع المادي)', 'students.view'],
      ['students.add', 'إضافة طالب جديد', 'students.view students.file'],
      ['students.edit', 'تعديل بيانات الطالب ونقله وإيقافه وتفعيله', 'students.view students.file'],
    ]],
    ['الطلاب: الحضور والمتابعة', [
      ['affairs.view', 'الاطلاع على الحضور والإجازات والأذونات والمخالفات', 'students.view'],
      ['affairs.attendance', 'تسجيل الحضور والغياب', 'students.view affairs.view'],
      ['affairs.clear', 'إلغاء تسجيل يوم كامل لشعبة', 'students.view affairs.view affairs.attendance'],
      ['affairs.leaves', 'إضافة الإجازات والفصل المؤقت وتعديلها وحذفها', 'students.view affairs.view'],
      ['affairs.permits', 'إضافة أذونات التأخير والمغادرة وتعديلها وحذفها', 'students.view affairs.view'],
      ['affairs.discipline', 'إضافة المخالفات والإنذارات وتعديلها وحذفها', 'students.view affairs.view'],
      ['affairs.messages', 'رسائل واتساب لأولياء الأمور والعاملين (إرسال وأرشيف وقوالب)', 'students.view affairs.view'],
    ]],
    ['العاملون', [
      ['staff.view', 'الاطلاع على قائمة العاملين وهواتفهم', ''],
      ['staff.private', 'الاطلاع على ملف العامل (الهوية والعنوان والحالة الاجتماعية والصحية)', 'staff.view'],
      ['staff.add', 'إضافة عامل جديد', 'staff.view staff.private'],
      ['staff.edit', 'تعديل بيانات العاملين', 'staff.view staff.private'],
      ['staff.att_view', 'الاطلاع على دوام العاملين', 'staff.view'],
      ['staff.attendance', 'تسجيل دوام العاملين', 'staff.view staff.att_view'],
    ]],
    ['الإجازات', [
      ['leave.own', 'طلب إجازة لنفسه (للمعلم)', ''],
      ['leave.approve', 'البتّ في طلبات الإجازة', 'staff.view'],
    ]],
    ['الدرجات والتقارير', [
      ['grades.own', 'رصد درجات الشعب والمواد المكلَّف بها فقط (للمعلم)', ''],
      ['grades.view', 'الاطلاع على درجات كل الشعب والأوائل ومتابعة الرصد', 'students.view'],
      ['grades.enter', 'رصد الدرجات وتعديلها في كل الشعب والمواد', 'students.view grades.view'],
      ['grades.config', 'إعداد بنود الدرجات', 'students.view grades.view'],
      ['reports.view', 'شاشة التقارير (كشوف من ملفات الطلاب)', 'students.view students.file'],
    ]],
    ['الإشراف', [
      ['supervision.view', 'الاطلاع على الزيارات الإشرافية وتقييم المعلمين', 'staff.view'],
      ['supervision.write', 'كتابة الزيارات والتقييمات وإرسالها للاعتماد', 'staff.view supervision.view'],
      ['supervision.approve', 'اعتماد الزيارات والتقييمات ونشرها', 'staff.view supervision.view'],
      ['supervision.settings', 'تحديد ما يظهر للمعلم وإخفاء تقييم منشور', 'staff.view supervision.view'],
      ['supervision.own', 'شاشة «تقييمي»: تقييمه المنشور فقط (للمعلم)', ''],
    ]],
    ['النماذج', [
      ['forms.view', 'الاطلاع على النماذج الصادرة وطباعتها', 'students.view'],
      ['forms.issue', 'إصدار النماذج وتعديلها وحذفها', 'students.view forms.view'],
    ]],
    ['الدعم النفسي (سجلات سرية)', [
      ['psych.view', 'الاطلاع على الاستشارات والجلسات وحصص التوجيه وسجل المتابعة', 'students.view'],
      ['psych.write', 'إدخال السجلات وتعديلها وحذفها وإرسالها للاعتماد', 'students.view psych.view'],
      ['psych.approve', 'اعتماد الجلسات وحصص التوجيه وإعادتها للتحرير', 'students.view psych.view'],
    ]],
  ];
  var KEYS = [], LABEL = {}, NEEDS = {};
  CATALOG.forEach(function (s) { s[1].forEach(function (p) { KEYS.push(p[0]); LABEL[p[0]] = p[1]; NEEDS[p[0]] = p[2] ? p[2].split(' ') : []; }); });

  // صلاحيات المجموعات الأساسية كما يضعها الملف 17 أول مرة. تُستعمل فقط قبل تشغيله، ليعمل الموقع كما كان
  F.PERM_DEFAULTS = {
    manager: ['students.view', 'students.file', 'affairs.view', 'staff.view', 'staff.private', 'grades.view', 'reports.view', 'supervision.view', 'supervision.approve', 'staff.att_view', 'leave.approve', 'psych.view', 'psych.approve', 'forms.view', 'forms.issue'],
    supervisor: ['students.view', 'affairs.view', 'staff.view', 'supervision.view', 'supervision.write', 'psych.view', 'psych.write'],
    registrar: ['students.view', 'affairs.view', 'affairs.attendance', 'affairs.leaves', 'affairs.permits', 'affairs.discipline', 'affairs.messages', 'staff.view', 'staff.att_view', 'staff.attendance', 'forms.view', 'forms.issue'],
    teacher: ['grades.own', 'supervision.own', 'leave.own'],
  };
  F.PERMS = { catalog: CATALOG, keys: KEYS, needs: NEEDS, label: LABEL };

  function within(list) { return function (k) { return list.indexOf(k) > -1; }; }
  // ما يعمل فعلًا من القائمة: تسقط كل صلاحية ينقصها شيء مما تحتاجه
  function working(list) { return KEYS.filter(function (k) { return within(list)(k) && NEEDS[k].every(within(list)); }); }
  // صلاحيات شخص له مجموعة أو أكثر: { base: من مجموعاته، now: بعد ما فُعّل له وعُطّل عنه }
  F.permsOf = function (p, groups) {
    var on = p.perm_on || [], off = p.perm_off || [], base = [], now = [];
    [p.role].concat(p.extra_roles || []).forEach(function (r) {
      var g = groups.find(function (x) { return x.key === r; }); if (!g) return;
      base = base.concat(working(g.perms));
      now = now.concat(working(g.perms.concat(on).filter(function (k) { return off.indexOf(k) < 0; })));
    });
    return { base: KEYS.filter(within(base)), now: KEYS.filter(within(now)) };
  };

  function count(k) { return k === 0 ? 'بلا صلاحيات' : k === KEYS.length ? 'كل الصلاحيات (' + k + ')' : F.plural(k, 'صلاحية واحدة', 'صلاحيتان', 'صلاحيات', 'صلاحية'); }
  function accounts(k) { return k ? F.plural(k, 'حساب واحد', 'حسابان', 'حسابات', 'حسابًا') : 'لا حسابات'; }

  // ---------- نافذة الاختيار ----------
  // o: { title, sub, note, name: {value, readonly}, copy: [مجموعات]، on: [مفاتيح]، base: [صلاحيات المجموعة] للشخص، save(مفاتيح, اسم) ← Promise<{error}> }
  function openPerms(o) {
    var dlg = document.createElement('dialog'), on = {};
    dlg.className = 'ed-dlg pm-dlg';
    function start(list) { on = {}; working(list).forEach(function (k) { on[k] = 1; }); }
    start(o.on);
    dlg.innerHTML = '<form class="ed-form" novalidate><div class="dlg-head"><div><h3>' + esc(o.title) + '</h3>' + (o.sub ? '<small>' + esc(o.sub) + '</small>' : '') + '</div><button type="button" class="dlg-x" aria-label="إغلاق">×</button></div>' +
      '<div class="ed-body pm-body">' +
        (o.name ? '<label class="ed-f"><span>اسم المجموعة *</span><input id="pm-name" maxlength="60" value="' + esc(o.name.value) + '"' + (o.name.readonly ? ' disabled' : '') + ' placeholder="مثل: نائب مدير"></label>' : '') +
        (o.copy ? '<label class="ed-f"><span>ابدأ من صلاحيات مجموعة (اختياري)</span><select id="pm-copy"><option value="">— من الصفر —</option>' + o.copy.map(function (g) { return '<option value="' + esc(g.key) + '">' + esc(g.name) + '</option>'; }).join('') + '</select></label>' : '') +
        (o.note ? '<p class="save-state full">' + esc(o.note) + '</p>' : '') +
        CATALOG.map(function (s) {
          return '<fieldset class="pm-sec"><legend>' + esc(s[0]) + '</legend>' + s[1].map(function (p) {
            return '<label class="pm-p"><input type="checkbox" value="' + p[0] + '"><span>' + esc(p[1]) + '</span><i></i></label>';
          }).join('') + '</fieldset>';
        }).join('') + '</div>' +
      '<div class="alert pm-say" role="status" hidden></div>' +
      '<div class="ed-foot"><button class="btn primary" type="submit">حفظ الصلاحيات</button>' + (o.base ? '<button type="button" class="btn" data-reset>إعادة إلى صلاحيات المجموعة</button>' : '') + '<button type="button" class="btn" data-cancel>إلغاء</button><span class="save-state" data-n></span></div></form>';
    document.body.appendChild(dlg);
    var say = dlg.querySelector('.pm-say'), save = dlg.querySelector('[type=submit]');
    function tell(t, bad) { say.textContent = t; say.hidden = !t; say.className = 'alert pm-say' + (bad ? ' bad' : ''); }
    function list() { return KEYS.filter(function (k) { return on[k]; }); }
    function draw() {
      dlg.querySelectorAll('.pm-p').forEach(function (l) {
        var i = l.querySelector('input'), k = i.value, inBase = o.base && o.base.indexOf(k) > -1, tag = l.querySelector('i');
        i.checked = !!on[k];
        var st = !o.base || !!on[k] === inBase ? '' : on[k] ? 'مفعّلة لهذا الشخص' : 'معطّلة لهذا الشخص';
        tag.textContent = st; tag.className = st ? 'tag ' + (on[k] ? 'green' : 'red') : '';
      });
      dlg.querySelector('[data-n]').textContent = count(list().length);
      var r = dlg.querySelector('[data-reset]'); if (r) r.disabled = list().join() === o.base.join();
    }
    dlg.querySelector('.pm-body').onchange = function (e) {
      var k = e.target.value, also = [];
      if (e.target.id === 'pm-copy') { var g = o.copy.find(function (x) { return x.key === k; }); start(g ? g.perms : []); tell(''); return draw(); }
      if (e.target.type !== 'checkbox') return;
      if (e.target.checked) { on[k] = 1; NEEDS[k].forEach(function (x) { if (!on[x]) { on[x] = 1; also.push(x); } }); }
      else { delete on[k]; KEYS.forEach(function (x) { if (on[x] && NEEDS[x].indexOf(k) > -1) { delete on[x]; also.push(x); } }); }
      tell(also.length ? (e.target.checked ? 'فُعّل معها ما لا تعمل بدونه: ' : 'عُطّل معها ما يعتمد عليها: ') + also.map(function (x) { return '«' + LABEL[x] + '»'; }).join('، ') : '');
      draw();
    };
    function close() { dlg.close(); }
    dlg.querySelector('.dlg-x').onclick = close; dlg.querySelector('[data-cancel]').onclick = close;
    dlg.addEventListener('close', function () { dlg.remove(); });
    if (o.base) dlg.querySelector('[data-reset]').onclick = function () { start(o.base); tell(''); draw(); };
    dlg.querySelector('form').onsubmit = function (e) {
      e.preventDefault();
      var name = o.name ? dlg.querySelector('#pm-name').value.trim() : '';
      if (o.name && !name) { dlg.querySelector('#pm-name').focus(); return tell('اكتب اسم المجموعة', true); }
      save.disabled = true; save.textContent = 'جارٍ الحفظ…';
      function fail(x) { save.disabled = false; save.textContent = 'حفظ الصلاحيات'; tell('لم تُحفظ: ' + (x.message || x), true); }
      o.save(list(), name).then(function (r) { if (r.error) return fail(r.error); close(); o.done(); }, fail);
    };
    draw(); dlg.showModal();
    var first = dlg.querySelector('#pm-name:not([disabled])'); if (first) first.focus();
  }

  // ---------- صلاحيات شخص ----------
  F.editUserPerms = function (p, groups, done) {
    var x = F.permsOf(p, groups), names = [p.role].concat(p.extra_roles || []).map(function (r) { return F.ROLES[r] || r; });
    openPerms({
      title: 'صلاحيات ' + (p.full_name || F.shownName(p.email)), sub: 'المجموعة: ' + names.join(' + '), on: x.now, base: x.base,
      note: 'فعّل أو عطّل ما تريد لهذا الشخص وحده، ولا تتأثر بقية المجموعة.' + (names.length > 1 ? ' له أكثر من مجموعة، فتظهر هنا صلاحياتها مجتمعة.' : ''),
      save: function (list) {
        return F.S.sb.rpc('set_user_perms', { target: p.id, p_on: list.filter(function (k) { return x.base.indexOf(k) < 0; }), p_off: x.base.filter(function (k) { return list.indexOf(k) < 0; }) });
      },
      done: done,
    });
  };
  // ملخص ما يخص الشخص دون مجموعته، لزر الصلاحيات في الجدول
  F.permsBadge = function (p, groups) {
    var x = F.permsOf(p, groups), a = x.now.filter(function (k) { return x.base.indexOf(k) < 0; }).length, b = x.base.filter(function (k) { return x.now.indexOf(k) < 0; }).length;
    return (a ? ' <span class="tag green" title="صلاحيات مفعّلة لهذا الشخص وحده">+' + a + '</span>' : '') + (b ? ' <span class="tag red" title="صلاحيات معطّلة لهذا الشخص وحده">−' + b + '</span>' : '');
  };

  // ---------- تبويب المجموعات ----------
  F.groupsTab = function (box, groups, profiles, done) {
    function users(g) { return profiles.filter(function (p) { return p.role === g.key || (p.extra_roles || []).indexOf(g.key) > -1; }).length; }
    function summary(g) {
      var w = working(g.perms);
      return CATALOG.map(function (s) { var k = s[1].filter(function (p) { return w.indexOf(p[0]) > -1; }).length; return k ? '<span class="tag gray">' + esc(s[0]) + ' ' + k + '/' + s[1].length + '</span>' : ''; }).filter(Boolean).join(' ') || '<span class="save-state">بلا صلاحيات</span>';
    }
    box.innerHTML = '<div class="pm-top"><p class="save-state">لكل مجموعة صلاحيات يأخذها كل من يُنسب إليها. تعديل المجموعة يسري على حساباتها فورًا، ويظهر لمن هو داخل الموقع عند تحديث الصفحة.</p><button type="button" class="btn primary" data-new>+ مجموعة جديدة</button></div>' +
      '<div class="table-wrap u-wrap"><table class="t g-table"><thead><tr><th>المجموعة</th><th>الحسابات</th><th>الصلاحيات</th><th></th></tr></thead><tbody>' +
      '<tr><td class="nm">' + esc(F.ROLES.superadmin) + '</td><td class="pm-n">' + accounts(profiles.filter(function (p) { return p.role === 'superadmin'; }).length) + '</td><td>كل الصلاحيات، ومعها إدارة المستخدمين والمجموعات والنسخ الاحتياطي</td><td><span class="save-state">لا تُعدَّل</span></td></tr>' +
      groups.map(function (g) {
        return '<tr data-g="' + esc(g.key) + '"><td class="nm">' + esc(g.name) + (g.builtin ? '' : ' <span class="tag">جديدة</span>') + '</td><td class="pm-n">' + accounts(users(g)) + '</td><td class="pm-sum">' + summary(g) + '</td>' +
          '<td style="white-space:nowrap"><button type="button" class="btn sm primary" data-edit>تعديل</button> <button type="button" class="btn sm" data-copy>نسخ</button>' + (g.builtin ? '' : ' <button type="button" class="btn sm danger" data-del>حذف</button>') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    function edit(g, from) {
      var k = g ? users(g) : 0;
      openPerms({
        title: g ? 'صلاحيات مجموعة «' + g.name + '»' : 'مجموعة جديدة', sub: g ? (k ? 'يسري التعديل على ' + accounts(k) : 'لا حسابات في هذه المجموعة بعد') : 'بعد الحفظ تظهر في قائمة المجموعات أمام كل حساب',
        name: { value: g ? g.name : from ? from.name + ' (نسخة)' : '', readonly: !!g && g.builtin }, copy: g || from ? null : groups, on: (g || from || { perms: [] }).perms,
        note: g && g.builtin ? 'مجموعة أساسية: تُعدَّل صلاحياتها ولا يتغير اسمها.' : '',
        save: function (list, name) { return F.S.sb.rpc('save_group', { p_key: g ? g.key : '', p_name: name, p_perms: list }); }, done: done,
      });
    }
    box.onclick = function (e) {
      var b = e.target.closest('button'), tr = e.target.closest('tr[data-g]'); if (!b) return;
      if ('new' in b.dataset) return edit(null);
      var g = tr && groups.find(function (x) { return x.key === tr.dataset.g; }); if (!g) return;
      if ('edit' in b.dataset) edit(g);
      if ('copy' in b.dataset) edit(null, g);
      if ('del' in b.dataset) {
        if (users(g)) return alert('المجموعة «' + g.name + '» فيها ' + accounts(users(g)) + '. انقلهم إلى مجموعة أخرى ثم احذفها.');
        if (!confirm('حذف المجموعة «' + g.name + '»؟')) return;
        b.disabled = true;
        F.S.sb.rpc('delete_group', { p_key: g.key }).then(function (r) { if (r.error) { b.disabled = false; return alert('لم تُحذف: ' + r.error.message); } done(); });
      }
    };
  };

  // إنشاء حساب دخول. الدالة create-user تعرف المجموعات الأساسية فقط، فالحساب بمجموعة جديدة يُنشأ معلَّقًا ثم تُحدَّد مجموعته
  F.createAccount = function (b) {
    var known = b.role === 'superadmin' || b.role in F.PERM_DEFAULTS;
    return F.S.sb.functions.invoke('create-user', { body: known ? b : Object.assign({}, b, { role: 'pending' }) }).then(function (r) {
      if (r.error || known) return r;
      return F.S.sb.rpc('set_user_role', { target: r.data.id, new_role: b.role, new_name: b.full_name || '', new_staff: b.staff_id || '' }).then(function (x) {
        return x.error ? { error: { created: true, message: 'أُنشئ الحساب «بانتظار التفعيل» ولم تُحفظ مجموعته: ' + x.error.message + '. حدّدها من شاشة المستخدمين.' } } : r;
      });
    });
  };
})();
