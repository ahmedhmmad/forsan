// استيراد الطلاب من Excel (الواجهة): اختيار الملف ← معاينة ← حفظ. للمدير العام فقط. المنطق في js/student-import-data.js والحفظ في supabase/18_student_import.sql.
(function () {
  var F = FG, esc = F.esc, n = F.n;
  var KIND = { new: ['جديد', 'green'], update: ['تحديث', ''], fix: ['أكمل الاختيار', 'amber'], stop: ['يحتاج مراجعة', 'red'], same: ['بلا تغيير', 'gray'] };

  // أحدث بيانات الطلاب لحظة اختيار الملف، لا ما حُمّل عند فتح الصفحة
  function all(table, by) {
    var out = [];
    function page(from) {
      return F.S.sb.from(table).select('*').order(by).range(from, from + 999).then(function (r) {
        if (r.error) throw new Error(r.error.message);
        out = out.concat(r.data); return r.data.length === 1000 ? page(from + 1000) : out;
      });
    }
    return page(0);
  }
  function site() {
    return Promise.all([all('students', 'id'), all('student_details', 'student_id')]).then(function (r) {
      var details = {}; r[1].forEach(function (x) { details[x.student_id] = x; });
      return { details: details, sections: F.S.data.sections, students: r[0].map(function (x) { return { id: x.id, name: x.name, gender: x.gender || '', phone: x.phone || '', status: x.status, sectionId: x.section_id }; }) };
    });
  }
  function readFile(file) {
    if (!/\.xlsx$/i.test(file.name)) return Promise.reject(new Error('اختر ملف Excel بصيغة xlsx. إن كان بصيغة أقدم فافتحه في Excel واحفظه بصيغة xlsx.'));
    return Promise.all([F.loadExcelJS(), file.arrayBuffer()]).then(function (r) {
      var wb = new ExcelJS.Workbook();
      return wb.xlsx.load(r[1]).then(function () { return wb; }, function () { throw new Error('تعذّر فتح الملف: ليس ملف Excel صالحًا، أو أنه محمي بكلمة مرور.'); });
    }).then(function (wb) { var out = F.IMP.read(wb); if (out.error) throw new Error(out.error); return out; });
  }

  F.importStudents = function () {
    if (F.S.local || F.S.role !== 'superadmin') return;
    var input = document.createElement('input'); input.type = 'file'; input.accept = '.xlsx';
    input.onchange = function () { if (input.files[0]) open(input.files[0]); };
    input.click();
  };

  function open(file) {
    var dlg = document.createElement('dialog'), busy = false, saved = false, rows = [], choices = {}, only = null, filter = '', book, base;
    dlg.className = 'ed-dlg im-dlg';
    dlg.innerHTML = '<div class="ed-form"><div class="dlg-head"><div><h3>استيراد الطلاب من Excel</h3><small>' + esc(file.name) + '</small></div><button type="button" class="dlg-x" aria-label="إغلاق">×</button></div>' +
      '<div class="im-body"><div class="loading" role="status">جارٍ قراءة الملف ومقارنته بطلاب الموقع…</div></div><div class="ed-foot"><button type="button" class="btn" data-close>إغلاق</button></div></div>';
    document.body.appendChild(dlg);
    var body = dlg.querySelector('.im-body'), foot = dlg.querySelector('.ed-foot');
    function close() { if (!busy) dlg.close(); }
    dlg.querySelector('.dlg-x').onclick = close; foot.querySelector('[data-close]').onclick = close;
    dlg.addEventListener('cancel', function (e) { if (busy) e.preventDefault(); });
    dlg.addEventListener('close', function () { dlg.remove(); if (saved) location.reload(); });
    dlg.showModal();

    Promise.all([readFile(file), site()]).then(function (r) { book = r[0]; base = r[1]; if (dlg.open) preview(); })
      .catch(function (e) { body.innerHTML = '<div class="alert" role="alert"><span>' + esc(e.message || e) + '</span></div>'; });

    function opts(list, cur, empty) { return '<option value="">' + empty + '</option>' + list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === cur ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join(''); }
    function line(p) {
      var c = choices[p.row] || {}, pick = p.kind === 'new' || p.kind === 'fix' || c.gender || c.sectionId, sec = F.S.data.secById[p.sectionId], who = ' aria-label="';
      var was = p.student && F.S.data.secById[p.student.sectionId], moved = p.student && sec && p.student.sectionId !== p.sectionId;
      var info = p.reasons.map(function (t) { return '<li class="bad">' + esc(t) + '</li>'; }).concat(
        p.changes.filter(function (x) { return x.label !== 'الشعبة'; }).map(function (x) { return '<li>' + esc(x.label) + ': ' + (x.from === '—' ? '' : '<s>' + esc(x.from) + '</s> ← ') + '<b>' + esc(x.to) + '</b></li>'; }),
        p.notes.map(function (t) { return '<li class="warn">' + esc(t) + '</li>'; })).join('');
      return '<tr' + (p.include || p.kind === 'same' ? '' : ' class="off"') + '><td>' + (p.kind === 'same' ? '' : '<input type="checkbox" data-row="' + p.row + '" data-k="include"' + (p.include ? ' checked' : '') + who + 'استيراد ' + esc(p.name || 'الصف ' + p.row) + '">') + '</td><td class="n">' + n(p.row) + '</td>' +
        '<td class="nm">' + esc(p.name || '—') + '<small class="num">' + esc(p.national_id || '—') + '</small></td><td><span class="tag ' + KIND[p.kind][1] + '">' + KIND[p.kind][0] + '</span></td>' +
        '<td>' + (pick ? '<select data-row="' + p.row + '" data-k="sectionId"' + who + 'الشعبة">' + opts(F.S.data.sections.map(function (s) { return [s.id, s.name]; }), p.sectionId, '— اختر —') + '</select>' : esc(sec ? sec.name : '—')) + (moved ? '<small>كانت: ' + esc(was ? was.name : 'بلا شعبة') + '</small>' : '') + '</td>' +
        '<td>' + (pick ? '<select data-row="' + p.row + '" data-k="gender"' + who + 'الجنس">' + opts([['ذكر', 'ذكر'], ['أنثى', 'أنثى']], p.gender, '— اختر —') + '</select>' : esc(p.gender || '—')) + (p.guessed && p.kind !== 'stop' ? '<small class="warn">مقترح من الاسم</small>' : '') + '</td>' +
        '<td>' + (info ? '<ul>' + info + '</ul>' : '') + '</td></tr>';
    }
    function count(k) { return rows.filter(function (p) { return p.kind === k; }).length; }

    function preview() {
      body.innerHTML = '<div data-top></div><div class="chips" role="group" aria-label="تصفية الصفوف"></div><div class="table-wrap"><table class="t"><thead><tr><th><span class="im-sr">استيراد</span></th><th>الصف</th><th>الطالب</th><th>الحالة</th><th>الشعبة</th><th>الجنس</th><th>التفاصيل</th></tr></thead><tbody></tbody></table></div>';
      foot.innerHTML = '<button type="button" class="btn primary" data-save></button><button type="button" class="btn" data-close>إلغاء</button><span class="save-state" role="status"></span>';
      foot.querySelector('[data-close]').onclick = close; foot.querySelector('[data-save]').onclick = save;
      body.querySelector('.chips').onclick = function (e) {
        var c = e.target.closest('.chip'); if (!c) return;
        filter = c.dataset.kind; if (saved) return; only = filter ? rows.filter(function (p) { return p.kind === filter; }).map(function (p) { return p.row; }) : null; draw();
      };
      body.querySelector('tbody').onchange = function (e) {
        var t = e.target, row = t.dataset.row, k = t.dataset.k; if (!row || busy || saved) return;
        choices[row] = choices[row] || {}; choices[row][k] = t.type === 'checkbox' ? t.checked : t.value;
        say(''); draw();
        var again = body.querySelector('[data-row="' + row + '"][data-k="' + k + '"]'); if (again) again.focus();
      };
      draw();
    }
    function say(t, bad) { var m = foot.querySelector('.save-state'); m.textContent = t; m.className = 'save-state' + (bad ? ' bad' : ''); }
    function draw() {
      rows = F.IMP.plan(book.records, base, choices);
      var ready = F.IMP.payload(rows), add = ready.filter(function (x) { return !x.id; }).length, upd = ready.length - add, left = rows.filter(function (p) { return p.kind !== 'same' && !(p.include && p.send); }).length;
      var top = [];
      if (book.unknown.length) top.push('أعمدة لم تُعرف ولن تُستورد: ' + book.unknown.join('، '));
      if (book.others.length) top.push('قُرئت ورقة «' + book.sheet + '» فقط. أوراق أخرى فيها طلاب: ' + book.others.join('، '));
      if (upd) top.push('سيتغير ما هو مكتوب في «التفاصيل» عند ' + F.plural(upd, 'طالب واحد مسجّل', 'طالبين مسجّلين', 'طلاب مسجّلين', 'طالبًا مسجّلًا') + '. لتتمكن من الرجوع نزّل أولًا نسخة احتياطية من الإعدادات.');
      body.querySelector('[data-top]').innerHTML = top.map(function (t) { return '<div class="alert"><span>' + esc(t) + '</span></div>'; }).join('');
      body.querySelector('.chips').innerHTML = [['', 'الكل', rows.length]].concat(Object.keys(KIND).map(function (k) { return [k, KIND[k][0], count(k)]; })).filter(function (c) { return !c[0] || c[2] || c[0] === filter; }).map(function (c) {
        return '<button type="button" class="chip" data-kind="' + c[0] + '" aria-pressed="' + (c[0] === filter) + '">' + c[1] + '<b>' + n(c[2]) + '</b></button>';
      }).join('');
      body.querySelector('tbody').innerHTML = rows.filter(function (p) { return !only || only.indexOf(p.row) > -1; }).map(line).join('');
      var b = foot.querySelector('[data-save]'), parts = [];
      if (add) parts.push('إضافة ' + add); if (upd) parts.push('تحديث ' + upd);
      b.disabled = !ready.length; b.textContent = ready.length ? 'حفظ: ' + parts.join(' و') : 'لا يوجد ما يُحفظ';
      if (left) say(F.plural(left, 'صف واحد لن يُحفظ', 'صفّان لن يُحفظا', 'صفوف لن تُحفظ', 'صفًا لن تُحفظ') + ' (ناقص أو مستبعد)');
    }

    function save() {
      var send = F.IMP.payload(rows); if (!send.length || busy) return;
      busy = true; dlg.querySelectorAll('button, select, input').forEach(function (b) { b.disabled = true; }); say('جارٍ الحفظ… لا تغلق الصفحة');
      F.S.sb.rpc('students_import', { p_rows: send }).then(function (r) { if (r.error) throw r.error; return r.data; }).then(function (d) {
        busy = false; saved = true; done(d);
      }).catch(function (e) {
        busy = false; dlg.querySelectorAll('button, select, input').forEach(function (b) { b.disabled = false; });
        var m = 'لم يُحفظ شيء: ' + (e.message || e);
        if (e.code === 'PGRST202' || e.code === '42883') m = 'شغّل الملف supabase/18_student_import.sql في Supabase أولًا، ثم اضغط حفظ مرة أخرى.';
        else if (!e.code) {
          saved = true;   // الإغلاق يعيد تحميل الصفحة، فلا تبقى فيها بيانات قديمة
          body.querySelectorAll('select, input').forEach(function (b) { b.disabled = true; }); foot.querySelector('[data-save]').disabled = true;
          m = 'انقطع الاتصال قبل وصول الرد، وقد يكون الحفظ تم. أغلق النافذة ثم أعد اختيار الملف: ما حُفظ سيظهر «بلا تغيير».';
        }
        say(m, true);
      });
    }
    function done(d) {
      var rest = rows.filter(function (p) { return p.kind !== 'same' && !(p.include && p.send); });
      dlg.querySelector('.dlg-x').disabled = false;
      body.innerHTML = '<div class="alert ok" role="status"><span>تم الحفظ: أُضيف ' + n(d.added) + ' وحُدّثت بيانات ' + n(d.changed) + '.</span></div>' +
        (rest.length ? '<h4>لم يُحفظ من الكشف</h4><ul class="im-rest">' + rest.map(function (p) { return '<li>' + esc(p.name || 'الصف ' + p.row) + (p.reasons.length ? ': ' + esc(p.reasons.join('، ')) : ' (مستبعد)') + '</li>'; }).join('') + '</ul>' : '');
      foot.innerHTML = '<button type="button" class="btn primary" data-close>إغلاق وتحديث القائمة</button>'; foot.querySelector('[data-close]').onclick = close; foot.querySelector('[data-close]').focus();
    }
  }
})();
