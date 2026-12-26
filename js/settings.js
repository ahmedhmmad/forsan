// شاشة الإعدادات (المدير العام فقط): تنزيل نسخة احتياطية ورفعها عند الحاجة (supabase/14_backup.sql)، وتبويب سجل التعديلات (js/audit.js).
(function () {
  var F = FG, esc = F.esc, LAST = 'fursan-last-backup';
  var LABELS = { sections: 'الشعب', staff: 'العاملون', staff_details: 'تفاصيل العاملين', students: 'الطلاب', student_details: 'ملفات الطلاب',
    profiles: 'المستخدمون', user_groups: 'مجموعات الصلاحيات', teacher_classes: 'تكليفات المعلمين', grade_items: 'بنود الدرجات', grades: 'الدرجات',
    visits: 'الزيارات الإشرافية', visit_statements: 'عبارات الزيارات', teacher_evals: 'تقييم المعلمين', supervision_settings: 'إعدادات الإشراف',
    attendance: 'الحضور والغياب', student_leaves: 'إجازات الطلاب', student_permits: 'أذونات الطلاب', discipline_records: 'المخالفات', wa_templates: 'قوالب الرسائل', wa_messages: 'أرشيف الرسائل',
    psych_consultations: 'استشارات الدعم النفسي', psych_followups: 'متابعة الدعم النفسي', psych_sessions: 'جلسات الإرشاد الفردي', psych_groups: 'حصص التوجيه الجمعي', form_records: 'النماذج الصادرة', parent_families: 'أسر أولياء الأمور', parent_family_students: 'أبناء الأسر',
    staff_attendance: 'حضور العاملين', leave_requests: 'طلبات إجازة العاملين', 'parents_private.approvals': 'اعتماد الأسر', 'parents_private.publications': 'إظهار الدرجات',
    'parents_private.links': 'روابط الأسر', 'homeroom_private.links': 'روابط مربي الفصول' };
  F.TABLE_LABELS = LABELS;
  function two(v) { return ('0' + v).slice(-2); }
  function when(iso) { var d = new Date(iso); return isNaN(d) ? 'غير معروف' : d.toLocaleString('ar-EG-u-nu-latn', { dateStyle: 'long', timeStyle: 'short' }); }

  F.register('settings', function (app, q) {
    var head = '<div class="page-head no-print"><div><h2>الإعدادات</h2><p>النسخ الاحتياطي وسجل التعديلات.</p></div></div>';
    if (F.S.local) { app.innerHTML = head + '<div class="card empty">النسخ الاحتياطي يحتاج الربط بـ Supabase (docs/SETUP.md).</div>'; return; }
    var log = q.tab === 'log';
    head += '<div class="tabs af-tabs no-print" role="tablist"><a class="tab" role="tab" href="#/settings" aria-selected="' + !log + '">النسخ الاحتياطي</a><a class="tab" role="tab" href="#/settings?tab=log" aria-selected="' + log + '">سجل التعديلات</a></div>';
    if (log) { app.innerHTML = head + '<div data-log></div>'; F.AUDIT.open(app.querySelector('[data-log]')); return; }
    var sb = F.S.sb, last = '';
    try { last = localStorage.getItem(LAST) || ''; } catch (e) { /* التخزين المحلي غير متاح */ }
    app.innerHTML = head +
      '<div class="card"><h3>تنزيل نسخة احتياطية</h3><p>ملف واحد فيه كل بيانات الموقع: الطلاب والعاملون والشعب والدرجات والحضور والمخالفات والتكليفات والمستخدمون. نزّل نسخة قبل أي تعديل على قاعدة البيانات.</p>' +
      '<p class="save-state">الملف فيه هواتف وأرقام هوية: احفظه في مكان آمن ولا ترسله لأحد. كلمات المرور لا تدخل في النسخة.</p>' +
      '<p class="save-state">آخر تنزيل من هذا الجهاز: <b id="bk-last">' + esc(last ? when(last) : 'لا يوجد') + '</b></p>' +
      '<button type="button" class="btn primary" id="bk-down">تنزيل نسخة احتياطية</button> <span class="save-state" id="bk-msg" role="status"></span></div>' +
      '<div class="card" style="margin-top:14px"><h3>رفع نسخة واستعادتها</h3><p>تعيد ما حُذف، وتعيد ما تغيّر إلى حاله وقت النسخة. ما أُضيف بعد النسخة يبقى ولا يُحذف شيء. تظهر لك معاينة قبل التنفيذ.</p>' +
      '<input type="file" id="bk-file" accept=".json,application/json" hidden><button type="button" class="btn" id="bk-pick">اختيار ملف النسخة</button> <span class="save-state" id="rs-msg" role="status"></span><div id="rs-view" style="margin-top:14px"></div></div>';
    var down = F.el('bk-down'), pick = F.el('bk-pick'), input = F.el('bk-file'), view = F.el('rs-view');
    function say(id, text, bad) { var m = F.el(id); if (m) { m.textContent = text; m.className = 'save-state' + (bad ? ' bad' : ''); } }
    function busy(on) { [down, pick, F.el('rs-go'), F.el('rs-no')].forEach(function (b) { if (b) b.disabled = on; }); }
    function reason(e) {
      var m = (e && e.message) || String(e);
      return /backup_(dump|restore)/.test(m) && /find|exist/.test(m) ? 'شغّل الملف supabase/14_backup.sql في Supabase أولًا' : m;
    }
    function call(fn, args) { return sb.rpc(fn, args).then(function (r) { if (r.error) throw r.error; return r.data; }); }

    // تُنزَّل النسخة وتُرجع عدد السجلات
    function backup(prefix) {
      return call('backup_dump').then(function (d) {
        if (!d || !d.tables || !d.tables.students) throw new Error('النسخة الواردة ناقصة');
        var now = new Date();
        F.download(prefix + '-' + now.getFullYear() + '-' + two(now.getMonth() + 1) + '-' + two(now.getDate()) + '-' + two(now.getHours()) + two(now.getMinutes()) + '.json', JSON.stringify(d), 'application/json');
        try { localStorage.setItem(LAST, d.created_at); } catch (e) { /* التخزين المحلي غير متاح */ }
        if (F.el('bk-last')) F.el('bk-last').textContent = when(d.created_at);
        return Object.keys(d.tables).reduce(function (s, k) { return s + d.tables[k].length; }, 0);
      });
    }
    function table(rep) {
      var list = rep.tables.filter(function (t) { return t.added || t.changed || t.skipped || t.notes.length; });
      if (!list.length) return '';
      return '<div class="table-wrap"><table class="t"><thead><tr><th>البيانات</th><th>يُضاف</th><th>يتغير</th><th>لا يمكن إرجاعه</th><th>ملاحظات</th></tr></thead><tbody>' + list.map(function (t) {
        return '<tr><td>' + esc(LABELS[t.table] || t.table) + '</td><td>' + F.n(t.added) + '</td><td>' + F.n(t.changed) + '</td><td>' + F.n(t.skipped) + '</td><td>' + t.notes.map(esc).join('<br>') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    }

    down.onclick = function () {
      busy(true); say('bk-msg', 'جارٍ تجهيز النسخة…');
      backup('fursan-backup').then(function (c) { say('bk-msg', 'نُزّلت النسخة، وفيها ' + c.toLocaleString('en-US') + ' سجل'); })
        .catch(function (e) { say('bk-msg', 'لم تُنشأ النسخة: ' + reason(e), true); }).then(function () { busy(false); });
    };
    pick.onclick = function () { input.value = ''; input.click(); };
    input.onchange = function () {
      var file = input.files[0]; if (!file) return;
      view.innerHTML = ''; busy(true); say('rs-msg', 'جارٍ فحص الملف…');
      file.text().then(function (txt) {
        var data; try { data = JSON.parse(txt.replace(/^\uFEFF/, '')); } catch (e) { data = null; }
        if (!data || data.app !== 'fursan-backup' || !data.tables) throw new Error('هذا الملف ليس نسخة احتياطية من هذا الموقع');
        return call('backup_restore', { p_backup: data, p_apply: false }).then(function (rep) { say('rs-msg', ''); preview(data, rep); });
      }).catch(function (e) { say('rs-msg', reason(e), true); }).then(function () { busy(false); });
    };

    function preview(data, rep) {
      var any = rep.tables.some(function (t) { return t.added || t.changed; });
      view.innerHTML = '<p><b>نسخة ' + esc(when(data.created_at)) + '</b></p>' + table(rep) + (any
        ? '<div class="alert" style="margin:12px 0"><span>لم يتغير شيء بعد. ما في عمود «يتغير» يعود إلى قيمته وقت النسخة، فيضيع أي تعديل عليه بعدها. ستُنزَّل أولًا نسخة من الوضع الحالي.</span></div><button type="button" class="btn danger" id="rs-go">تأكيد الاستعادة</button> <button type="button" class="btn" id="rs-no">إلغاء</button>'
        : '<p>' + (rep.skipped ? 'لا يوجد في هذه النسخة ما يمكن استعادته.' : 'البيانات الحالية مطابقة لهذه النسخة، فلا شيء لاستعادته.') + '</p>');
      if (!any) return;
      F.el('rs-no').onclick = function () { view.innerHTML = ''; };
      F.el('rs-go').onclick = function () {
        busy(true); say('rs-msg', 'جارٍ تنزيل نسخة من الوضع الحالي…');
        backup('fursan-before-restore').then(function () {
          say('rs-msg', 'جارٍ الاستعادة… لا تغلق الصفحة');
          return call('backup_restore', { p_backup: data, p_apply: true, p_max_skipped: rep.skipped });
        }).then(function (done) {
          say('rs-msg', '');
          var sum = function (k) { return done.tables.reduce(function (s, t) { return s + t[k]; }, 0).toLocaleString('en-US'); };
          view.innerHTML = '<div class="alert ok"><span>تمت الاستعادة: أُضيف ' + sum('added') + ' وعُدّل ' + sum('changed') + ' وتعذّر ' + sum('skipped') + '.</span></div><p><button type="button" class="btn primary" id="rs-reload">تحديث الصفحة لعرض البيانات</button></p>';
          F.el('rs-reload').onclick = function () { location.reload(); };
        }).catch(function (e) { say('rs-msg', 'لم تكتمل الاستعادة: ' + reason(e), true); }).then(function () { busy(false); });
      };
    }
  });
})();
