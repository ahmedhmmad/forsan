// تقييم المعلمين (22 بندًا) والنتائج المنشورة وشاشة «تقييمي» للمعلم. منقول من الركيزة، والاعتماد والنشر للمدير.
(function () {
  var F = FG, esc = F.esc, U = F.SUP, N = U.CRITERIA.length, sb = function () { return F.S.sb; };
  var ui = { q: '', st: '' };

  U.grade = function (pct) { return pct >= 90 ? 'ممتاز' : pct >= 80 ? 'جيد جدًا' : pct >= 70 ? 'جيد' : pct >= 60 ? 'مقبول' : 'ضعيف'; };
  U.total = function (r) { return Object.keys(r || {}).reduce(function (a, k) { return a + Number(r[k]); }, 0); };
  function rated(e) { return Object.keys(e.ratings).length; }
  function tag(st) { return '<span class="tag ' + U.STATUS[st][1] + '">' + U.STATUS[st][0] + '</span>'; }
  function summary(sum) {
    var pct = Math.round(sum / U.MAX * 100);
    return '<div class="sv-sum">' + [['المجموع', '<span class="num">' + sum + ' / ' + U.MAX + '</span>'], ['النسبة', '<span class="num">' + pct + '%</span>'], ['التقدير', U.grade(pct)]].map(function (x) { return '<div><span>' + x[0] + '</span><b>' + x[1] + '</b></div>'; }).join('') + '</div>';
  }
  function readTable(r) {
    return '<div class="table-wrap"><table class="t"><thead><tr><th>م</th><th>التقييم الأدائي والكفايات الشخصية</th><th>التقييم</th></tr></thead><tbody>' +
      U.CRITERIA.map(function (c, i) { return '<tr><td class="n">' + (i + 1) + '</td><td>' + c + '</td><td><b class="tag num">' + (r[i] || '—') + '</b></td></tr>'; }).join('') + '</tbody></table></div>';
  }
  function note(title, text) { return text ? '<div class="sv-note"><h4>' + title + '</h4><div class="sv-read">' + esc(text) + '</div></div>' : ''; }

  // ---------- القائمة ----------
  U.evalsTab = function (box, q) {
    if (q.teacher) return evalPage(box, q.teacher);
    return U.all(function () { return sb().from('teacher_evals').select('staff_id,status,ratings').order('staff_id'); }).then(function (evals) {
      var by = {}; evals.forEach(function (e) { by[e.staff_id] = e; });
      var list = U.teachers(), extra = evals.filter(function (e) { return F.S.data.staffById[e.staff_id] && !list.some(function (t) { return t.id === e.staff_id; }); }).map(function (e) { return F.S.data.staffById[e.staff_id]; });
      list = list.concat(extra);   // من قُيّم ثم ترك العمل يبقى تقييمه ظاهرًا
      function stOf(t) { return by[t.id] ? by[t.id].status : 'new'; }
      box.innerHTML = '<div class="chips" id="ev-chips">' + [['', 'الكل']].concat(Object.keys(U.STATUS).map(function (k) { return [k, U.STATUS[k][0]]; })).map(function (x) {
        return '<button type="button" class="chip" data-st="' + x[0] + '">' + x[1] + '<b class="num">' + list.filter(function (t) { return !x[0] || stOf(t) === x[0]; }).length + '</b></button>';
      }).join('') + '</div><div class="filters"><label class="field grow"><span>بحث باسم المعلم أو التخصص</span><input type="search" id="ev-q" value="' + esc(ui.q) + '"></label></div><div id="ev-list" class="sv-cards"></div>';
      function draw() {
        var rows = list.filter(function (t) { return (!ui.st || stOf(t) === ui.st) && F.norm(t.name + ' ' + t.subject + ' ' + t.specialty).indexOf(F.norm(ui.q)) > -1; });
        box.querySelector('#ev-list').innerHTML = rows.length ? rows.map(function (t) {
          return '<a class="card sv-card" href="#/supervision?tab=evals&teacher=' + encodeURIComponent(t.id) + '"><b class="nm">' + esc(t.name) + '</b><span class="save-state">' + esc(t.subject || t.specialty || '—') + '</span><span class="sv-foot">' + tag(stOf(t)) +
            (by[t.id] ? '<b class="num">' + U.total(by[t.id].ratings) + ' / ' + U.MAX + '</b>' : '') + '</span></a>';
        }).join('') : '<div class="card empty">لا توجد نتائج مطابقة.</div>';
        box.querySelectorAll('#ev-chips .chip').forEach(function (c) { c.setAttribute('aria-pressed', String(c.dataset.st === ui.st)); });
      }
      box.onclick = function (e) { var c = e.target.closest('[data-st]'); if (c) { ui.st = c.dataset.st; draw(); } };
      box.oninput = function (e) { if (e.target.id === 'ev-q') { ui.q = e.target.value; draw(); } };
      draw();
    });
  };

  // ---------- تقييم معلم ----------
  function evalPage(box, id) {
    var t = F.S.data.staffById[id];
    if (!t) { box.innerHTML = '<div class="card empty">المعلم غير موجود. <a href="#/supervision?tab=evals">العودة إلى القائمة</a></div>'; return; }
    return sb().from('teacher_evals').select('*').eq('staff_id', id).maybeSingle().then(U.ok).then(function (e) {
      drawEval(box, t, e || { staff_id: id, status: 'new', ratings: {}, notes: '', approver_notes: '', supervisor_name: '' });
    });
  }
  function stepper(e) {
    var at = { new: 0, edit: 0, review: 1, approved: 2, published: 3 }[e.status];
    return '<ol class="sv-steps no-print">' + U.STEPS.map(function (s, i) { return '<li class="' + (i < at ? 'done' : i === at ? 'cur' : '') + '"' + (i === at ? ' aria-current="step"' : '') + '><i>' + (i < at ? '✓' : i + 1) + '</i><span><b>' + s[0] + '</b><small>' + s[1] + '</small></span></li>'; }).join('') + '</ol>';
  }
  function drawEval(box, t, e) {
    var boss = U.canApprove(), editing = (e.status === 'new' || e.status === 'edit') && U.canWrite(), changed = {}, body;
    function btn(to, label, cls) { return '<button type="button" class="btn ' + (cls || '') + '" data-to="' + to + '">' + label + '</button>'; }
    var view = summary(U.total(e.ratings)) + readTable(e.ratings) + note('ملاحظات المشرف', e.notes);

    if (editing) {
      body = note('ملاحظات المدير على التقييم', e.approver_notes) +
        '<div class="sv-prog"><span id="ev-prog"></span><span class="save-state sv-state" role="status"></span></div><div class="bar-track"><div class="bar-fill" id="ev-bar"></div></div>' +
        '<p class="save-state">' + U.SCALE.map(function (s) { return '<b>' + s.v + '</b> = ' + s.label; }).join(' · ') + '</p>' +
        '<div class="sv-crit">' + U.CRITERIA.map(function (c, i) {
          return '<fieldset data-row="' + i + '"><legend><span class="num">' + (i + 1) + '</span> ' + c + '</legend><div class="sv-rate">' + U.SCALE.slice().reverse().map(function (s) {
            return '<label title="' + s.label + '"><input type="radio" name="ev' + i + '" value="' + s.v + '"' + (e.ratings[i] === s.v ? ' checked' : '') + ' aria-label="' + s.v + ' - ' + s.label + '"><span>' + s.v + '</span></label>';
          }).join('') + '</div></fieldset>';
        }).join('') + '</div><label class="sv-lab" for="ev-notes">ملاحظات المشرف</label><textarea id="ev-notes" placeholder="نقاط القوة، فرص التحسين، التوصيات...">' + esc(e.notes) + '</textarea>' +
        '<div class="alert" id="ev-err" role="alert" hidden></div><div class="actions">' + btn('review', 'إرسال للاعتماد', 'primary') + '<a class="btn" href="#/supervision?tab=evals">حفظ كمسودة</a></div>';
    } else if (e.status === 'new') body = '<div class="empty">لم يبدأ المشرف تقييم هذا المعلم بعد.</div>';
    else if (e.status === 'edit') body = '<div class="alert"><span>التقييم قيد التحرير لدى المشرف (' + rated(e) + ' من ' + N + ' بندًا)، ويصلك للاعتماد بعد إرساله.</span></div>' + view + note('ملاحظات الاعتماد', e.approver_notes);
    else if (e.status === 'review') body = view + (boss
      ? '<label class="sv-lab" for="ev-note">ملاحظات الاعتماد (تظهر للمشرف)</label><textarea id="ev-note" placeholder="ملاحظات المدير (اختياري)">' + esc(e.approver_notes) + '</textarea><div class="actions">' + btn('approved', 'اعتماد التقييم', 'primary') + btn('edit', 'إعادة للتحرير') + '</div>'
      : '<div class="alert"><span>أُرسل التقييم، وهو بانتظار اعتماد المدير.</span></div>' + (U.canWrite() ? '<div class="actions">' + btn('edit', 'سحب للتحرير') + '</div>' : ''));
    else body = '<div class="alert ok"><span>' + (e.status === 'published' ? 'نُشر التقييم بتاريخ ' + U.day(e.published_at) + (e.visible ? '' : ' (مخفي عن المعلم)') : 'اعتُمد التقييم بتاريخ ' + U.day(e.approved_at) + (boss ? ' وهو جاهز للنشر' : ' وينشره المدير')) + ' — اعتمده ' + esc(e.approved_by || 'المدير') + '</span></div>' +
      view + note('ملاحظات الاعتماد', e.approver_notes) + '<div class="actions no-print"><button type="button" class="btn" data-print>طباعة</button>' +
      (boss ? (e.status === 'approved' ? btn('published', 'نشر التقييم', 'primary') + btn('edit', 'إعادة للتحرير') : btn('edit', 'إعادة فتح للتحرير')) : '') + '</div>';

    box.innerHTML = '<p class="no-print"><a href="#/supervision?tab=evals">→ العودة إلى قائمة المعلمين</a></p><div class="page-head"><div><h2>' + esc(t.name) + '</h2><p>التخصص: ' + esc(t.subject || t.specialty || '—') + '</p></div><div>' + tag(e.status) + '</div></div>' +
      stepper(e) + '<div class="card sv-body">' + body + '</div>';
    box.oninput = box.onchange = null;

    var saver = null;
    function progress() { var d = rated(e); box.querySelector('#ev-prog').textContent = 'تم تقييم ' + d + ' من ' + N + ' بندًا'; box.querySelector('#ev-bar').style.width = d / N * 100 + '%'; }
    if (editing) {
      progress();
      saver = U.autosave(function () {
        var cols = Object.keys(changed), p = {}, tb = sb().from('teacher_evals');
        cols.forEach(function (c) { p[c] = e[c]; }); changed = {};
        return (e.status === 'new' ? tb.insert({ staff_id: e.staff_id, ratings: e.ratings, notes: e.notes }) : tb.update(p).eq('staff_id', e.staff_id)).select('status,updated_at').then(function (r) {
          if (r.error && r.error.code === '23505') r.error = { message: 'بدأ مستخدم آخر تقييم هذا المعلم. حدّث الصفحة.' };
          if (!r.error && !r.data.length) r.error = { message: 'لم يعد التقييم في مرحلة التحرير. حدّث الصفحة.' };
          if (r.error) { cols.forEach(function (c) { changed[c] = 1; }); throw r.error; }
          Object.assign(e, r.data[0]);
        });
      }, box.querySelector('.sv-state'));
      box.oninput = function (x) { if (x.target.id === 'ev-notes') { e.notes = x.target.value; changed.notes = 1; saver.queue(); } };
      box.onchange = function (x) {
        if (x.target.type === 'radio') {
          var i = x.target.name.slice(2);
          e.ratings[i] = +x.target.value; changed.ratings = 1; saver.queue(); progress();
          box.querySelector('[data-row="' + i + '"]').classList.remove('miss');
        } else if (x.target.id === 'ev-notes') saver.flush();
      };
    }
    box.onclick = function (x) {
      var b = x.target.closest('button'); if (!b) return;
      if ('print' in b.dataset) return U.printEval({ name: t.name, subject: t.subject || t.specialty, ratings: e.ratings, total: U.total(e.ratings), notes: e.notes, approver_notes: e.approver_notes, supervisor_name: e.supervisor_name, approved_by: e.approved_by, approved_at: e.approved_at, published_at: e.published_at });
      var to = b.dataset.to; if (!to) return;
      if (to === 'review' && rated(e) < N) {
        var err = box.querySelector('#ev-err'); err.textContent = 'يجب تقييم جميع البنود قبل الإرسال للاعتماد (متبقٍ ' + (N - rated(e)) + ').'; err.hidden = false;
        box.querySelectorAll('[data-row]').forEach(function (r) { r.classList.toggle('miss', !e.ratings[r.dataset.row]); });
        box.querySelector('.miss').scrollIntoView({ block: 'center' });
        return;
      }
      if (to === 'published' && !confirm('هل تريد نشر تقييم «' + t.name + '»؟ سيراه المعلم في حسابه.')) return;
      if (to === 'edit' && (e.status === 'approved' || e.status === 'published') && !confirm('سيُلغى الاعتماد' + (e.status === 'published' ? ' والنشر' : '') + ' ويعود التقييم إلى مرحلة التحرير. هل تريد المتابعة؟')) return;
      var noteEl = box.querySelector('#ev-note'); b.disabled = true;
      (saver ? saver.flush() : Promise.resolve(true)).then(function (ok) {
        if (!ok) { b.disabled = false; return; }
        return sb().rpc('set_eval_status', { p_staff: e.staff_id, p_to: to, p_note: noteEl ? noteEl.value : null, p_seen: e.updated_at }).then(U.ok).then(function () { return evalPage(box, e.staff_id); }).then(function () { window.scrollTo(0, 0); });
      }).catch(function (z) { b.disabled = false; U.fail(z); });
    };
  }

  // ---------- النتائج المنشورة ----------
  function resultHtml(r) {
    return (r.total != null ? summary(r.total) : '') + (r.ratings ? readTable(r.ratings) : '') + note('ملاحظات المشرف', r.notes) + note('ملاحظات الاعتماد', r.approver_notes) +
      (r.total == null && !r.ratings && !r.notes && !r.approver_notes ? '<div class="empty">لا توجد تفاصيل متاحة للعرض.</div>' : '');
  }
  function resultPage(box, r, back) {
    box.innerHTML = (back ? '<p class="no-print"><a href="#/supervision?tab=results">→ العودة إلى النتائج</a></p>' : '') +
      '<div class="page-head"><div><h2>' + esc(r.name) + '</h2><p>التخصص: ' + esc(r.subject || '—') + ' · تاريخ النشر: ' + U.day(r.published_at) + '</p></div><div class="no-print"><button type="button" class="btn" data-print>طباعة</button></div></div><div class="card sv-body">' + resultHtml(r) + '</div>';
    box.onclick = function (e) { if (e.target.closest('[data-print]')) U.printEval(r); };
  }
  U.resultsTab = function (box, q) {
    var admin = F.has('supervision.settings');
    return Promise.all([sb().rpc('eval_results').then(U.ok), admin ? sb().from('supervision_settings').select('*').eq('id', 1).single().then(U.ok) : null,
      admin ? U.all(function () { return sb().from('teacher_evals').select('staff_id,visible').eq('status', 'published').order('staff_id'); }) : null]).then(function (r) {
      var one = q.teacher && r[0].filter(function (x) { return x.staff_id === q.teacher; })[0];
      if (one) return resultPage(box, one, true);
      function check(attr, on, label) { return '<label class="sv-check"><input type="checkbox" ' + attr + (on ? ' checked' : '') + '> ' + label + '</label>'; }
      box.innerHTML = '<p class="save-state">هذه الصفحة تعرض التقييمات كما يراها المعلمون. كل معلم يرى تقييمه وحده في شاشة «تقييمي».</p>' +
        (r[0].length ? '<div class="sv-cards">' + r[0].map(function (x) {
          return '<a class="card sv-card" href="#/supervision?tab=results&teacher=' + encodeURIComponent(x.staff_id) + '"><b class="nm">' + esc(x.name) + '</b><span class="save-state">' + esc(x.subject || '—') + '</span><span class="sv-foot"><span class="tag green">' + U.day(x.published_at) + '</span>' + (x.total != null ? '<b class="num">' + x.total + ' / ' + U.MAX + '</b>' : '') + '</span></a>';
        }).join('') + '</div>' : '<div class="card empty">لا توجد نتائج منشورة.</div>') +
        (admin ? '<div class="grid cols-2 sv-admin"><div class="card"><h3>ما يظهر للمعلم من تقييمه</h3>' + U.VISIBILITY.map(function (v) { return check('data-set="' + v[0] + '"', r[1][v[0]], v[1]); }).join('') + '</div>' +
          '<div class="card"><h3>إظهار التقييمات المنشورة</h3>' + (r[2].length ? r[2].map(function (x) { return check('data-vis="' + esc(x.staff_id) + '"', x.visible, esc(U.teacherName(x.staff_id))); }).join('') : '<p class="save-state">لا توجد تقييمات منشورة بعد.</p>') + '</div></div>' : '');
      box.onclick = null;
      box.onchange = function (e) {
        var c = e.target, p = {}, req;
        if (c.dataset.set) { p[c.dataset.set] = c.checked; req = sb().from('supervision_settings').update(p).eq('id', 1); }
        else if (c.dataset.vis) req = sb().rpc('set_eval_visible', { p_staff: c.dataset.vis, p_visible: c.checked });
        else return;
        c.disabled = true;
        req.then(U.ok).then(function () { return U.resultsTab(box, q); }).catch(function (x) { c.disabled = false; c.checked = !c.checked; U.fail(x); });
      };
    });
  };

  // ---------- شاشة المعلم ----------
  F.register('myeval', function (app) {
    app.innerHTML = '<div class="sv" id="sv-box"><div class="loading">جارٍ التحميل…</div></div>';
    var box = app.querySelector('#sv-box');
    sb().rpc('eval_results').then(U.ok).then(function (r) {
      r = r.filter(function (x) { return x.staff_id === F.S.profile.staff_id; });   // من يطّلع على تقييمات غيره تصله كلها
      if (r.length) resultPage(box, r[0]);
      else box.innerHTML = '<div class="page-head"><div><h2>تقييمي</h2></div></div><div class="card empty">لا يوجد تقييم منشور لك بعد.</div>';
    }).catch(function (e) { box.innerHTML = '<div class="card empty">' + esc(U.message(e)) + '</div>'; });
  });
})();
