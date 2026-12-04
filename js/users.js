// شاشة المستخدمين (المدير العام فقط): تفعيل الحسابات وتحديد الدور وربطها بسجل عامل، وتكليف المعلمين بالشعب والمواد.
// الحسابات تُنشأ من Supabase › Authentication › Users؛ تظهر هنا بدور «بانتظار التفعيل». الصلاحيات الفعلية تفرضها RLS.
(function () {
  var F = FG, esc = F.esc, n = F.n;

  F.register('users', function (app) {
    if (F.S.local) { app.innerHTML = '<div class="page-head"><div><h2>المستخدمون</h2></div></div><div class="card empty">إدارة المستخدمين تحتاج الربط بـ Supabase (docs/SETUP.md). الوضع المحلي بلا حسابات.</div>'; return; }
    var sb = F.S.sb, d = F.S.data, profiles = [], assigns = [], open = null;
    function opt(v, l, cur) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(l) + '</option>'; }
    function err(e) { alert('تعذّر التنفيذ: ' + (e.message || e)); }

    function render() {
      var roles = ['pending', 'superadmin', 'manager', 'registrar', 'teacher'];
      app.innerHTML = '<div class="page-head"><div><h2>المستخدمون</h2><p>تفعيل الحسابات وتحديد الصلاحيات. الحسابات الجديدة تظهر «بانتظار التفعيل».</p></div></div>' +
        '<div class="table-wrap"><table class="t"><thead><tr><th>البريد</th><th>الاسم</th><th>الدور</th><th>سجل العامل</th><th></th></tr></thead><tbody>' +
        profiles.map(function (p) {
          var mine = assigns.filter(function (a) { return a.user_id === p.id; });
          var row = '<tr data-id="' + p.id + '"><td class="num">' + esc(p.email) + '</td><td><input class="cfg-in u-name" value="' + esc(p.full_name) + '" style="min-width:160px"></td>' +
            '<td><select class="u-role">' + roles.map(function (r) { return opt(r, F.ROLES[r], p.role); }).join('') + '</select></td>' +
            '<td><select class="u-staff">' + opt('', '— بلا ربط —', p.staff_id || '') + d.staff.map(function (s) { return opt(s.id, s.name, p.staff_id || ''); }).join('') + '</select></td>' +
            '<td style="white-space:nowrap"><button class="btn sm primary u-save">حفظ</button> ' + (p.role === 'teacher' ? '<button class="btn sm u-classes">الشعب والمواد <b class="num">' + mine.length + '</b></button>' : '') + '</td></tr>';
          if (open === p.id) {
            row += '<tr><td colspan="5" style="background:#F6FAFD"><div class="filters" style="margin:0 0 8px">' +
              '<label class="field"><span>الشعبة</span><select class="a-sec">' + d.sections.map(function (s) { return opt(s.id, s.name, ''); }).join('') + '</select></label>' +
              '<label class="field"><span>المادة</span><select class="a-sub">' + F.CFG.SUBJECTS.map(function (s) { return opt(s, s, ''); }).join('') + '</select></label>' +
              '<button class="btn sm primary a-add">تكليف</button></div>' +
              (mine.length ? mine.map(function (a) { return '<span class="tag" style="margin:0 0 6px 6px">' + esc((d.secById[a.section_id] || {}).name || a.section_id) + ' — ' + esc(a.subject) + ' <button class="a-del" data-aid="' + a.id + '" style="border:0;background:none;color:var(--red);cursor:pointer" aria-label="إلغاء التكليف">×</button></span>'; }).join('') : '<span class="save-state">لا تكليفات بعد</span>') + '</td></tr>';
          }
          return row;
        }).join('') + '</tbody></table></div>';
    }
    function load() {
      app.innerHTML = '<div class="loading">جارٍ التحميل…</div>';
      Promise.all([sb.from('profiles').select('*').order('created_at'), sb.from('teacher_classes').select('*')]).then(function (r) {
        if (r[0].error) throw r[0].error; if (r[1].error) throw r[1].error;
        profiles = r[0].data; assigns = r[1].data; render();
      }).catch(function (e) { app.innerHTML = '<div class="card empty">تعذّر التحميل: ' + esc(e.message) + '</div>'; });
    }
    app.onclick = function (e) {
      var tr = e.target.closest('tr[data-id]'), t = e.target;
      if (t.closest('.u-save') && tr) {
        var id = tr.dataset.id, name = tr.querySelector('.u-name').value, role = tr.querySelector('.u-role').value, staff = tr.querySelector('.u-staff').value;
        if (!name.trim() && staff) { var sp = d.staffById[staff]; if (sp) name = sp.name; }
        sb.rpc('set_user_role', { target: id, new_role: role, new_name: name, new_staff: staff }).then(function (r) { if (r.error) return err(r.error); load(); });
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
