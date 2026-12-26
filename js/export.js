// تصدير التقارير: Excel (.xlsx) و PDF (عبر الطباعة) مع ترويسة المركز وتذييله (assets/lh-*.png)، وترويسة الطباعة العامة.
// الصيغة المشتركة: rows = [ [عناوين الأعمدة...], [صف...], ... ]  (الصف الأول عناوين).
(function () {
  var F = FG, esc = F.esc, ALT = 'مركز فرسان الغد التعليمي';
  // ورق المركز: ترويسة وتذييل. النسخة العريضة (-wide) للصفحات بالعرض وأوراق Excel العريضة. w × h مقاس الصورة.
  var LH = {
    tall: { head: { src: 'assets/lh-header.png', w: 1055, h: 246 }, foot: { src: 'assets/lh-footer.png', w: 1055, h: 157 } },
    wide: { head: { src: 'assets/lh-header-wide.png', w: 2200, h: 246 }, foot: { src: 'assets/lh-footer-wide.png', w: 2200, h: 157 } }
  };

  function today() { return new Date().toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }); }
  function stampName() { var d = new Date(), p = function (x) { return (x < 10 ? '0' : '') + x; }; return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()); }
  function metaLine(count) { return 'العام الدراسي ' + F.CFG.SCHOOL_YEAR + ' · ' + today() + (count != null ? ' · عدد السجلات: ' + count : ''); }
  function save(blob, name) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1500);
  }

  // ---------- PDF: صفحة تقرير كاملة تُطبع (اختر «حفظ بصيغة PDF» من نافذة الطباعة) ----------
  F.exportPdf = function (title, rows, o) {
    var head = rows[0], body = rows.slice(1);
    F.printReport(title, '<p class="pr-meta">' + esc(metaLine(body.length)) + '</p>' +
      '<table class="pr-t"><thead><tr class="pr-gap"><th colspan="' + (head.length + 1) + '"></th></tr><tr><th>#</th>' + head.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      body.map(function (r, i) { return '<tr><td>' + (i + 1) + '</td>' + r.map(function (c) { return '<td>' + esc(c == null ? '' : c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody><tfoot><tr class="pr-gap"><td colspan="' + (head.length + 1) + '"></td></tr></tfoot></table>', o);
  };
  // يطبع html وحده تحت الترويسة والعنوان. o: { cls: صنف CSS، file: اسم الملف المقترح، prepare(div): قبل الطباعة، bare: بلا ترويسة المركز ولا العنوان (المحتوى يحمل ترويسته) }
  F.printReport = function (title, html, o) {
    o = o || {};
    var old = document.getElementById('print-report'); if (old) old.remove();
    var div = document.createElement('div');
    div.id = 'print-report'; div.className = o.cls || '';
    // الصورتان ثابتتان فتتكرران في كل صفحة؛ وصفّا الرأس والذيل في الجدول يحجزان مكانهما فلا يغطيان المحتوى
    var lh = LH[/(^| )land( |$)/.test(div.className) ? 'wide' : 'tall'];
    div.innerHTML = o.bare ? html : '<img class="pr-lh" src="' + lh.head.src + '" alt="' + ALT + '"><img class="pr-lf" src="' + lh.foot.src + '" alt="">' +
      '<table class="pr-page"><thead><tr><td><div class="pr-top"></div></td></tr></thead><tbody><tr><td><h2 class="pr-title">' + esc(title) + '</h2>' + html + '</td></tr></tbody><tfoot><tr><td><div class="pr-bot"></div></td></tr></tfoot></table>';
    document.body.appendChild(div);
    document.body.classList.add('printing-report');
    var oldTitle = document.title; document.title = (o.file || title) + ' - ' + stampName();
    function done() { document.body.classList.remove('printing-report'); div.remove(); document.title = oldTitle; }
    window.addEventListener('afterprint', done, { once: true });
    function go() { if (o.prepare) o.prepare(div); setTimeout(function () { window.print(); }, 50); }
    Promise.all([].map.call(div.querySelectorAll('img'), function (img) {
      return img.complete ? null : new Promise(function (ok) { img.onload = img.onerror = ok; });
    })).then(go);
  };

  // ---------- Excel ----------
  function loadExcelJS() {
    if (window.ExcelJS) return Promise.resolve();
    return new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
      s.onload = ok; s.onerror = function () { no(new Error('تعذّر تحميل مكتبة Excel (تحقق من الاتصال بالإنترنت)')); };
      document.head.appendChild(s);
    });
  }
  F.loadExcelJS = loadExcelJS;   // يستعملها أيضًا استيراد الطلاب
  // o: { name: اسم الورقة، meta: السطر تحت العنوان، foot: صفوف ختامية بلا ترقيم (الصف بخانة واحدة يُدمج)، more: [أوراق أخرى { name, title, rows, meta, foot }] }
  F.exportXlsx = function (filename, title, rows, o) {
    var urls = [LH.tall.head, LH.tall.foot, LH.wide.head, LH.wide.foot].map(function (p) {
      return fetch(p.src).then(function (r) { if (!r.ok) throw new Error('تعذّر تحميل صورة الترويسة'); return r.arrayBuffer(); });
    });
    return Promise.all([loadExcelJS()].concat(urls)).then(function (res) {
      var wb = new ExcelJS.Workbook(); wb.creator = 'مركز فرسان الغد التعليمي'; wb.created = new Date();
      var ids = res.slice(1).map(function (b) { return wb.addImage({ buffer: b, extension: 'png' }); });
      var pic = { tall: { head: ids[0], foot: ids[1] }, wide: { head: ids[2], foot: ids[3] } };
      [Object.assign({ title: title, rows: rows }, o)].concat((o && o.more) || []).forEach(function (s) { addSheet(wb, pic, s); });
      return wb.xlsx.writeBuffer();
    }).then(function (buf) {
      save(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), filename + '-' + stampName() + '.xlsx');
    }).catch(function (e) { alert('تعذّر تصدير Excel: ' + (e.message || e)); });
  };
  function addSheet(wb, pic, s) {
    var head = s.rows[0], body = s.rows.slice(1), foot = s.foot || [], ncol = head.length + 1;
    var ws = wb.addWorksheet((s.name || s.title).replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 31), { views: [{ rightToLeft: true }] });

    // عرض الأعمدة من المحتوى، مع حدّ أدنى للعرض الكلي كي تظهر الترويسة بحجم مقروء
    var widths = [5];
    head.forEach(function (h, c) {
      var w = String(h == null ? '' : h).length;
      body.forEach(function (r) { w = Math.max(w, String(r[c] == null ? '' : r[c]).length); });
      widths.push(Math.min(Math.max(w + 3, 9), 42));
    });
    var px = function (w) { return Math.round(w * 7 + 5); }, total = widths.reduce(function (a, w) { return a + px(w); }, 0);
    if (total < 780) { var k = 780 / total; widths = widths.map(function (w) { return w * k; }); total = widths.reduce(function (a, w) { return a + px(w); }, 0); }
    ws.columns = widths.map(function (w) { return { width: w }; });

    // الترويسة فوق الجدول والتذييل تحته: صورة بعرض الجدول، تحجز صفوفًا بالارتفاع المناسب
    var shape = total > 1000 ? 'wide' : 'tall', imgW = Math.min(total, 1400);
    function place(part, row) {   // row: رقم أول صف (من 1). يرجع عدد الصفوف التي تشغلها الصورة
      var p = LH[shape][part], h = Math.round(imgW * p.h / p.w), n = Math.ceil(h / 20);
      for (var i = 0; i < n; i++) ws.getRow(row + i).height = 15;
      ws.addImage(pic[shape][part], { tl: { col: 0, row: row - 1 }, ext: { width: imgW, height: h } });
      return n;
    }

    var r = place('head', 1) + 1;
    ws.mergeCells(r, 1, r, ncol); var t = ws.getCell(r, 1);
    t.value = s.title; t.font = { name: 'Tahoma', size: 18, bold: true, color: { argb: 'FF0A2E4D' } }; t.alignment = { horizontal: 'center', vertical: 'middle' }; ws.getRow(r).height = 32;
    r++; ws.mergeCells(r, 1, r, ncol); var m = ws.getCell(r, 1);
    m.value = s.meta || metaLine(body.length); m.font = { name: 'Tahoma', size: 11, color: { argb: 'FF7088A0' } }; m.alignment = { horizontal: 'center' };
    r += 2;

    var hr = r, line = { style: 'thin', color: { argb: 'FFDCE9F3' } }, box = { top: line, bottom: line, left: line, right: line };
    var hrow = ws.getRow(hr); hrow.height = 26;
    ['#'].concat(head).forEach(function (h, c) {
      var cell = hrow.getCell(c + 1); cell.value = h;
      cell.font = { name: 'Tahoma', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B5F9B' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; cell.border = box;
    });
    body.forEach(function (row, i) {
      var xr = ws.getRow(hr + 1 + i);
      [i + 1].concat(row).forEach(function (v, c) {
        var cell = xr.getCell(c + 1); cell.value = v == null ? '' : v;
        cell.font = { name: 'Tahoma', size: 11, color: { argb: 'FF34495C' } };
        cell.alignment = { horizontal: c === 0 || typeof v === 'number' ? 'center' : 'right', vertical: 'middle', wrapText: true };
        cell.border = box;
        if (i % 2) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F8FC' } };
      });
    });
    foot.forEach(function (row, i) {
      var y = hr + 1 + body.length + i, xr = ws.getRow(y), one = row.length === 1;
      if (one) { ws.mergeCells(y, 1, y, ncol); xr.height = 18 * String(row[0]).split('\n').reduce(function (a, l) { return a + Math.max(1, Math.ceil(l.length / 90)); }, 0) + 6; }
      (one ? row : [''].concat(row)).forEach(function (v, c) {
        var cell = xr.getCell(c + 1); cell.value = v; cell.border = box;
        cell.font = { name: 'Tahoma', size: 11, bold: !one, color: { argb: 'FF0A2E4D' } };
        cell.alignment = { horizontal: typeof v === 'number' ? 'center' : 'right', vertical: 'middle', wrapText: true };
        if (!one) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF4FB' } };
      });
    });
    place('foot', hr + body.length + foot.length + 2);
    ws.views = [{ rightToLeft: true, state: 'frozen', ySplit: hr }];
    ws.pageSetup = { paperSize: 9, orientation: ncol > 7 ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.5, header: 0.2, footer: 0.2 } };
    ws.pageSetup.printTitlesRow = hr + ':' + hr;
  }

  // ---------- ترويسة الطباعة العامة (زر «طباعة» وCtrl+P): اسم الشاشة والتاريخ تحت الصورة ----------
  window.addEventListener('beforeprint', function () {
    var m = document.getElementById('print-meta'); if (!m) return;
    var h = document.querySelector('#app h2');
    m.textContent = (h ? h.textContent + ' · ' : '') + metaLine();
  });
})();
