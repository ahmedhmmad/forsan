// طلبات إجازة العاملين (F.LEAVE): شاشة «إجازاتي»، وتبويب «طلبات الإجازة» في «العاملون»، وأثر الموافق عليها في كشف الدوام.
// الجدول في supabase/22_leave_requests.sql، والدوال والصلاحيات في 17. الكشف يقرأ الطلبات وقت العرض ولا ينسخها.
(function () {
  var F = FG, L = F.LEAVE = {};
  var STATE = { pending: ['بانتظار المدير', 'amber'], approved: ['موافق عليه', 'green'], rejected: ['مرفوض', 'red'], cancelled: ['ملغى', 'gray'] };

  // ---------- المنطق ----------
  L.periodTime = function (p) { return (7 + p) + ':00–' + (7 + p) + ':45'; };
  function periodsText(ps) {
    if (ps.length < 2) return ps.length ? 'الحصة ' + ps[0] : '';
    return (ps.length === 2 ? 'الحصتان ' : 'الحصص ') + ps.join(' و');
  }
  L.note = function (ps) { return ps.length ? 'إذن: ' + periodsText(ps) : ''; };
  // الموافق عليه لعامل في يوم دوام: { full: طلب الأيام أو null، periods: حصص الإذن }
  L.onDay = function (requests, staffId, day) {
    var out = { full: null, periods: [] };
    if (F.AFF.isOff(day)) return out;
    requests.forEach(function (r) {
      if (r.status !== 'approved' || r.staff_id !== staffId || day < r.from_day || day > r.to_day) return;
      if (r.kind === 'days') out.full = r; else out.periods = out.periods.concat(r.periods);
    });
    out.periods.sort(function (a, b) { return a - b; });
    return out;
  };
  // سجلات الدوام كما تُعرض: يوم الإجازة حتى اليوم «إجازة»، إلا من سُجّل حاضرًا (أو بعلامة غير الغياب)
  // staffById: لا يُضاف يوم قبل بدء عمل العامل ولا بعد نهايته؛ ومن صار غير نشط بلا تاريخ نهاية لا يُضاف له شيء
  function employed(p, day) { return !p || (!(p.start && day < p.start) && (p.end ? day <= p.end : !p.status || p.status === 'نشط')); }
  L.apply = function (rows, requests, days, today, staffById) {
    var out = rows.slice(), at = {};
    out.forEach(function (r, i) { at[r.staff_id + '|' + r.day] = i; });
    requests.forEach(function (q) {
      if (q.status !== 'approved' || q.kind !== 'days') return;
      days.forEach(function (d) {
        if (d > today || d < q.from_day || d > q.to_day || F.AFF.isOff(d)) return;
        var k = q.staff_id + '|' + d, i = at[k];
        if (i === undefined) { if (!employed((staffById || {})[q.staff_id], d)) return; at[k] = out.length; out.push({ staff_id: q.staff_id, day: d, status: 'leave', note: '' }); }
        else if (out[i].status === 'absent') out[i] = Object.assign({}, out[i], { status: 'leave' });
      });
    });
    return out;
  };
  L.row = function (r) {
    var one = r.from_day === r.to_day;
    return {
      when: r.kind === 'periods' || one ? F.fmtDate(r.from_day) : 'من ' + F.fmtDate(r.from_day) + ' إلى ' + F.fmtDate(r.to_day),
      what: r.kind === 'periods' ? periodsText(r.periods) : 'أيام كاملة',
      state: STATE[r.status][0],
    };
  };
  L.message = function (e) {
    var m = String((e && e.message) || e || '') + ' ' + ((e && e.code) || '');
    if (/leave_(request|decide|cancel)/.test(m) && /does not exist|schema cache|PGRST20[25]|42P01|42883/i.test(m)) return 'طلبات الإجازة لم تُجهَّز في قاعدة البيانات بعد: شغّل supabase/22_leave_requests.sql ثم أعد تشغيل 17_permissions.sql، ثم حدّث الصفحة.';
    return F.AFF.message(e);
  };

  // ---------- أجزاء مشتركة ----------
  var U = F.AFF, esc = F.esc;
  function sb() { return F.S.sb; }
  function all(make) { return U.all(function () { return make(sb().from('leave_requests')).order('created_at', { ascending: false }).order('id'); }); }
  function tag(r) { return '<span class="tag ' + STATE[r.status][1] + '">' + STATE[r.status][0] + '</span>' + (r.decision_note ? '<small class="lv-why">' + esc(r.decision_note) + '</small>' : ''); }
  function fail(box, e) { if (box.isConnected) box.innerHTML = '<div class="card empty">' + esc(L.message(e)) + '</div>'; }
  function say(e) { U.say(L.message(e), true); }
  // تنفيذ دالة ثم إعادة تحميل الشاشة برسالة
  function act(fn, args, done, btn) {
    btn.disabled = true;
    return sb().rpc(fn, args).then(U.ok).then(function () { U.after(done); }).catch(function (e) { btn.disabled = false; say(e); });
  }
  function notice() { if (U.next) { U.say.apply(null, U.next); U.next = null; } }
  var SAY = '<div class="af-say" id="af-say" role="status" hidden></div>';
  L.pending = function () { return U.all(function () { return sb().from('leave_requests').select('id').eq('status', 'pending').order('id'); }).then(function (r) { return r.length; }); };

  // ---------- «إجازاتي» ----------
  F.register('myleave', function (app) {
    var head = '<div class="page-head"><div><h2>إجازاتي</h2><p>اطلب إجازة أو إذنًا لحصص، وتابع رد المدير</p></div></div>';
    if (F.S.local) { app.innerHTML = head + '<div class="card empty">تحتاج هذه الصفحة الربط بـ Supabase.</div>'; return; }
    var today = U.today(), min = U.addDays(today, -30), mine = F.S.profile.staff_id;
    app.innerHTML = head + SAY +
      '<form class="card lv-form" novalidate><h3>طلب جديد</h3>' +
        '<div class="lv-kind"><label><input type="radio" name="kind" value="days" checked> أيام كاملة</label><label><input type="radio" name="kind" value="periods"> إذن لحصص</label></div>' +
        '<div class="filters" data-days><label class="field"><span>من</span><input type="date" name="from" min="' + min + '" value="' + today + '"></label><label class="field"><span>إلى</span><input type="date" name="to" min="' + min + '" value="' + today + '"></label></div>' +
        '<div data-periods hidden><div class="filters"><label class="field"><span>اليوم</span><input type="date" name="day" min="' + min + '" value="' + today + '"></label></div><div class="lv-periods">' +
          [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (p) { return '<label><input type="checkbox" name="p" value="' + p + '"><span><b>الحصة ' + p + '</b><small class="num">' + L.periodTime(p) + '</small></span></label>'; }).join('') + '</div></div>' +
        '<label class="field"><span>السبب</span><textarea name="reason" rows="2" maxlength="500"></textarea></label>' +
        '<button type="submit" class="btn primary">إرسال</button></form>' +
      '<div class="card"><h3>طلباتي</h3><div data-mine><div class="loading">جارٍ التحميل…</div></div></div>';
    var form = app.querySelector('form'), list = app.querySelector('[data-mine]');
    form.querySelectorAll('[name=kind]').forEach(function (r) {
      r.onchange = function () { form.querySelector('[data-days]').hidden = r.value !== 'days'; form.querySelector('[data-periods]').hidden = r.value !== 'periods'; };
    });
    form.from.onchange = function () { if (form.to.value < form.from.value) form.to.value = form.from.value; };
    form.onsubmit = function (e) {
      e.preventDefault();
      var days = form.querySelector('[name=kind]:checked').value === 'days', from = days ? form.from.value : form.day.value, to = days ? form.to.value : form.day.value;
      var ps = days ? [] : Array.prototype.map.call(form.querySelectorAll('[name=p]:checked'), function (c) { return Number(c.value); });
      act('leave_request', { p_kind: days ? 'days' : 'periods', p_from: from || null, p_to: to || null, p_periods: ps, p_reason: form.reason.value }, 'أُرسل طلبك إلى المدير.', form.querySelector('[type=submit]'));
    };
    notice();
    all(function (t) { return t.select('*').eq('staff_id', mine); }).then(function (rows) {
      if (!list.isConnected) return;
      // الحالة وزر الإلغاء بعد المدة، فيظهران على الجوال دون تمرير
      list.innerHTML = rows.length ? U.table(['المدة', 'الحالة', 'النوع', 'السبب'], rows.map(function (r) {
        var x = L.row(r);
        return [esc(x.when), tag(r) + (r.status === 'pending' ? ' <button type="button" class="btn sm" data-cancel="' + esc(r.id) + '">إلغاء</button>' : ''), esc(x.what), esc(r.reason)];
      })) : '<p class="save-state">لم تقدّم أي طلب بعد.</p>';
      list.querySelectorAll('[data-cancel]').forEach(function (b) { b.onclick = function () { if (confirm('إلغاء هذا الطلب؟')) act('leave_cancel', { p_id: b.dataset.cancel }, 'أُلغي الطلب.', b); }; });
    }).catch(function (e) { fail(list, e); });
  });

  // ---------- «طلبات الإجازة» في «العاملون» ----------
  L.adminTab = function (box) {
    box.innerHTML = SAY + '<div data-list><div class="loading">جارٍ التحميل…</div></div>';
    var at = box.querySelector('[data-list]'), me = F.S.profile.staff_id, boss = F.S.role === 'superadmin';
    notice();
    return all(function (t) { return t.select('*'); }).then(function (rows) {
      if (!at.isConnected) return;
      var wait = rows.filter(function (r) { return r.status === 'pending'; }).reverse(), past = rows.filter(function (r) { return r.status !== 'pending'; });
      function btn(k, r, label, cls) { return '<button type="button" class="btn sm ' + cls + '" data-' + k + '="' + esc(r.id) + '">' + label + '</button>'; }
      function table(list) {
        return U.table(['العامل', 'المدة', 'النوع', 'السبب', 'قُدّم', 'الحالة', ''], list.map(function (r) {
          var x = L.row(r), p = F.S.data.staffById[r.staff_id], own = r.staff_id === me && !boss;
          var buttons = own ? '' : r.status === 'pending' ? btn('yes', r, 'موافقة', 'primary') + ' ' + btn('no', r, 'رفض', 'danger') : r.status === 'approved' ? btn('cancel', r, 'إلغاء', '') : '';
          return ['<b>' + esc(p ? p.name : '(عامل غير معروف)') + '</b>', esc(x.when), esc(x.what), esc(r.reason), F.fmtDate(U.dayOf(r.created_at)), tag(r), buttons];
        }));
      }
      at.innerHTML = '<div class="card"><h3>بانتظارك (' + wait.length + ')</h3>' + (wait.length ? table(wait) : '<p class="save-state">لا طلبات منتظرة.</p>') + '</div>' +
        '<div class="card"><h3>السابقة</h3>' + (past.length ? table(past) : '<p class="save-state">لا طلبات سابقة.</p>') + '</div>';
      at.querySelectorAll('[data-yes]').forEach(function (b) { b.onclick = function () { act('leave_decide', { p_id: b.dataset.yes, p_approve: true, p_note: '' }, 'تمت الموافقة.', b); }; });
      at.querySelectorAll('[data-no]').forEach(function (b) {
        b.onclick = function () { var why = prompt('سبب الرفض:'); if (why !== null) act('leave_decide', { p_id: b.dataset.no, p_approve: false, p_note: why }, 'رُفض الطلب.', b); };
      });
      at.querySelectorAll('[data-cancel]').forEach(function (b) { b.onclick = function () { if (confirm('إلغاء هذه الإجازة الموافق عليها؟ يزول أثرها من كشف الدوام.')) act('leave_cancel', { p_id: b.dataset.cancel }, 'أُلغيت الإجازة.', b); }; });
    }).catch(function (e) { fail(at, e); });
  };
})();
