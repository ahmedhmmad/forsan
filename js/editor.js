// نافذة تحرير عامة: F.openEditor({ title, sub, groups:[{ title, fields:[{ k, label, type, options, full, required, dir }] }], values, readonly, onSave })
// type: text | textarea | date | number | select (options: [[قيمة, عنوان], ...]). onSave(vals) تُرجع Promise؛ إن حملت {error} تُعرض الرسالة ولا تُغلق النافذة.
(function () {
  var F = FG, esc = F.esc;

  function control(f, v, ro) {
    var id = 'ed-' + f.k, dis = ro ? ' disabled' : '', dir = f.dir ? ' dir="' + f.dir + '"' : '', req = f.required && !ro ? ' required' : '';
    v = v == null ? '' : v;
    if (f.type === 'select') return '<select id="' + id + '"' + dis + req + '>' + f.options.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(v) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
    if (f.type === 'textarea') return '<textarea id="' + id + '" rows="3"' + dis + '>' + esc(v) + '</textarea>';
    return '<input id="' + id + '" type="' + (f.type || 'text') + '" value="' + esc(v) + '"' + dir + dis + req + (f.type === 'number' ? ' min="0" step="any"' : '') + '>';
  }

  F.openEditor = function (o) {
    var ro = !!o.readonly, dlg = document.createElement('dialog'), fields = [];
    dlg.className = 'ed-dlg';
    var body = o.groups.map(function (g) {
      return (g.title ? '<h4 class="ed-group full">' + esc(g.title) + '</h4>' : '') + g.fields.map(function (f) {
        fields.push(f);
        return '<label class="ed-f' + (f.full ? ' full' : '') + '"><span>' + esc(f.label) + (f.required && !ro ? ' *' : '') + '</span>' + control(f, o.values[f.k], ro) + '</label>';
      }).join('');
    }).join('');
    dlg.innerHTML = '<form class="ed-form" novalidate><div class="dlg-head"><div><h3>' + esc(o.title) + '</h3>' + (o.sub ? '<small>' + esc(o.sub) + '</small>' : '') + '</div><button type="button" class="dlg-x" aria-label="إغلاق">×</button></div>' +
      '<div class="ed-body">' + body + '</div><div class="alert" id="ed-err" hidden style="margin:0 22px"></div>' +
      '<div class="ed-foot">' + (ro ? '' : '<button class="btn primary" type="submit" id="ed-save">حفظ التعديلات</button>') + '<button type="button" class="btn" id="ed-cancel">' + (ro ? 'إغلاق' : 'إلغاء') + '</button></div></form>';
    document.body.appendChild(dlg);
    function close() { dlg.close(); }
    dlg.querySelector('.dlg-x').onclick = close; dlg.querySelector('#ed-cancel').onclick = close;
    dlg.addEventListener('close', function () { dlg.remove(); });
    var form = dlg.querySelector('form'), err = dlg.querySelector('#ed-err');
    form.onsubmit = function (e) {
      e.preventDefault(); if (ro) return;
      var vals = {}, bad = null;
      fields.forEach(function (f) {
        var raw = dlg.querySelector('#ed-' + f.k).value, t = raw.trim();
        if (f.required && !t && !bad) bad = f.label + ' مطلوب';
        vals[f.k] = f.type === 'date' ? (t || null) : f.type === 'number' ? (t === '' ? null : Number(t)) : t;
        if (f.type === 'number' && t !== '' && !(Number(t) >= 0) && !bad) bad = f.label + ': أدخل رقمًا صحيحًا';
        if (f.pattern && t && !f.pattern.test(t) && !bad) bad = f.patternMsg || (f.label + ' غير صالح');
      });
      function show(t) { err.textContent = t; err.hidden = false; }
      if (bad) return show(bad);
      err.hidden = true;
      var btn = dlg.querySelector('#ed-save'); btn.disabled = true; btn.textContent = 'جارٍ الحفظ…';
      Promise.resolve(o.onSave(vals)).then(function (r) {
        if (r && r.error) { btn.disabled = false; btn.textContent = 'حفظ التعديلات'; return show(r.error); }
        close();
      }).catch(function (x) { btn.disabled = false; btn.textContent = 'حفظ التعديلات'; show(x.message || String(x)); });
    };
    dlg.showModal();
    var first = dlg.querySelector('input:not([disabled]),select:not([disabled])'); if (first) first.focus();
  };
})();
