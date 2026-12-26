// قسم «النماذج»: الأنواع الخمسة (حقولها وحالاتها وأعمدة سجلها) وطباعتها. الشاشة والسجل في js/forms.js.
// نص كل نموذج منقول حرفيًا من ملفه في files/Forms، فلا يُعاد صوغه. قيم الحالات من قوائم سجلاتها، ومطابقة لقيد الجدول في 24_forms.sql.
(function () {
  var F = FG, esc = F.esc;
  var CENTER = 'مركز فرسان الغد التعليمي';
  function year() { return F.CFG.SCHOOL_YEAR.replace('/', ' / '); }
  function date(v) { return v ? F.fmtDate(v) : ''; }
  // قيمة مُدخلة، أو خط منقّط للتعبئة باليد
  function fill(v, size) { return v ? '<b class="fm-v">' + esc(v) + '</b>' : '<span class="fm-dots">' + '.'.repeat(size || 30) + '</span>'; }
  // اسم ولي الأمر إن عُرف، ويبقى تحته سطر التوقيع
  function signer(d) { return (d.guardian ? '<br>' + fill(d.guardian) : '') + '<br>' + fill('', 27); }
  function p(t, cls) { return '<p' + (cls ? ' class="' + cls + '"' : '') + '>' + t + '</p>'; }
  function box(v, lines) { return '<div class="fm-box" style="min-height:' + lines * 1.9 + 'em">' + (v ? esc(v) : '') + '</div>'; }
  function row(list, cls) { return '<div class="fm-row' + (cls ? ' ' + cls : '') + '">' + list.map(function (x) { return '<div>' + x + '</div>'; }).join('') + '</div>'; }
  function copy(html) { return '<div class="fm-copy"><div class="fm-head"><img src="assets/mark.png" alt="">' + html; }
  function twice(one, cut) { return one + '<div class="fm-cut">' + cut + '</div>' + one; }

  var F_GUARDIAN = { k: 'guardian', label: 'اسم ولي الأمر', full: true };
  var C_GUARDIAN = { h: 'اسم ولي الأمر', v: function (r) { return r.data.guardian; } };
  function yes(k, label) { return { k: k, label: label, type: 'select', options: [['نعم', 'نعم'], ['لا', 'لا']] }; }
  function col(h, k, isDate) { return { h: h, v: function (r) { return isDate ? date(r.data[k]) : r.data[k]; } }; }

  var PROCS = [['p_warnings', '•  تنبيهات خطية متكررة.', 'تنبيهات خطية'], ['p_meeting', '•  استدعاء ولي الأمر وعقد جلسات متابعة.', 'استدعاء ولي الأمر'],
    ['p_plan', '•  وضع خطة تعديل سلوك لم يلتزم بها الطالب.', 'خطة تعديل سلوك'], ['p_suspensions', '•  فصل مؤقت لعدة مرات سابقة.', 'فصل مؤقت سابق']];

  var KINDS = {
    no_transfer: {
      tab: 'إقرار عدم النقل', title: 'إقرار وتعهد ولي أمر الطالب', copies: 2, dateLabel: 'تاريخ الإصدار',
      statuses: ['بانتظار التوقيع', 'تم التوقيع', 'مرفوض'], statusLabel: 'حالة الإقرار', statusDateLabel: 'تاريخ التوقيع',
      fields: [F_GUARDIAN, { k: 'phone', label: 'رقم التواصل', dir: 'ltr' }],
      cols: [C_GUARDIAN, col('رقم التواصل', 'phone')],
      body: function (r, d) {
        return twice(copy('<b>' + CENTER + '</b></div>') +
          '<h3>إقرار وتعهد ولي أمر الطالب</h3>' +
          p('أقرّ أنا ولي أمر الطالب/ة: ' + fill(r.student_name, 50)) +
          p('بأنني أتعهد بعدم نقل ابني/ابنتي من مركز فرسان الغد التعليمي إلى أي مركز تعليمي آخر خلال العام الدراسي الحالي، وألتزم باستمرار تسجيله/ها ومتابعته/ها في المركز طوال العام الدراسي.') +
          p('كما أقرّ بأنه في حال نقل الطالب/ة إلى مركز آخر خلال العام الدراسي، فلن يحق له/لها إعادة التسجيل في مركز فرسان الغد التعليمي.') +
          p('وقد وقّعت على هذا الإقرار بكامل إرادتي والتزامي بما ورد فيه.') +
          row(['اسم ولي الأمر: ' + fill(d.guardian, 40), 'التوقيع: ' + fill('', 27)]) + '</div>', '✂ ' + '- '.repeat(55));
      },
    },
    return_pledge: {
      tab: 'تعهد بعد الفصل', title: 'إقرار وتعهد', copies: 1, dateLabel: 'تاريخ الإصدار',
      statuses: ['تحت الملاحظة', 'ملتزم', 'إنذار نهائي', 'مخالف / فصل نهائي'], statusLabel: 'حالة الالتزام',
      fields: [F_GUARDIAN, { k: 'dismissal_date', label: 'تاريخ قرار الفصل', type: 'date' }, { k: 'return_date', label: 'تاريخ التعهد والعودة', type: 'date' }, { k: 'reason', label: 'سبب المخالفة / السلوكيات', type: 'textarea', full: true, max: 1500 }],
      cols: [C_GUARDIAN, col('تاريخ قرار الفصل', 'dismissal_date', true), col('تاريخ التعهد والعودة', 'return_date', true), col('سبب المخالفة / السلوكيات', 'reason')],
      body: function (r, d) {
        return p('العام الدراسي ' + year(), 'pr-meta') +
          row(['ولي أمر الطالب: ' + fill(r.student_name, 40), 'من الصف: ' + fill(d.section_name, 20)]) +
          p('تود إدارة المدرسة إبلاغكم قرار قبول عودة الطالب إلى المقاعد الدراسية بعد الانقطاع عنها بقرار فصل من الإدارة نتيجة ما يقوم به الطالب من سلوكيات ومخالفات وعدم الالتزام والانضباط باللوائح المدرسية.') +
          p('وعلى ذلك فإن ولي أمر الطالب يتحمل المسؤولية كاملة.') +
          p('أتعهد بعدم عودة الطالب إلى السلوكيات والمخالفات السابقة ويلتزم بالانضباط باللوائح المدرسية. وفي حال تكرار هذه السلوكيات يحق للإدارة فصل الطالب بشكل نهائي ولا يحق له العودة مرة أخرى.') +
          row(['توقيع ولي أمر الطالب' + signer(d), 'توقيع الإدارة المدرسية<br>' + fill('', 27)], 'fm-signs') +
          p('التاريخ: ' + (d.return_date ? fill(date(d.return_date)) : '____ / ____ / ' + year().slice(-4) + 'م'));
      },
    },
    suspend_week: {
      tab: 'فصل لمدة أسبوع', title: 'قرار فصل طالب لمدة أسبوع', copies: 2, dateLabel: 'تاريخ القرار',
      statuses: ['قيد الانتظار', 'نعم', 'لا'], statusLabel: 'تم إبلاغ ولي الأمر؟',
      fields: [{ k: 'from_day', label: 'اعتبارًا من تاريخ', type: 'date', required: true }, { k: 'to_day', label: 'إلى (آخر يوم)', type: 'date', required: true }, { k: 'reasons', label: 'أسباب القرار (المخالفات السلوكية)', type: 'textarea', full: true, max: 600, required: true }],
      cols: [col('اعتبارًا من تاريخ', 'from_day', true), col('إلى', 'to_day', true), col('أسباب القرار', 'reasons')],
      body: function (r, d) {
        return twice(copy('<b>' + CENTER + '  |  العام الدراسي ' + F.CFG.SCHOOL_YEAR + '</b></div>') +
          '<h3>قرار فصل طالب لمدة أسبوع</h3>' +
          row(['قرار إداري', 'التاريخ: ' + (r.issued_on ? fill(date(r.issued_on)) : '....../....../...........')]) +
          p('استنادًا إلى اللوائح الداخلية للمركز، وبعد دراسة سجل المخالفات الخاص بالطالب؛ المرفق بالقرار، واتخاذ الإجراءات الموضحة، تقرر ما يلي:') +
          row(['1- فصل الطالب / ' + fill(r.student_name, 40), 'من الصف: ' + fill(d.section_name, 16), 'اعتبارًا من تاريخ: ' + fill(date(d.from_day), 16)]) +
          p('2- جاءت أسباب القرار نتيجة ارتكاب الطالب مخالفات سلوكية متكررة منها:') + box(d.reasons, 3) +
          p('3- يبلغ ولي الأمر رسميًا بهذا القرار، ويسلم نسخة معتمدة عند الحضور.') +
          '<div class="fm-end"><p>مدير مركز فرسان الغد</p><p>التوقيع: ...........................</p></div></div>',
          '--------------------------------------------------  قص هنا  --------------------------------------------------');
      },
    },
    dismissal: {
      tab: 'فصل نهائي', title: 'قرار فصل طالب بسبب مخالفات سلوكية متكررة', copies: 1, dateLabel: 'تاريخ القرار',
      heading: function () { return 'قرار فصل طالب بسبب مخالفات سلوكية متكررة — العام الدراسي ' + F.CFG.SCHOOL_YEAR; },
      statuses: ['قيد الإبلاغ', 'تم الإبلاغ وتسليم النسخة', 'لم يحضر ولي الأمر'], statusLabel: 'حالة إبلاغ ولي الأمر',
      fields: [{ k: 'from_day', label: 'اعتبارًا من تاريخ', type: 'date', required: true }, { k: 'reasons', label: 'أسباب القرار (المخالفات السلوكية المتكررة)', type: 'textarea', full: true, max: 1500, required: true }]
        .concat(PROCS.map(function (x) { return yes(x[0], x[2]); })),
      cols: [col('تاريخ بدء الفصل', 'from_day', true), col('أسباب القرار / المخالفات', 'reasons')].concat(PROCS.map(function (x) { return col(x[2], x[0]); })),
      body: function (r, d) {
        return row(['التاريخ: ' + (r.issued_on ? fill(date(r.issued_on)) : '....../....../.........'), 'نوع القرار: قرار إداري']) +
          p('استنادًا إلى اللوائح الداخلية للمركز، وبعد دراسة سجل الطالب السلوكي ومراجعة التقارير الواردة من المعلمين والإدارة بشأن تكرار المخالفات السلوكية، وبناءً على محاضر الاجتماعات السابقة مع ولي الأمر، وعدم التزام الطالب بخطط المعالجة المقررة؛ تقرر ما يلي:') +
          '<h4>1- بيانات قرار الفصل</h4>' + p('اسم الطالب: ' + fill(r.student_name, 50)) +
          row(['الصف: ' + fill(d.section_name, 24), 'اعتبارًا من تاريخ: ' + fill(date(d.from_day), 24)]) +
          '<h4>2- أسباب القرار (المخالفات السلوكية المتكررة)</h4>' + p('جاءت أسباب القرار نتيجة ارتكاب الطالب مخالفات سلوكية متكررة منها:') + box(d.reasons, 5) +
          '<h4>3- الإجراءات الإصلاحية المتخذة قبل القرار</h4><table class="fm-t">' + PROCS.map(function (x) { return '<tr><td>' + x[1] + '</td><td>' + esc(d[x[0]] || 'نعم / لا') + '</td></tr>'; }).join('') + '</table>' +
          p('4- يبلغ ولي الأمر رسميًا بهذا القرار، ويسلم نسخة معتمدة عند الحضور.') +
          row(['توقيع ولي الأمر بالاستلام: ...........................', 'يعتمد، مدير مركز فرسان الغد: ...........................'], 'fm-signs');
      },
    },
    responsibility: {
      tab: 'تحمل المسؤولية', title: 'تعهد وإقرار تحمل مسؤولية الطالب', copies: 1, dateLabel: 'تاريخ الإصدار',
      statuses: ['بانتظار التوقيع', 'تم التوقيع والتسليم', 'مرفوض / يحتاج مراجعة'], statusLabel: 'حالة التعهد', statusDateLabel: 'تاريخ التسليم',
      fields: [F_GUARDIAN], cols: [C_GUARDIAN],
      body: function (r, d) {
        var blank = '    /      /  202';
        return p('العام الدراسي ' + year(), 'pr-meta') +
          row(['أنا ولي أمر الطالب: ' + fill(r.student_name, 40), 'المقيد في الصف: ' + fill(d.section_name, 20)]) +
          p('أتعهد وأقر أنا ولي أمر الطالب بكامل إرادتي المعتبرة وتحت إشراف وتوجيهات الإدارة المدرسية بما يلي:') +
          '<table class="fm-t fm-items"><tr><th>البند</th><th>نص التعهد والإقرار</th></tr>' + [
            ['1. المسؤولية الكاملة عن السلوك والسلامة الشخصية', 'أتحمل وحدي مسؤولية كافة تصرفات وسلوكيات ابني/ابنتي، المذكور أعلاه سواء داخل المدرسة أو خلال مشاركته في الأنشطة والفعاليات والرحلات المدرسية.'],
            ['2. الالتزام بالأنظمة واللوائح المدرسية', 'أتعهد بمتابعة التزام ابني/ابنتي التام باللوائح الداخلية للمدرسة والتعليمات السلوكية وأتحمل عواقب أي مخالفة وإهمال.'],
            ['3. إخلاء مسؤولية الإدارة المدرسية', 'بناءً على ما تقدم، فإنني أخلي إدارة المدرسة والمعلمين وكافة العاملين فيها من أي مسؤوليات عن أي أضرار عرضية ونتائج مترتبة على عدم التزام الطالب بالتعليمات.'],
          ].map(function (x) { return '<tr><td>' + x[0] + '</td><td>' + x[1] + '</td></tr>'; }).join('') + '</table>' +
          p('هذا إقرار مني بذلك، وتوقيعًا يفيد بالعلم والموافقة.') +
          row(['توقيع ولي الأمر' + signer(d) + '<br>التاريخ: <span class="fm-blank">' + blank + '</span>', 'توقيع الإدارة المدرسية<br>' + fill('', 27) + '<br>التاريخ: <span class="fm-blank">' + blank + '</span>'], 'fm-signs');
      },
    },
  };

  // الأسباب الطويلة لا تقص التوقيع ولا تنقله إلى صفحة ثانية: يُصغَّر خطها، وإن لم يكفِ تُدمج أسطرها في فقرة.
  // القياس قبل الطباعة: الصنف measure يعرض المطبوع مخفيًا بعرض A4.
  function fit(div) {
    var boxes = [].slice.call(div.querySelectorAll('.fm-box'));
    if (!boxes.length) return;
    div.classList.add('measure');
    function over() {
      var copies = [].slice.call(div.querySelectorAll('.fm-copy'));
      if (copies.length) return copies.some(function (c) { return c.scrollHeight > c.clientHeight + 1; });
      return div.querySelector('.pr-page').offsetHeight > div.offsetWidth * 297 / 210 - 4;
    }
    function shrink() {
      for (var size = 100; size >= 70; size -= 5) {
        boxes.forEach(function (b) { b.style.fontSize = size + '%'; });
        if (!over()) return true;
      }
      return false;
    }
    if (!shrink()) { boxes.forEach(function (b) { b.textContent = b.textContent.trim().replace(/\s*\n\s*/g, '؛ '); }); shrink(); }
    div.classList.remove('measure');
  }

  // rec = { student_name, issued_on, data }، أو null للنموذج الفارغ
  function print(kind, rec) {
    var k = KINDS[kind], r = rec || { student_name: '', issued_on: '', data: {} };
    F.printReport(k.heading ? k.heading() : k.title, k.body(r, r.data || {}), { cls: 'fm-sheet fm-' + kind, bare: k.copies === 2, prepare: fit, file: k.title + (r.student_name ? ' ' + r.student_name : '') });
  }
  F.FORMS = { KINDS: KINDS, print: print };
})();
