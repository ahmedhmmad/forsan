// استيراد الطلاب (المنطق بلا واجهة): قراءة كشف Excel ← سجلات ← مقارنتها بطلاب الموقع ← ما يُرسل إلى students_import (supabase/18_student_import.sql).
// الواجهة في js/student-import.js. القاعدة: لا تخمين. ما لا يُفهم يُذكر للمستخدم ولا يُحفظ، والخانة الفارغة لا تمسح شيئًا.
(function () {
  var F = FG, FIELDS = F.STU.FIELDS, BY = {}, LABEL = { name: 'اسم الطالب', gender: 'الجنس', phone: 'هاتف ولي الأمر', section: 'الشعبة' };
  FIELDS.forEach(function (f) { BY[f.k] = f; LABEL[f.k] = f.label; });
  BY.phone = { k: 'phone' };
  var YESNO = ['prev_school', 'talents', 'martyr_relation', 'war_injury', 'illness', 'disability', 'family_illness'];   // «لا» فيها تعني عدم الوجود
  var PHONES = ['phone', 'student_phone', 'alt_phone', 'whatsapp'];

  // ---------- قيم الخلايا ----------
  function isDate(v) { return Object.prototype.toString.call(v) === '[object Date]'; }
  function raw(v) {   // قيمة ExcelJS: نص منسّق، أو معادلة، أو رابط
    if (v == null) return '';
    if (typeof v !== 'object' || isDate(v)) return v;
    if (v.richText) return v.richText.map(function (t) { return t.text; }).join('');
    if ('result' in v) return raw(v.result);
    return 'text' in v ? raw(v.text) : '';
  }
  function iso(d) { return isNaN(d) ? '' : d.toISOString().slice(0, 10); }
  function clean(v) {
    v = raw(v); if (isDate(v)) return iso(v);
    return String(v).replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/[٠-٩]/g, function (c) { return c.charCodeAt(0) - 1632; }).replace(/[۰-۹]/g, function (c) { return c.charCodeAt(0) - 1776; })
      .replace(/\s+/g, ' ').trim().replace(/^'+\s*/, '');
  }
  // علامات «لا شيء»: صفر أو شرطات أو رموز بلا أي حرف أو رقم، أو خطأ إكسل مثل #N/A
  function none(t) { return /^(0|o|n\/a|#[a-z\/0!?]+)$/i.test(t) || !/[\u0621-\u063A\u0641-\u064Aa-z0-9]/i.test(t); }
  function words(s) { return F.norm(s).replace(/[^\u0621-\u064Aa-z0-9]+/g, ' ').replace(/(^| )عبد ال/g, '$1عبدال').trim(); }
  // للمقارنة فقط: «لؤي» و«لوي»، و«دعاء» و«دعا»، و«محمدصابر» و«محمد صابر» اسم واحد
  function parts(name) { return words(name).replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ء/g, '').split(' '); }
  function key(name) { return parts(name).join(''); }

  function phone(t) {   // الرقم موحّدًا، أو '' إن لم يكن صالحًا
    var p = t.replace(/[\s\-().]/g, '').replace(/^00/, '+').replace(/^\+?20(?=1\d{9}$)/, '0').replace(/^1(?=\d{9}$)/, '01').replace(/^97(?=[02]5\d{8}$)/, '+97');
    return /^(01\d{9}|05\d{8}|\+\d{10,14})$/.test(p) ? p : '';
  }
  var OLD = new Date(new Date().getFullYear() - 2, 0, 1).getTime();   // أحدث ميلاد مقبول: «30/6» في إكسل تصير تاريخًا في السنة الحالية
  function date(v, from, to) {
    var t = clean(v), y = '', m;
    if (isDate(raw(v))) y = t;
    else if (/^\d{5}(\.\d+)?$/.test(t)) y = iso(new Date(Math.floor(Number(t) - 25569) * 864e5));   // رقم تاريخ إكسل
    else if ((m = t.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/)) || (m = t.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/))) {   // اليوم قبل الشهر
      var a = m[1].length === 4 ? [m[1], m[2], m[3]] : [m[3], m[2], m[1]];
      y = a[0] + '-' + ('0' + a[1]).slice(-2) + '-' + ('0' + a[2]).slice(-2);
      if (iso(new Date(y + 'T00:00:00Z')) !== y) y = '';
    }
    return y >= from && y <= iso(new Date(to || Date.now())) ? y : '';
  }
  function bare(t) { return words(t).replace(/^ال/, ''); }
  var ALIAS = { 'والد': 'اب', 'والده': 'ام' };
  function gender(t) { var w = bare(t); return /^(ذكر|ولد|طالب|male|m)$/.test(w) ? 'ذكر' : /^(انثي|بنت|طالبه|female|f)$/.test(w) ? 'أنثى' : ''; }
  function hood(t) {   // «مج 43» و«43» و«المجاورة 43» ← «مجاورة 43»
    var m = words(t).match(/^((?:ال)?(?:مجاوره|مجاور|مج|حي))? ?(\d+)$/);
    return m ? (/حي$/.test(m[1] || '') ? 'حي ' : 'مجاورة ') + m[2] : t;
  }
  // { v: القيمة } أو { bad: نص لا يصلح } أو {} لخانة فارغة
  function value(k, cell) {
    var t = clean(cell), f = BY[k] || {}, r;
    if (t === '') return {};
    if (f.type === 'number') {
      if (t !== '0' && none(t)) return {};
      r = /^لا( يوجد)?$/.test(t) ? 0 : /^\d+(\.\d+)?( ?جنيه)?$/.test(t) ? parseFloat(t) : NaN;
      return r >= 0 && r <= f.max && !(f.int && r % 1) ? { v: r } : { bad: t };
    }
    if (none(t)) return {};
    if (PHONES.indexOf(k) > -1) { if (/^(لا|لا يوجد|نفسه|نفس الرقم)$/.test(t)) return {}; r = phone(t); return r ? { v: r } : { bad: t }; }
    if (f.type === 'date') { r = k === 'birth_date' ? date(cell, '1990-01-01', OLD) : date(cell, '2000-01-01'); return r ? { v: r } : { bad: t }; }
    if (k === 'gender') { r = gender(t); return r ? { v: r } : { bad: t }; }
    if (k === 'guardian_id') { r = t.replace(/[\s\-]/g, ''); return /^\d{9}$/.test(r) ? { v: r } : { bad: t }; }
    if (f.type === 'select') { r = bare(t); r = ALIAS[r] || r; r = f.options.filter(function (o) { return bare(o) === r; })[0]; return r ? { v: r } : { bad: t }; }
    return { v: k === 'neighborhood' ? hood(t) : YESNO.indexOf(k) > -1 && /^لا (يوجد|توجد)$/.test(t) ? 'لا' : t };
  }

  // ---------- عناوين الأعمدة: أسماء الحقول في الموقع أولًا، ثم صيغ كشوف المركز. أول قاعدة تنطبق هي المعتمدة ----------
  // الحقول الأساسية لا تُقبل إلا بعناوين كل كلماتها معروفة: «رقم هوية الأب» و«الصف السابق» و«مكان الميلاد» ليست للطالب الآن، فتُذكر ولا تُستورد
  var WHO = ['طالب', 'طالبه', 'ه'], TEL = ['جوال', 'هاتف', 'موبايل', 'تلفون', 'محمول'], CALL = TEL.concat('رقم', 'تواصل', 'للتواصل', 'اتصال', 'للاتصال', 'اساسي');
  function made(must, list) {   // فيه إحدى كلمات must، وكل كلماته من must و list
    var ok = must.concat(list);
    return { test: function (t) { var w = t.split(' ').map(function (x) { return x.length > 3 ? x.replace(/^ال/, '') : x; }); return must.some(function (m) { return w.indexOf(m) > -1; }) && w.every(function (x) { return ok.indexOf(x) > -1; }); } };
  }
  function both(a, b) { return { test: function (t) { return a.test(t) && b.test(t); } }; }
  var EXACT = {}, MAIN = ['name', 'national_id', 'section', 'gender', 'phone', 'birth_date'], RULES = [
    [both(/ولي/, made(['هويه'], ['رقم', 'ولي', 'امر', 'موجود'].concat(WHO))), 'guardian_id'], [made(['هويه'], ['رقم', 'ارقام', '9', 'وطنيه', 'شخصيه', 'فلسطينيه'].concat(WHO)), 'national_id'],
    [made(['ميلاد', 'مواليد'], ['تاريخ', 'يوم'].concat(WHO)), 'birth_date'], [made(['جنس'], WHO), 'gender'],
    [/واتس(?!.*(^| )(ال)?(اب|ام|والد|والده|اخ|اخت)( |$))/, 'whatsapp'], [both(/بديل|اخر|ثاني|اضافي/, made(TEL, CALL.concat('بديل', 'اخر', 'ثاني', 'اضافي', 'ولي', 'امر'))), 'alt_phone'],
    [made(TEL, CALL.concat('ولي', 'امر')), 'phone'], [both(/ولي/, made(TEL, CALL.concat('ولي', 'امر', WHO))), 'phone'], [made(TEL, CALL.concat(WHO)), 'student_phone'],
    [/سيسجل/, 'section'], [made(['صف', 'شعبه'], ['والشعبه', 'حالي', 'حاليه', 'دراسي', 'دراسيه', 'جديد', 'جديده'].concat(WHO)), 'section'], [made(['اسم'], ['رباعي', 'رباعيا', 'كامل', 'كاملا'].concat(WHO)), 'name'],
    [/اخر مرحله/, 'last_grade'],
    [/^(ال)?اسم.*(ملا|المعلم)/, 'filled_by'], [/^(ال)?اسم.*ولي/, 'guardian_name'], [/صله/, 'guardian_relation'],
    [/وظيفه الاب/, 'father_job'], [/وظيفه الام/, 'mother_job'], [/وجود الاب/, 'father_status'], [/خروج.*غزه/, 'left_gaza_date'],
    [/افراد/, 'family_count'], [/عدد الابناء/, 'siblings_count'], [/شهيد/, 'martyr_relation'], [/اصابه/, 'war_injury'], [/مشكله مرضيه/, 'illness'], [/اعاقه/, 'disability'],
    [/اسره.*مري?ض|مرض.*اسره/, 'family_illness'], [/وضع المادي/, 'financial_status'], [/حاله السكن/, 'housing_status'], [/ايجار/, 'rent'], [/كفاله/, 'sponsorship'],
    [/تفصيلي|^(ال)?عنوان$/, 'address'], [/مجاوره/, 'neighborhood'], [/تيمز/, 'teams_status'], [/موهبه|مواهب/, 'talents'], [/جزء|اجزاء/, 'quran_parts'],
    [/مستوي.*قران/, 'quran_level'], [/اختبار.*مستوي/, 'test_level'], [/مدرسه/, 'prev_school'], [/^(ال)?ملاحظات$/, 'notes'],
  ];
  Object.keys(LABEL).forEach(function (k) { EXACT[words(LABEL[k])] = k; });
  function header(cell) {
    var t = words(clean(cell)); if (!t || t.length > 90) return null;
    if (EXACT[t]) return EXACT[t];
    var r = RULES.filter(function (x) { return x[0].test(t); })[0]; return r ? r[1] : null;
  }
  // صف العناوين: { keys: مفتاح كل عمود أو null, clash: عنوانان للحقل نفسه }، أو null إن لم يكن صف عناوين
  function headerRow(cells) {
    if (cells.some(function (c) { return /^\d{9}$/.test(clean(c)); })) return null;
    var keys = cells.map(function () { return null; }), at = {}, clash = '';
    [true, false].forEach(function (exact) {   // العنوان المطابق لاسم الحقل يسبق غيره أينما كان
      cells.forEach(function (c, i) {
        var k = !!EXACT[words(clean(c))] === exact && header(c); if (!k) return;
        if (!(k in at)) { keys[i] = k; at[k] = { i: i, exact: exact }; }
        else if (MAIN.indexOf(k) > -1 && at[k].exact === exact && !clash) clash = 'عمودان في الكشف لهما المعنى نفسه: «' + clean(cells[at[k].i]) + '» و«' + clean(c) + '». احذف أحدهما، أو سمِّ المطلوب «' + LABEL[k] + '».';
      });
    });
    return Object.keys(at).length >= 2 && ('name' in at || 'national_id' in at) ? { keys: keys, clash: clash } : null;
  }
  // كشف بلا عناوين: نوع كل عمود من محتواه. نوعان متشابهان = لا نخمّن
  var KINDS = [
    ['national_id', function (t) { return /^\d{9}$/.test(t); }], ['phone', function (t) { return !!phone(t); }], ['birth_date', function (t, c) { return !!date(c, '1990-01-01', OLD); }],
    ['gender', function (t) { return !!gender(t); }], ['section', function (t) { return /[\u0621-\u064Aa-z]/i.test(t) && !!grade(t, []); }], ['name', function (t) { return /^[\u0621-\u064A\s]+$/.test(t) && t.split(' ').length >= 3; }],
  ];
  function guessColumns(rows) {
    var width = rows.reduce(function (a, r) { return Math.max(a, r.cells.length); }, 0), keys = [];
    for (var c = 0; c < width; c++) {
      var cells = rows.map(function (r) { return r.cells[c]; }).filter(function (x) { return clean(x) !== ''; });
      var serial = cells.length > 1 && Number(clean(cells[0])) < 1000 && cells.every(function (x, i) { return Number(clean(x)) === Number(clean(cells[0])) + i; });
      var kind = cells.length && !serial && KINDS.filter(function (k) { return cells.filter(function (x) { return k[1](clean(x), x); }).length >= cells.length * 0.7; })[0];
      if (kind && keys.indexOf(kind[0]) > -1) return { error: 'في الكشف أكثر من عمود من نوع «' + LABEL[kind[0]] + '» بلا صف عناوين. أضف صفًا أولًا فيه عناوين الأعمدة.' };
      keys.push(kind ? kind[0] : serial || !cells.length ? '' : null);
    }
    return { keys: keys };
  }

  function hasId(r) { return r.cells.some(function (c) { return /^\d{9}$/.test(clean(c)); }); }
  // rows: [{ row: رقم الصف في الملف, cells: [قيم] }]
  function parse(rows) {
    var out = { records: [], unknown: [], error: '' }, head = -1, keys = null, h = null;
    rows = rows.filter(function (r) { return r.cells.some(function (c) { return clean(c) !== ''; }); });
    if (!rows.length) { out.error = 'لا توجد بيانات في الملف'; return out; }
    for (var i = 0; i < rows.length && i < 60 && !h; i++) { h = headerRow(rows[i].cells); if (h) { keys = h.keys; head = i; } }
    function fail(t) { out.error = t; return out; }
    if (h && h.clash) return fail(h.clash);
    if (h && rows.slice(0, head).some(hasId)) return fail('في الكشف طلاب فوق صف العناوين (الصف ' + rows[head].row + '). انقل صف العناوين إلى أعلى الكشف.');
    if (!keys) { var g = guessColumns(rows); if (g.error) return fail(g.error); keys = g.keys; }
    ['national_id', 'name'].forEach(function (k) { if (keys.indexOf(k) < 0) out.error = 'لم يُعرف عمود «' + (k === 'name' ? 'اسم الطالب' : 'رقم الهوية') + '» في الكشف. تأكد من وجوده، وأضف صفًا أولًا فيه عناوين الأعمدة.'; });
    if (out.error) return out;
    var body = rows.slice(head + 1), width = body.reduce(function (a, r) { return Math.max(a, r.cells.length); }, keys.length);
    for (var c = 0; c < width; c++) {
      var title = head > -1 ? clean(rows[head].cells[c]) : '';
      if (!keys[c] && keys[c] !== '' && !/^(#|م|الرقم|مسلسل|ت)$/.test(title) && body.some(function (r) { return clean(r.cells[c]) !== ''; })) out.unknown.push(title || 'العمود ' + (c + 1) + ' (بلا عنوان)');
    }
    var other = null;   // صف عناوين مكرر في كل صفحة يُتخطى. أما ترتيب أعمدة مختلف فجدول آخر
    body = body.filter(function (r) { var x = head > -1 && headerRow(r.cells); if (x && String(x.keys.filter(Boolean)) !== String(keys.filter(Boolean))) other = other || r.row; return !x; });
    if (other) return fail('في الورقة أكثر من جدول بأعمدة مختلفة (الصف ' + other + '). ضع كل جدول في ملف مستقل.');
    out.records = body.map(function (r) {
      var rec = { row: r.row, name: '', national_id: '', grade: '', values: {}, warnings: [] };
      keys.forEach(function (k, c) {
        if (!k) return;
        var t = clean(r.cells[c]);
        if (k === 'name') rec.name = none(t) ? '' : t.replace(/\.+$/, '');
        else if (k === 'national_id') rec.national_id = none(t) ? '' : t.replace(/[\s\-]/g, '');
        else if (k === 'section') rec.grade = none(t) ? '' : t;
        else { var v = value(k, r.cells[c]); if ('v' in v) rec.values[k] = v.v; else if (v.bad) rec.warnings.push(LABEL[k] + ' غير مفهوم ولن يُحفظ: ' + v.bad); }
      });
      return rec;
    }).filter(function (r) { return r.name || r.national_id; });
    if (!out.records.length) out.error = 'لا توجد بيانات في الملف';
    return out;
  }
  // wb: ملف ExcelJS. تُقرأ أول ورقة فيها طلاب، وتُذكر الأوراق الأخرى التي فيها طلاب ولم تُقرأ
  function read(wb) {
    var pick = null, first = null, others = [];
    wb.eachSheet(function (ws) {
      if (ws.state && ws.state !== 'visible') return;
      var rows = [];
      ws.eachRow(function (r, i) { var cells = []; for (var c = 1; c <= r.cellCount; c++) { var x = r.getCell(c); cells.push(x.isMerged && x.master !== x ? null : x.value); } rows.push({ row: i, cells: cells }); });
      if (pick) { if (rows.some(hasId)) others.push(ws.name); return; }
      var p = parse(rows); p.sheet = ws.name;
      if (!p.error || rows.some(hasId)) pick = p; else if (rows.length && !first) first = p;
    });
    var out = pick || first || { records: [], unknown: [], error: 'لا توجد بيانات في الملف' };
    out.others = others; return out;
  }

  // ---------- الصف والشعبة ----------
  var ORD = { 'اول': 1, 'اولي': 1, 'ثاني': 2, 'ثالث': 3, 'رابع': 4, 'خامس': 5, 'سادس': 6, 'سابع': 7, 'ثامن': 8, 'تاسع': 9, 'عاشر': 10, 'توجيهي': 12 };
  // { level, track, gender, id } أو null إن لم يُفهم. «ثانوي» و«إعدادي» وحدهما يختلف معناهما بين مصر وفلسطين فلا نخمّن
  function grade(text, sections) {
    var full = words(clean(text)), sec = sections.filter(function (s) { return words(s.name) === full; })[0];
    if (!full) return null;
    if (sec) return { id: sec.id, level: sec.level, track: sec.track || '', gender: sec.gender === 'مختلط' ? '' : sec.gender };
    var g = { level: null, track: '', gender: '' }, levels = [], kg = false, bad = false;
    full = full.replace(/(^| )(ال)?(حادي|احدي|احد) عشر/, '$1 11 ').replace(/(^| )(ال)?(ثاني|اثني|اثنا) عشر/, '$1 12 ');
    full.split(' ').filter(Boolean).forEach(function (w) {
      w = w.length > 3 ? w.replace(/^ال/, '') : w;
      if (/^(صف|شعبه|مرحله|مستوي|اساسي|ابتدائي)$/.test(w)) return;
      if (/^(ذكور|ذكر|بنين|اولاد)$/.test(w)) g.gender = 'ذكر';
      else if (/^(اناث|انثي|بنات)$/.test(w)) g.gender = 'أنثى';
      else if (/^(علمي|ادبي)$/.test(w)) g.track = w === 'علمي' ? 'علمي' : 'أدبي';
      else if (/^(kg[12]?|روضه|تمهيدي|بستان)$/.test(w)) kg = true;
      else if (/^[1-9]\d?$/.test(w)) levels.push(Number(w));   // 0 يعني «لا شيء» في كشوف المركز
      else if (ORD[w] || ORD[w.replace(/ه$/, '')]) levels.push(ORD[w] || ORD[w.replace(/ه$/, '')]);
      else bad = true;
    });
    if (kg) levels = [0];
    if (bad || !levels.length || levels.some(function (x) { return x !== levels[0] || x > 12; })) return null;
    g.level = levels[0]; return g;
  }
  function sexOf(sec) { return sec && sec.gender !== 'مختلط' ? sec.gender : ''; }
  function suits(sec, sex) { return sec.gender === 'مختلط' || sec.gender === sex; }
  // الشعبة الوحيدة الممكنة من نص الصف والجنس، وإلا id = ''
  function section(text, sex, sections) {
    var g = grade(text, sections); if (!g) return { id: '', gender: '' };
    var s = sex || g.gender, list = sections.filter(function (x) { return g.id ? x.id === g.id : x.level === g.level; });
    if ((g.gender && s !== g.gender) || (!g.track && list.some(function (x) { return x.track; }))) list = [];
    list = list.filter(function (x) { return (!g.track || x.track === g.track) && suits(x, s); });
    return { id: list.length === 1 ? list[0].id : '', gender: g.gender };
  }

  // ---------- المقارنة بطلاب الموقع ----------
  function lev(a, b) {
    var p = [], i, j, q; for (j = 0; j <= b.length; j++) p[j] = j;
    for (i = 1; i <= a.length; i++) { q = [i]; for (j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1] ? 1 : 0)); p = q; }
    return p[b.length];
  }
  function firstName(n) { return parts(n)[0]; }
  // أسماء a كلها في b بترتيبها: «أحمد علي حسن» من «أحمد علي سعيد حسن»
  function within(a, b) { var i = 0; b.forEach(function (w) { if (w === a[i]) i++; }); return a[0] === b[0] && i === a.length; }
  // الأول نفسه ومعه اسمان مشتركان، أو فرق حرفين. الإخوة يختلفون في الأول فقط، فلا يُقبل فيه أي فرق
  function sameperson(a, b) {
    var x = parts(a), y = parts(b); if (key(a) === key(b)) return true;
    return x[0] === y[0] && (x.slice(1).filter(function (w) { return !/^(ابو|ابن|بن|ام)$/.test(w) && y.indexOf(w, 1) > 0; }).length >= 2 || lev(key(a), key(b)) <= 2);
  }
  function show(k, v) { return v == null || v === '' ? '—' : BY[k] && BY[k].type === 'date' ? F.fmtDate(v) : String(v); }

  // site: { students, details: {معرّف: ملف}, sections }. choices: { رقم الصف: { include, gender, sectionId } } اختيارات المستخدم في المعاينة
  // kind: new جديد | update تحديث | same بلا تغيير | fix ينقصه اختيار | stop يحتاج مراجعة. لا يُحفظ إلا المشمول من new و update
  function plan(records, site, choices) {
    var byId = {}, byName = {}, sexes = {}, secs = {}, firsts = {};   // firsts: الطلاب حسب الاسم الأول
    function nid(s) { return (site.details[s.id] || {}).national_id || ''; }
    function add(map, k, v) { if (!Object.prototype.hasOwnProperty.call(map, k)) map[k] = []; map[k].push(v); }
    function get(map, k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : []; }
    site.sections.forEach(function (s) { secs[s.id] = s; });
    site.students.forEach(function (s) {
      var k = key(s.name), first = firstName(s.name);
      if (nid(s)) add(byId, nid(s), s);
      add(firsts, first, { s: s, key: k, parts: parts(s.name) });
      add(byName, k, s);
      if (s.gender && get(sexes, first).indexOf(s.gender) < 0) add(sexes, first, s.gender);
    });

    var rows = records.map(function (r) {
      var c = choices[r.row] || {}, p = { row: r.row, name: r.name, national_id: r.national_id, reasons: [], notes: r.warnings.slice(), student: null, rec: r, key: key(r.name), byId: false, include: c.include !== false };
      if (!r.name) p.reasons.push('الاسم ناقص');
      if (!r.national_id) p.reasons.push('رقم الهوية ناقص');
      else if (!/^\d{9}$/.test(r.national_id)) p.reasons.push('رقم الهوية ليس 9 أرقام: ' + r.national_id);
      if (p.reasons.length) return p;
      var ids = get(byId, r.national_id), same = get(byName, p.key);
      if (ids.length > 1) p.reasons.push('رقم الهوية مسجّل في الموقع لأكثر من طالب: ' + ids.map(function (s) { return '«' + s.name + '»'; }).join('، '));
      else if (ids.length) { if (sameperson(ids[0].name, r.name)) {
          p.student = ids[0]; p.byId = true;
          var mine = parts(r.name), theirs = parts(ids[0].name);
          p.shorter = p.key !== key(ids[0].name) && within(mine, theirs);
          if (p.shorter) p.notes.push('الاسم في الكشف أقصر، فبقي الاسم المسجّل «' + ids[0].name + '»');
          else if (p.key !== key(ids[0].name) && !within(theirs, mine)) { p.include = c.include === true; p.notes.push('الاسم مختلف عن المسجّل. تأكد أنه الطالب نفسه ثم ضع العلامة.'); }
        } else p.reasons.push('رقم الهوية مسجّل في الموقع للطالب «' + ids[0].name + '»'); }
      else if (same.length > 1) p.reasons.push('الاسم مسجّل في الموقع لأكثر من طالب');
      else if (same.length) { if (nid(same[0])) p.reasons.push('الاسم مسجّل في الموقع برقم هوية آخر: ' + nid(same[0])); else p.student = same[0]; }
      else {
        var own = parts(r.name), near = get(firsts, firstName(r.name)).filter(function (o) { return lev(o.key, p.key) <= (nid(o.s) ? 2 : 3) || within(own, o.parts) || within(o.parts, own); })[0];
        if (near) { p.include = c.include === true; p.notes.push('في الموقع اسم قريب ' + (nid(near.s) ? 'برقم هوية ' + nid(near.s) : 'بلا رقم هوية') + ': «' + near.s.name + '». إن كان هو نفسه فصحّح الاسم أو الرقم في الكشف أو الموقع ثم أعد الاختيار، وإن كان طالبًا آخر فضع العلامة لإضافته.'); }
      }
      return p;
    });
    // التكرار داخل الكشف: مع صف آخر مشمول فقط، فاستبعاد أحدهما يحل الأمر
    rows.forEach(function (p) {
      rows.forEach(function (q) {
        if (p === q || !q.include || p.reasons.length > 3) return;
        if (p.national_id && p.national_id === q.national_id) p.reasons.push('رقم الهوية مكرر في الكشف مع الصف ' + q.row);
        else if (p.name && !p.byId && !q.byId && p.key === q.key) p.reasons.push('الاسم مكرر في الكشف مع الصف ' + q.row);
      });
    });

    return rows.map(function (p) {
      var r = p.rec, c = choices[r.row] || {}, s = p.student, cur = s && secs[s.sectionId], g = grade(r.grade, site.sections), guess = get(sexes, firstName(r.name));
      var out = { row: p.row, name: p.name, national_id: p.national_id, include: p.include, student: s, reasons: p.reasons, notes: p.notes, changes: [], guessed: false, send: null };
      var sure = c.gender || r.values.gender || (s && s.gender) || (g && g.gender) || sexOf(secs[c.sectionId]) || sexOf(cur) || '';
      out.gender = sure || (guess.length === 1 ? guess[0] : ''); out.guessed = !sure && !!out.gender;
      out.sectionId = c.sectionId || (s && s.sectionId) || '';
      if (!c.sectionId && r.grade && !(cur && g && g.level === cur.level && (!g.track || g.track === cur.track) && (!g.gender || suits(cur, g.gender)) && suits(cur, out.gender))) {
        var found = section(r.grade, out.gender, site.sections).id;
        if (found) out.sectionId = found; else if (s && s.sectionId) out.notes.push('لم تُحدَّد شعبة من «' + r.grade + '»، فبقيت شعبته الحالية');
      }
      if (p.reasons.length) { out.kind = 'stop'; return out; }

      var sec = secs[out.sectionId], fix = [];
      var from = r.grade ? ' (الصف في الكشف: ' + r.grade + ')' : '';
      var bySex = !s && !out.gender && !sec && ['ذكر', 'أنثى'].every(function (x) { return section(r.grade, x, site.sections).id; });
      if (!s && !out.gender) fix.push(bySex ? 'اختر الجنس لتُحدَّد الشعبة' + from : 'اختر الجنس');
      if (!sec && (!s || r.grade) && !bySex) fix.push('اختر الشعبة' + from);
      if (sec && out.gender && !suits(sec, out.gender) && (!s || out.gender !== s.gender || out.sectionId !== s.sectionId)) fix.push('الشعبة «' + sec.name + '» لا تناسب الجنس');
      if (s && s.status !== 'نشط') out.notes.push(s.status === 'مبدئي' ? 'مبدئي: تُحدَّث بياناته ويبقى مبدئيًا حتى تحوّله إلى نشط' : s.status + ': تُحدَّث بياناته ويبقى ' + s.status + 'ًا');

      var send = { id: s ? s.id : null, national_id: r.national_id, name: s ? s.name : r.name, student: {}, details: {}, was: {} }, x = s ? site.details[s.id] || {} : {};
      if (!s) {
        send.student = { name: r.name, gender: out.gender, phone: r.values.phone || '', section_id: out.sectionId };
        FIELDS.forEach(function (f) { if (f.k in r.values) send.details[f.k] = r.values[f.k]; });
        var todo = r.warnings.concat(r.values.guardian_name && r.values.guardian_relation ? [] : ['أُضيف من كشف Excel: أكمل بيانات ولي الأمر']).concat(r.values.review_notes || []);
        if (todo.length) send.details.review_notes = todo.join('؛ ');
      } else {
        var put = function (part, k, label, now, old, a, b) { send[part][k] = now; send.was[k] = old; out.changes.push({ label: label, from: a, to: b }); };
        send.was = { name: s.name, gender: s.gender, section_id: s.sectionId || null, national_id: x.national_id || '' };   // تُرسل دائمًا: تغيّر أي منها بعد المعاينة يلغي الحفظ
        if (key(r.name) !== key(s.name) && !p.shorter) put('student', 'name', LABEL.name, r.name, s.name, s.name, r.name);
        if (r.national_id !== (x.national_id || '')) put('details', 'national_id', LABEL.national_id, r.national_id, x.national_id || '', show('', x.national_id), r.national_id);
        if (out.gender && out.gender !== s.gender) put('student', 'gender', LABEL.gender, out.gender, s.gender, show('', s.gender), out.gender);
        if (r.values.phone && r.values.phone !== s.phone) put('student', 'phone', LABEL.phone, r.values.phone, s.phone, show('', s.phone), r.values.phone);
        if (out.sectionId && out.sectionId !== s.sectionId) put('student', 'section_id', LABEL.section, out.sectionId, s.sectionId || null, cur ? cur.name : '—', sec ? sec.name : '—');
        FIELDS.forEach(function (f) {
          if (!(f.k in r.values)) return;
          var now = r.values[f.k], blank = f.type === 'date' || f.type === 'number' ? null : '', old = x[f.k] == null ? blank : x[f.k];
          if (f.type === 'number' && now === 0 && Number(old) > 0) { out.notes.push(f.label + ' في الكشف 0، فبقيت القيمة المسجّلة ' + old); return; }
          if (f.type === 'number' ? old !== null && Number(old) === now : f.type === 'date' ? old === now : words(clean(old)) === words(now)) return;   // فرق الهمزات والنقاط ليس تغييرًا
          put('details', f.k, f.label, now, old, show(f.k, old), show(f.k, now));
        });
      }
      if (fix.length) { out.reasons = fix; out.kind = 'fix'; return out; }
      out.kind = !s ? 'new' : out.changes.length ? 'update' : 'same';
      if (out.kind !== 'same') out.send = send;
      return out;
    });
  }
  function payload(rows) { return rows.filter(function (p) { return p.include && p.send; }).map(function (p) { return p.send; }); }

  F.IMP = { read: read, parse: parse, section: section, plan: plan, payload: payload, keys: function (list) { return list.map(header); } };
})();
