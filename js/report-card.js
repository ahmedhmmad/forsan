// حساب كشف الدرجات: وحدة نقية يشترك فيها الكشف المطبوع وصفحة ولي الأمر.
// الدرجة الناقصة null (تُعرض «—»)، والصفر درجة محسوبة. المادة التي ينقصها اختبار بلا مجموع ولا نسبة ولا تدخل في المعدل.
(function () {
  function label(p) { return p >= 90 ? ['ممتاز', 'green'] : p >= 80 ? ['جيد جدًا', 'green'] : p >= 65 ? ['جيد', ''] : p >= 50 ? ['مقبول', 'amber'] : ['راسب', 'red']; }
  // يزيل أخطاء الفاصلة العائمة حتى لا ينزل التقدير عند الحد (مثل 79.99999999999999 بدل 80)
  function clean(x) { return Math.round(x * 1e9) / 1e9; }

  // items = [{ id, max, sort }] بنود الفصل؛ subjects = [{ subject, scores: { itemId: number } }]؛ order = ترتيب المواد (CFG.SUBJECTS)
  // missing = عدد الدرجات الناقصة (لا عدد المواد)
  function compute(items, subjects, order) {
    var list = items.slice().sort(function (a, b) { return a.sort - b.sort; });
    var max = clean(list.reduce(function (a, it) { return a + it.max; }, 0));
    var missing = 0, pcts = [];
    function pos(s) { var i = order.indexOf(s.subject); return i < 0 ? order.length : i; }
    var rows = subjects.slice().sort(function (a, b) { return pos(a) - pos(b); }).map(function (s) {
      var sum = 0, gaps = 0;
      var scores = list.map(function (it) {
        var v = s.scores[it.id];
        if (typeof v !== 'number') { gaps++; return null; }
        sum += v; return v;
      });
      missing += gaps;
      var full = !gaps && max > 0, total = full ? clean(sum) : null, pct = full ? clean(sum / max * 100) : null;
      if (full) pcts.push(pct);
      return { subject: s.subject, scores: scores, total: total, max: max, pct: pct, label: full ? label(pct) : null };
    });
    var avg = pcts.length ? clean(pcts.reduce(function (a, b) { return a + b; }, 0) / pcts.length) : null;
    return { rows: rows, avg: avg, avgLabel: avg === null ? null : label(avg), missing: missing };
  }

  // اسم التوقيع: «أ.» ثم أول ثلاثة أجزاء، والاسم المركّب (عبد الله، أبو زيد، نور الدين) جزء واحد
  function signName(name) {
    var words = String(name || '').replace(/^\s*(أ\s*[.\/]|الأستاذة?\s)/, '').split(/\s+/).filter(Boolean), parts = [];
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      if (/^(عبد|أبو|ابو|أم)$/.test(w) && i + 1 < words.length) w += ' ' + words[++i];
      if (/^(الدين|الله)$/.test(words[i + 1] || '')) w += ' ' + words[++i];
      parts.push(w);
    }
    return parts.length ? 'أ. ' + parts.slice(0, 3).join(' ') : '';
  }

  FG.RC = { label: label, compute: compute, signName: signName };
})();
