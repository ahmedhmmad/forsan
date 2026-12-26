// صفحة ولي الأمر (supabase/25_parents.sql): #/parents?k=<رمز الأسرة> أو #/parents برقمي هوية. يفتحها core.boot بعميل بلا جلسة.
// درجات أطفال: لا يُحفظ في المتصفح رقم هوية ولا نتيجة، وكل ما يأتي من الخادم يمر بـ esc.
(function () {
  var F = FG, esc = F.esc;

  // الأرقام العربية والفارسية إلى 0-9، ويُحذف ما ليس رقمًا
  function digits(v) {
    return String(v == null ? '' : v).replace(/[٠-٩۰-۹]/g, function (c) { return String(c.charCodeAt(0) & 15); }).replace(/[^0-9]/g, '');
  }
  function message(e) { return /PGRST202|42883/.test((e && e.code) || '') ? 'صفحة ولي الأمر لم تُجهَّز بعد.' : 'تعذّر الاتصال بالخادم. حاولوا مرة أخرى.'; }
  // صفحة لم تُجهَّز لا تنفعها إعادة المحاولة
  function lost(e) { var text = message(e); return { error: text, retry: !/PGRST202|42883/.test((e && e.code) || '') }; }
  var RETRY = 'إعادة المحاولة';
  // الدالتان تكتبان (آخر استخدام، ومحاولات الدخول) فلا تُستدعيان بـ {get:true}. ترجع Promise<{ view } | { error, retry }>
  function call(fn, args) {
    return F.S.sb.rpc(fn, args).then(function (r) {
      if (r.error) return lost(r.error);
      return r.data.error ? { error: r.data.error } : { view: r.data };
    }).catch(lost);
  }

  function num(v) { return v === null ? '—' : '<span class="num">' + (Math.round(v * 100) / 100).toLocaleString('en-US') + '</span>'; }
  function pct(v) { return v === null ? '—' : num(v).replace('</span>', '%</span>'); }
  function tag(l) { return l ? '<span class="tag ' + l[1] + '">' + l[0] + '</span>' : '—'; }

  function termHtml(t) {
    var items = t.items.slice().sort(function (a, b) { return a.sort - b.sort; }), res = F.RC.compute(items, t.subjects, F.CFG.SUBJECTS);
    var head = '<h4>' + esc(t.term) + '</h4>';
    if (!items.length || !res.rows.length) return head + '<p class="save-state">لم تُرصد درجات لهذا الفصل بعد.</p>';
    return head + '<div class="table-wrap"><table class="t"><thead><tr><th>المادة</th>' +
      items.map(function (it) { return '<th>' + esc(it.name) + '<br><span class="save-state">من ' + num(it.max) + '</span></th>'; }).join('') +
      '<th>المجموع</th><th>النسبة</th><th>التقدير</th></tr></thead><tbody>' +
      res.rows.map(function (r) {
        return '<tr><td>' + esc(r.subject) + '</td>' + r.scores.map(function (v) { return '<td>' + num(v) + '</td>'; }).join('') +
          '<td>' + num(r.total) + '</td><td>' + pct(r.pct) + '</td><td>' + tag(r.label) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="pa-avg">المعدل العام: <b>' + pct(res.avg) + '</b> ' + (res.avgLabel ? tag(res.avgLabel) : '') + '</p>';
  }
  function childHtml(c) {
    return '<section class="card"><h3>' + esc(c.name) + (c.section ? ' <small>' + esc(c.section) + '</small>' : '') + '</h3>' +
      '<p>أيام الغياب منذ بداية العام: <b>' + num(c.absent) + '</b></p>' +
      (c.terms.length ? c.terms.map(termHtml).join('') : '<p class="save-state">لم تُنشر الدرجات بعد</p>') + '</section>';
  }
  // exit: بعد الدخول برقمي الهوية، فلا تبقى النتيجة على جهاز مشترك
  function show(box, view, exit) {
    box.innerHTML = '<div class="page-head"><div><h2>درجات الأبناء</h2><p>العام الدراسي <span class="num">' + esc(view.year) + '</span></p></div></div>' +
      (view.children.length ? view.children.map(childHtml).join('') : '<div class="card empty">لا يوجد أبناء نشطون في سجل أسرتكم حاليًا. راجعوا إدارة المركز.</div>') +
      (exit ? '<button type="button" class="btn" data-exit>خروج</button>' : '');
    if (exit) box.querySelector('[data-exit]').onclick = function () { location.reload(); };
  }
  function fail(box, text) { box.innerHTML = '<div class="card empty"><h3>' + esc(text) + '</h3></div>'; }
  // ردّ بشكل غير متوقع لا يترك الصفحة معلقة
  function result(box, r, exit) {
    if (r.error) return fail(box, r.error);
    try { show(box, r.view, exit); } catch (e) { fail(box, message(e)); }
  }

  function form(box) {
    function field(id, label) { return '<label class="field"><span>' + label + '</span><input id="' + id + '" type="text" inputmode="numeric" autocomplete="off" required dir="ltr"></label>'; }
    box.innerHTML = '<form class="card login" autocomplete="off"><h2>دخول أولياء الأمور</h2><p class="save-state">أدخلوا رقمي الهوية للاطلاع على درجات أبنائكم.</p>' +
      '<div class="alert" role="alert" hidden></div>' + field('pa-guardian', 'رقم هوية ولي الأمر') + field('pa-child', 'رقم هوية أحد الأبناء') +
      '<button class="btn primary" type="submit">عرض الدرجات</button><button type="button" class="btn" data-retry hidden>' + RETRY + '</button></form>';
    var f = box.querySelector('form'), btn = box.querySelector('button'), err = box.querySelector('.alert'), again = box.querySelector('[data-retry]'), busy = false;
    again.hidden = true;
    function submit() {
      if (busy) return;   // كل استدعاء محاولة محسوبة على حد القفل
      busy = btn.disabled = true; err.hidden = again.hidden = true;
      call('parents_view_id', { p_guardian: digits(box.querySelector('#pa-guardian').value), p_child: digits(box.querySelector('#pa-child').value) }).then(function (r) {
        busy = btn.disabled = false;
        if (r.error) { err.textContent = r.error; err.hidden = false; again.hidden = !r.retry; return; }
        result(box, r, true);
      });
    }
    f.onsubmit = function (e) { e.preventDefault(); submit(); };
    again.onclick = submit;
  }

  // token: رمز رابط الأسرة، أو فارغ للدخول برقمي الهوية
  function open(app, token) {
    app.innerHTML = '<div class="pa-page"></div>';
    var box = app.querySelector('.pa-page');
    if (!token) return form(box);
    function load() {
      box.innerHTML = '<div class="loading">جارٍ تحميل الدرجات…</div>';
      call('parents_view_link', { p_token: token }).then(function (r) {
        if (!r.retry) return result(box, r);
        box.innerHTML = '<div class="card empty"><h3>' + esc(r.error) + '</h3><button type="button" class="btn primary" data-retry>' + RETRY + '</button></div>';
        box.querySelector('[data-retry]').onclick = load;
      });
    }
    load();
  }

  F.PARENTS = { open: open, digits: digits };
})();
