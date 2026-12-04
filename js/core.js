// النواة: الحالة العامة، تحميل البيانات، أدوات مساعدة، التوجيه (hash router).
// كل الملفات تشترك في نطاق عام واحد؛ نستعمل كائنًا واحدًا FG لتفادي تعارض الأسماء.
window.FG = (function () {
  var CFG = window.APP_CONFIG;
  var NAV = [
    ['home', 'الرئيسية', '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'],
    ['students', 'الطلاب', '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5"/><path d="M22 9v6"/>'],
    ['staff', 'العاملون', '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 14c2.8 0 4.6 1.8 4.6 4.5"/>'],
    ['grades', 'الدرجات', '<path d="M5 3h11l4 4v14H5z"/><path d="M15 3v5h5"/><path d="M8.5 13l2 2 4-4.5"/><path d="M8.5 18h7"/>'],
  ];
  var ICONS = {
    students: NAV[1][2], staff: NAV[2][2], sections: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/>',
    teacher: '<path d="M3 4h18v12H3z"/><path d="M8 20h8M12 16v4"/><circle cx="9" cy="9" r="1.6"/><path d="M13 8.5h5M13 12h4"/>',
    grades: NAV[3][2],
  };
  var S = { data: null, pages: {}, current: null };

  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function n(v) { return '<span class="num">' + Number(v).toLocaleString('en-US') + '</span>'; }
  function svg(path, size, extra) { return '<svg viewBox="0 0 24 24" width="' + (size || 22) + '" height="' + (size || 22) + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ' + (extra || '') + ' aria-hidden="true">' + path + '</svg>'; }
  function norm(s) {
    return String(s == null ? '' : s).replace(/[ً-ٟـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim().toLowerCase();
  }
  function fmtDate(iso) { return iso ? iso.split('-').reverse().join('/') : ''; }
  function plural(count, one, two, few, many) { return count === 1 ? one : count === 2 ? two : count <= 10 ? count + ' ' + few : count + ' ' + many; }
  function el(id) { return document.getElementById(id); }
  function download(name, text, type) {
    var blob = new Blob(['﻿' + text], { type: type || 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function csv(rows) {
    return rows.map(function (r) { return r.map(function (c) { c = String(c == null ? '' : c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(','); }).join('\r\n');
  }
  // رقم هاتف للعرض/الاتصال/واتساب (مصر)
  function phoneCell(p) {
    if (!p) return '<span class="tag gray">غير مسجّل</span>';
    return '<span style="white-space:nowrap"><a class="num" href="tel:' + esc(p) + '">' + esc(p) + '</a> <a class="tag green" target="_blank" rel="noopener" href="https://wa.me/2' + esc(p) + '" title="مراسلة عبر واتساب">واتساب</a></span>';
  }

  // ----- تحميل البيانات -----
  // نقطة الاستبدال: عند اعتماد Supabase تُستبدل هذه الدالة بقراءة الجداول مع الإبقاء على نفس شكل الكائن.
  function loadData() {
    return fetch(CFG.DATA_URL + '?v=' + window.APP_BUILD).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (d) {
      var secById = {}, staffById = {};
      d.sections.forEach(function (s) { secById[s.id] = s; });
      d.staff.forEach(function (p) { staffById[p.id] = p; });
      d.students.forEach(function (st) { var s = secById[st.sectionId]; st.section = s ? s.name : ''; st.stage = s ? s.stage : ''; });
      d.secById = secById; d.staffById = staffById;
      S.data = d; return d;
    });
  }

  // ----- التوجيه -----
  function parseHash() {
    var h = location.hash.replace(/^#\/?/, ''), q = {}, i = h.indexOf('?');
    if (i > -1) { h.slice(i + 1).split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) q[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ''); }); h = h.slice(0, i); }
    return { page: h || 'home', q: q };
  }
  function go(page, q) {
    var qs = q ? '?' + Object.keys(q).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(q[k]); }).join('&') : '';
    location.hash = '#/' + page + qs;
  }
  function renderNav(cur) {
    el('nav').innerHTML = NAV.map(function (x) {
      return '<a href="#/' + x[0] + '"' + (x[0] === cur ? ' aria-current="page"' : '') + '>' + svg(x[2], 22) + '<span>' + x[1] + '</span></a>';
    }).join('');
  }
  function route() {
    var r = parseHash(), page = S.pages[r.page] ? r.page : 'home';
    S.current = page; renderNav(page); document.body.classList.remove('nav-open');
    var app = el('app');
    if (!S.data) { app.innerHTML = '<div class="loading">جارٍ تحميل البيانات…</div>'; return; }
    try { S.pages[page](app, r.q); window.scrollTo(0, 0); }
    catch (e) { app.innerHTML = '<div class="card empty">تعذّر عرض الشاشة: ' + esc(e.message) + '</div>'; if (window.console) console.error(e); }
  }
  function register(name, fn) { S.pages[name] = fn; }

  function boot() {
    var now = new Date();
    el('side-year').textContent = CFG.SCHOOL_YEAR; el('mast-year').textContent = CFG.SCHOOL_YEAR;
    el('mast-date').textContent = now.toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    el('menu-btn').onclick = function () { document.body.classList.toggle('nav-open'); };
    el('side-scrim').onclick = function () { document.body.classList.remove('nav-open'); };
    window.addEventListener('hashchange', route);
    route();
    loadData().then(function (d) {
      var c = d.center;
      el('mast-sub').innerHTML = [c.place, 'الفترة ' + c.shift, c.days].map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('');
      route();
    }).catch(function (e) {
      el('app').innerHTML = '<div class="card empty"><h3>تعذّر تحميل البيانات</h3><p>شغّل <b class="num">npm run data</b> لإنشاء ملف البيانات ثم أعد المحاولة، وتأكد أنك تفتح الموقع عبر الخادم المحلي <b class="num">npm run serve</b>.</p><p class="num">' + esc(e.message) + '</p></div>';
    });
  }

  return { CFG: CFG, S: S, esc: esc, n: n, svg: svg, ICONS: ICONS, norm: norm, fmtDate: fmtDate, el: el, download: download, csv: csv, phoneCell: phoneCell, register: register, go: go, boot: boot, plural: plural };
})();
