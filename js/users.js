// شاشة المستخدمين (المدير العام فقط): تفعيل الحسابات وتحديد مجموعتها وصلاحياتها وربطها بسجل عامل، وتكليف المعلمين بالشعب والمواد. والمجموعات في تبويبها (js/permissions.js).
// الحسابات تُنشأ من هنا (Edge Function «create-user»، للمدير العام فقط) أو من Supabase › Authentication › Users فتظهر «بانتظار التفعيل». الصلاحيات الفعلية تفرضها RLS.
(function () {
  var F = FG, esc = F.esc, n = F.n, draw = 0;   // draw: رقم آخر فتح للشاشة، فلا تُكتب نتيجة متأخرة فوق شاشة أخرى

  F.register('users', function (app, q) {
    if (F.S.local) { app.innerHTML = '<div class="page-head"><div><h2>المستخدمون</h2></div></div><div class="card empty">إدارة المستخدمين تحتاج الربط بـ Supabase (docs/SETUP.md). الوضع المحلي بلا حسابات.</div>'; return; }
    var sb = F.S.sb, d = F.S.data, profiles = [], assigns = [], groups = F.S.groups, open = null, showNew = false, tab = q && q.tab === 'groups' ? 'groups' : 'accounts', me = ++draw;
    function left() { return me !== draw || F.S.current !== 'users'; }
    function opt(v, l, cur) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(l) + '</option>'; }
    function err(e) { alert('تعذّر التنفيذ: ' + (e.message || e)); }
    // أكثر من مجموعة للمستخدم الواحد: أساسية (profiles.role) وإضافية (profiles.extra_roles، من 01_foundation.sql)
    function keys() { return groups.map(function (g) { return g.key; }); }
    function hasExtra() { return !profiles.length || 'extra_roles' in profiles[0]; }
    function extras(p) { return keys().filter(function (r) { return r !== p.role && (p.extra_roles || []).indexOf(r) > -1; }); }
    function extraBox(p) {
      if (!hasExtra()) return '';
      var ex = extras(p);
      return '<details class="u-extra"' + (p.role === 'pending' ? ' hidden' : '') + '><summary>' + (ex.length ? '+ ' + esc(ex.map(function (r) { return F.ROLES[r]; }).join(' + ')) : 'مجموعات إضافية') + '</summary>' +
        keys().map(function (r) { return '<label' + (r === p.role ? ' hidden' : '') + '><input type="checkbox" value="' + r + '"' + (ex.indexOf(r) > -1 ? ' checked' : '') + '> ' + esc(F.ROLES[r]) + '</label>'; }).join('') + '</details>';
    }

    var UPGRADE = '<div class="alert" style="margin-bottom:14px"><span>لتفعيل الصلاحيات أو تعطيلها لكل شخص، وإنشاء مجموعات جديدة: شغّل ملف <strong class="num">supabase/17_permissions.sql</strong> في محرر SQL في Supabase، ثم حدّث الصفحة. وحتى ذلك يعمل الموقع بالمجموعات الأساسية كالمعتاد.</span></div>';
    function render() {
      var roles = ['pending', 'superadmin'].concat(keys());
      var head = '<div class="page-head"><div><h2>المستخدمون</h2><p>' + (tab === 'groups' ? 'المجموعات، مثل نائب مدير، وصلاحيات كل منها.' : 'تفعيل الحسابات وتحديد مجموعة كل حساب وصلاحياته. الحسابات الجديدة تظهر «بانتظار التفعيل».' + (hasExtra() ? ' لإعطاء المستخدم أكثر من مهمة افتح «مجموعات إضافية» ثم احفظ.' : '')) + '</p></div>' + (tab === 'groups' ? '' : '<button class="btn primary" id="u-new">+ مستخدم جديد</button>') + '</div>' +
        '<div class="tabs af-tabs" role="tablist">' + [['accounts', 'الحسابات'], ['groups', 'المجموعات']].map(function (t) { return '<a class="tab" role="tab" href="#/users' + (t[0] === 'groups' ? '?tab=groups' : '') + '" aria-selected="' + (t[0] === tab) + '">' + t[1] + '</a>'; }).join('') + '</div>' + (F.S.legacy ? UPGRADE : '');
      if (tab === 'groups') { app.innerHTML = head + '<div id="g-box"></div>'; if (!F.S.legacy) F.groupsTab(F.el('g-box'), groups, profiles, load); return; }
      app.innerHTML = head +
        (hasExtra() ? '' : '<div class="alert">لإعطاء المستخدم أكثر من مجموعة: شغّل ملف <b class="num">supabase/01_foundation.sql</b> مرة أخرى في محرر SQL في Supabase، ثم حدّث الصفحة.</div>') +
        (showNew ? '<form class="card" id="u-form" style="margin-bottom:14px"><div class="filters" style="margin:0 0 8px">' +
          '<label class="field"><span>اسم المستخدم (رقم الهوية)</span><input id="n-email" type="text" required dir="ltr" autocapitalize="none" spellcheck="false"></label>' +
          '<label class="field"><span>الاسم</span><input id="n-name"></label>' +
          '<label class="field"><span>كلمة المرور (8 أحرف على الأقل)</span><input id="n-pass" type="text" minlength="8" required dir="ltr" autocomplete="off"></label>' +
          '<label class="field"><span>المجموعة</span><select id="n-role">' + roles.filter(function (r) { return r !== 'pending'; }).map(function (r) { return opt(r, F.ROLES[r], 'superadmin'); }).join('') + '</select></label></div>' +
          '<button class="btn primary" type="submit" id="n-save">إنشاء الحساب</button> <button class="btn" type="button" id="n-cancel">إلغاء</button> <span class="save-state" id="n-msg"></span></form>' : '') +
        '<div class="table-wrap u-wrap"><table class="t u-table"><thead><tr><th>رقم الهوية (اسم المستخدم)</th><th>الاسم</th><th>المجموعة</th><th>سجل العامل</th><th></th></tr></thead><tbody>' +
        profiles.map(function (p) {
          var mine = assigns.filter(function (a) { return a.user_id === p.id; });
          var row = '<tr data-id="' + p.id + '"><td class="num">' + esc(F.shownName(p.email)) + ' <button class="btn sm u-rename" title="تغيير اسم المستخدم" aria-label="تغيير اسم المستخدم">✎</button> <button class="btn sm u-reset" title="إعادة تعيين كلمة المرور" aria-label="إعادة تعيين كلمة المرور">🔑</button></td><td data-l="الاسم"><input class="cfg-in u-name" value="' + esc(p.full_name) + '"></td>' +
            '<td data-l="المجموعة"><select class="u-role">' + roles.map(function (r) { return opt(r, F.ROLES[r], p.role); }).join('') + '</select>' + extraBox(p) + '</td>' +
            '<td data-l="سجل العامل"><select class="u-staff">' + opt('', '— بلا ربط —', p.staff_id || '') + d.staff.map(function (s) { return opt(s.id, s.name, p.staff_id || ''); }).join('') + '</select></td>' +
            '<td class="u-acts"><button class="btn sm primary u-save">حفظ</button> ' + (F.S.legacy || p.role === 'pending' || p.role === 'superadmin' ? '' : '<button class="btn sm u-perms">الصلاحيات' + F.permsBadge(p, groups) + '</button> ') + (mine.length || F.permsOf(p, groups).now.indexOf('grades.own') > -1 ? '<button class="btn sm u-classes">الشعب والمواد <b class="num">' + mine.length + '</b></button>' : '') + '</td></tr>';
          if (open === p.id) {
            row += '<tr><td colspan="5" style="background:#F6FAFD"><div class="filters" style="margin:0 0 8px">' +
              '<label class="field"><span>الشعبة</span><select class="a-sec">' + d.sections.map(function (s) { return opt(s.id, s.name, ''); }).join('') + '</select></label>' +
              '<label class="field"><span>المادة</span><select class="a-sub">' + F.CFG.SUBJECTS.map(function (s) { return opt(s, s, ''); }).join('') + '</select></label>' +
              '<button class="btn sm primary a-add">تكليف</button></div>' +
              (mine.length ? mine.map(function (a) { return '<span class="tag" style="margin:0 0 6px 6px">' + esc((d.secById[a.section_id] || {}).name || a.section_id) + ' — ' + esc(a.subject) + ' <button class="a-del" data-aid="' + a.id + '" style="border:0;background:none;color:var(--red);cursor:pointer" aria-label="إلغاء التكليف">×</button></span>'; }).join('') : '<span class="save-state">لا تكليفات بعد</span>') + '</td></tr>';
          }
          return row;
        }).join('') + '</tbody></table></div>';
      F.el('u-new').onclick = function () { showNew = !showNew; render(); };
      app.querySelector('.table-wrap').onchange = function (e) {   // المجموعة الأساسية لا تظهر بين الإضافية
        if (!e.target.classList.contains('u-role')) return;
        var box = e.target.parentNode.querySelector('.u-extra'), role = e.target.value; if (!box) return;
        box.hidden = role === 'pending';
        box.querySelectorAll('input').forEach(function (i) { i.parentNode.hidden = i.value === role; if (i.value === role) i.checked = false; });
      };
      var f = F.el('u-form'); if (!f) return;
      F.el('n-cancel').onclick = function () { showNew = false; render(); };
      f.onsubmit = function (e) {
        e.preventDefault();
        var btn = F.el('n-save'), msg = F.el('n-msg'); btn.disabled = true; msg.textContent = 'جارٍ الإنشاء…';
        function fail(text) { if (!btn.isConnected) return; btn.disabled = false; msg.textContent = ''; err(text); }
        var uname = F.el('n-email').value.trim().toLowerCase();
        if (!F.validUser(uname)) { btn.disabled = false; msg.textContent = ''; return err('اسم المستخدم: حروف إنجليزية صغيرة وأرقام ونقطة وشرطة فقط (أو بريد كامل)'); }
        F.createAccount({ email: F.toEmail(uname), full_name: F.el('n-name').value, password: F.el('n-pass').value, role: F.el('n-role').value }).then(function (r) {
          if (r.error && r.error.created) alert(r.error.message);
          if (!r.error || r.error.created) { showNew = false; return load(); }
          var res = r.error.context;   // الاستجابة الأصلية تحمل رسالة الدالة بالعربية
          if (res && res.json) res.json().then(function (j) { fail(j.error || r.error.message); }, function () { fail(r.error.message); });
          else fail(r.error.message);
        });
      };
    }
    function load() {
      if (left()) return;
      app.innerHTML = '<div class="loading">جارٍ التحميل…</div>';
      Promise.all([sb.from('profiles').select('*').order('created_at'), sb.from('teacher_classes').select('*'), F.S.legacy ? { data: groups } : sb.from('user_groups').select('*').order('sort').order('name')]).then(function (r) {
        if (left()) return;
        r.forEach(function (x) { if (x.error) throw x.error; });
        profiles = r[0].data; assigns = r[1].data; groups = F.S.groups = r[2].data;
        groups.forEach(function (g) { F.ROLES[g.key] = g.name; });
        render();
      }).catch(function (e) { if (!left()) app.innerHTML = '<div class="card empty">تعذّر التحميل: ' + esc(e.message) + '</div>'; });
    }
    app.onclick = function (e) {
      var tr = e.target.closest('tr[data-id]'), t = e.target;
      if (t.closest('.u-save') && tr) {
        var id = tr.dataset.id, name = tr.querySelector('.u-name').value, role = tr.querySelector('.u-role').value, staff = tr.querySelector('.u-staff').value;
        if (!name.trim() && staff) { var sp = d.staffById[staff]; if (sp) name = sp.name; }
        var was = extras(profiles.find(function (x) { return x.id === id; })).filter(function (r) { return r !== role; });
        var want = Array.from(tr.querySelectorAll('.u-extra input:checked')).map(function (i) { return i.value; });
        sb.rpc('set_user_role', { target: id, new_role: role, new_name: name, new_staff: staff }).then(function (r) {
          if (r.error) return err(r.error);
          if (role === 'pending' || was.join() === want.join()) return load();
          return sb.rpc('set_extra_roles', { target: id, roles: want }).then(function (r2) {
            if (r2.error) err('حُفظت المجموعة الأساسية، ولم تُحفظ المجموعات الإضافية: ' + r2.error.message);
            else if (id === F.S.user.id) return location.reload();   // غيّر مجموعاته هو: تظهر شاشاتها فورًا
            load();
          });
        });
      } else if (t.closest('.u-perms') && tr) {
        var pp = profiles.find(function (x) { return x.id === tr.dataset.id; }); if (!pp) return;
        var ticked = Array.from(tr.querySelectorAll('.u-extra input:checked')).map(function (i) { return i.value; });
        if (tr.querySelector('.u-role').value !== pp.role || ticked.join() !== extras(pp).join()) return alert('غيّرت مجموعة هذا الحساب ولم تحفظها. احفظ أولًا ثم افتح الصلاحيات.');
        F.editUserPerms(pp, groups, load);
      } else if (t.closest('.u-rename') && tr) {
        var pr = profiles.find(function (x) { return x.id === tr.dataset.id; }); if (!pr) return;
        F.openEditor({
          title: 'تغيير اسم المستخدم', sub: pr.full_name || F.shownName(pr.email), values: { username: F.shownName(pr.email) },
          groups: [{ fields: [{ k: 'username', label: 'اسم المستخدم الجديد (رقم الهوية أو حروف إنجليزية وأرقام)', required: true, dir: 'ltr', full: true }] }],
          onSave: function (v) {
            var u = v.username.toLowerCase();
            if (!F.validUser(u)) return { error: 'اسم المستخدم: حروف إنجليزية صغيرة وأرقام ونقطة وشرطة فقط (أو بريد كامل)' };
            var email = F.toEmail(u); if (email === pr.email) return;
            return sb.functions.invoke('update-username', { body: { user_id: pr.id, email: email } }).then(function (r) {
              if (!r.error) { pr.email = email; render(); return; }
              var res = r.error.context;   // الاستجابة الأصلية تحمل رسالة الدالة بالعربية
              return (res && res.json ? res.json() : Promise.reject()).then(function (j) { return { error: j.error || r.error.message }; }, function () { return { error: r.error.message }; });
            });
          },
        });
      } else if (t.closest('.u-reset') && tr) {
        var rp = profiles.find(function (x) { return x.id === tr.dataset.id; }); if (!rp) return;
        F.openEditor({
          title: 'إعادة تعيين كلمة المرور', sub: (rp.full_name || F.shownName(rp.email)) + ' — سيُلزَم بتغييرها عند أول دخول', values: { password: '123456' },
          groups: [{ fields: [{ k: 'password', label: 'كلمة المرور المؤقتة (6 أحرف على الأقل)', required: true, dir: 'ltr', full: true }] }],
          onSave: function (v) {
            if (v.password.length < 6) return { error: 'كلمة المرور 6 أحرف على الأقل' };
            return sb.functions.invoke('reset-password', { body: { user_id: rp.id, password: v.password } }).then(function (r) {
              if (!r.error) return;
              var res = r.error.context;
              return (res && res.json ? res.json() : Promise.reject()).then(function (j) { return { error: j.error || r.error.message }; }, function () { return { error: r.error.message }; });
            });
          },
        });
      } else if (t.closest('.u-classes') && tr) { open = open === tr.dataset.id ? null : tr.dataset.id; render(); }
      else if (t.closest('.a-add')) {
        var row = t.closest('tr').previousElementSibling;
        sb.from('teacher_classes').insert({ user_id: row.dataset.id, section_id: t.closest('td').querySelector('.a-sec').value, subject: t.closest('td').querySelector('.a-sub').value }).then(function (r) { if (r.error) return err(r.error); load(); });
      } else if (t.closest('.a-del')) {
        sb.from('teacher_classes').delete().eq('id', t.closest('.a-del').dataset.aid).then(function (r) { if (r.error) return err(r.error); load(); });
      }
    };
    load();
  });
})();
