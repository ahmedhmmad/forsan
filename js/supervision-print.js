// طباعة تقرير الزيارة وتقييم المعلم على ورقة A4 بترويسة المركز (F.printReport في js/export.js).
(function () {
  var F = FG, esc = F.esc, U = F.SUP, DOTS = '........................';

  // يُصغَّر الخط من 10.5 إلى 6.5pt حتى تتسع الورقة في صفحة واحدة؛ والأطول من ذلك يكمل في صفحة ثانية
  function fit(div) {
    var max = 294 * 96 / 25.4, size = 10.5;   // A4 طوله 297mm (يشمل مكان الترويسة والتذييل)، والباقي هامش أمان
    div.classList.add('measure'); div.style.fontSize = size + 'pt';
    while (div.offsetHeight > max && size > 6.5) { size -= 0.25; div.style.fontSize = size + 'pt'; }
    div.classList.remove('measure');
  }
  function signs(list) {
    return '<div class="ss-signs">' + list.map(function (p) { return '<div><b>' + p[0] + '</b><span>' + (p[1] ? esc(p[1]) : 'الاسم: ' + DOTS) + '</span><span>التوقيع: ' + DOTS + '</span></div>'; }).join('') + '<div class="ss-stamp">الختم</div></div>';
  }
  function box(title, text) { return '<div class="ss-box"><b>' + title + '</b><div class="ss-pre">' + esc(text) + '</div></div>'; }
  function approval(o) {
    return o.approved_at ? '<div class="ss-ok"><b>معتمد من المدير' + (o.approved_by ? ': ' + esc(o.approved_by) : '') + '</b> — ' + U.day(o.approved_at) + '</div>' : '<div class="ss-wait"><b>بانتظار اعتماد المدير</b></div>';
  }

  U.printVisit = function (v, teacher) {
    function kv(a, b) { return '<tr><th>' + a[0] + '</th><td>' + esc(a[1]) + '</td><th>' + b[0] + '</th><td>' + esc(b[1]) + '</td></tr>'; }
    function text(key) { return U.lines(U.getField(v, key)).join('\n'); }
    F.printReport('تقرير زيارة إشرافية صفية', approval(v) + '<h3>أولًا: البيانات الأساسية</h3><table class="ss-kv">' +
      kv(['اليوم / التاريخ', U.dayName(v.visit_date) + ' ' + F.fmtDate(v.visit_date)], ['اسم المعلم', teacher]) + kv(['المبحث / المادة', v.subject], ['الصف والشعبة', v.class_section]) + kv(['الحصة', v.period], ['رقم الزيارة', v.visit_number]) +
      '<tr><th>عنوان الدرس</th><td colspan="3">' + esc(v.lesson_title) + '</td></tr></table><h3>ثانيًا: مجالات التقييم والملاحظات الصفية</h3>' +
      '<table class="ss-t"><thead><tr><th style="width:6%">م</th><th style="width:25%">مؤشرات الأداء والمعايير الإشرافية</th><th>أبرز نقاط القوة والتميز</th></tr></thead><tbody>' +
      U.DOMAINS.map(function (d, i) { return '<tr><td class="c">' + (i + 1) + '</td><td class="c"><b>' + d.title + '</b></td><td class="ss-pre">' + esc(text('d' + i)) + '</td></tr>'; }).join('') + '</tbody></table>' +
      box('الملاحظات ومجالات التطوير والتنمية المهنية المطلوبة', text('development')) + box('التوصيات / الإجراء التطويري', text('recommendations')) +
      signs([['المعلم (بالعلم والاطلاع)', teacher], ['المشرف التربوي', v.supervisor_name], ['مدير/ة المركز', v.principal_name || U.principal()]]), { cls: 'sup-sheet', file: 'زيارة إشرافية - ' + teacher, prepare: fit });
  };

  // o: تقييم كامل، أو نتيجة منشورة حُجبت بعض حقولها (null)
  U.printEval = function (o) {
    var pct = o.total == null ? null : Math.round(o.total / U.MAX * 100);
    F.printReport('تقييم أداء المعلم', '<table class="ss-kv"><tr><th>المعلم</th><td>' + esc(o.name) + '</td><th>التخصص</th><td>' + esc(o.subject || '') + '</td></tr><tr><th>تاريخ النشر</th><td>' + (U.day(o.published_at) || 'لم يُنشر بعد') + '</td><th>اعتماد المدير</th><td>' + esc(o.approved_by || '') + '</td></tr></table>' +
      (pct == null ? '' : '<div class="ss-sum">' + [['المجموع', '<bdi dir="ltr">' + o.total + ' / ' + U.MAX + '</bdi>'], ['النسبة', '<bdi dir="ltr">' + pct + '%</bdi>'], ['التقدير', U.grade(pct)]].map(function (x) { return '<div><span>' + x[0] + '</span><b>' + x[1] + '</b></div>'; }).join('') + '</div>') +
      (o.ratings ? '<table class="ss-t"><thead><tr><th style="width:6%">م</th><th>التقييم الأدائي والكفايات الشخصية</th><th style="width:12%">التقييم</th></tr></thead><tbody>' + U.CRITERIA.map(function (c, i) { return '<tr><td class="c">' + (i + 1) + '</td><td>' + c + '</td><td class="c"><b>' + (o.ratings[i] || '—') + '</b></td></tr>'; }).join('') + '</tbody></table>' +
        '<p class="ss-key">مفتاح الدرجات: ' + U.SCALE.map(function (s) { return '<b>' + s.v + '</b> = ' + s.label; }).join(' · ') + '</p>' : '') +
      (o.notes ? box('ملاحظات المشرف', o.notes) : '') + (o.approver_notes ? box('ملاحظات الاعتماد', o.approver_notes) : '') +
      signs([['المشرف التربوي', o.supervisor_name], ['مدير/ة المركز', U.principal()]]), { cls: 'sup-sheet', file: 'تقييم أداء - ' + o.name, prepare: fit });
  };
})();
