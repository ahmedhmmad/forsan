// رسائل واتساب لأولياء الأمور والعاملين (F.MSG): نافذة الإرسال التي تفتحها كل تبويبات شاشة «الطلاب»، وتبويب «الرسائل» (إرسال، أرشيف، قوالب).
// الإرسال عبر الدالة send-whatsapp. إن لم تُضبط بعد: زر «فتح في واتساب» لكل ولي أمر، والضغط الأخير على الإرسال بيد المستخدم.
(function () {
  var F = FG, esc = F.esc, U = F.AFF, M = F.MSG = {}, sb = function () { return F.S.sb; };
  // [العنوان، اللون]
  var ST = { queued: ['في الانتظار', 'amber'], sending: ['تُرسَل', 'amber'], sent: ['أُرسلت', ''], delivered: ['وصلت', 'green'], read: ['قُرئت', 'green'], failed: ['فشلت', 'red'], cancelled: ['أُلغيت', 'red'],
    rejected: ['رقم غير صالح', 'red'], nophone: ['بلا رقم', 'red'], opened: ['فُتحت في واتساب', 'gray'] };
  var WAIT = ['queued', 'sending', 'sent'], BAD = ['failed', 'cancelled', 'rejected', 'nophone'] /* لم تصل: كما في دالة الإرسال */, MAX = 3500;
  var COMMON = ['الاسم', 'الاسم_الأول', 'الشعبة', 'التاريخ', 'المركز'];   // يملؤها الإرسال لكل ولي أمر
  var EXTRA = { repeat: ['العدد', 'من', 'إلى'], leave: ['من', 'إلى'], suspension: ['من', 'إلى', 'السبب'], permit: ['النوع', 'اليوم', 'الوقت', 'السبب'], discipline: ['النوع', 'اليوم', 'المخالفة', 'الإجراء'] };
  M.status = function (s) { return (ST[s] || [s])[0]; };
  M.tag = function (s) { return '<span class="tag ' + (ST[s] || ['', ''])[1] + '">' + esc(M.status(s)) + '</span>'; };
  M.when = function (iso) { return new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ''); };

  // ---------- الخدمة ----------
  function call(action, body) {
    return sb().functions.invoke('send-whatsapp', { body: Object.assign({ action: action, role: F.S.role }, body) }).then(function (r) {
      if (!r.error) return r.data;
      var c = r.error.context;
      if (c && typeof c.json === 'function') return c.json().catch(function () { return null; }).then(function (d) { return Object.assign({ queued: 0 }, d, { error: (d && d.error) || (c.status === 404 ? 'دالة الإرسال send-whatsapp لم تُنشر بعد' : 'تعذّر الإرسال (الرمز ' + c.status + ')') }); });
      return { queued: 0, error: 'تعذّر الوصول إلى دالة الإرسال send-whatsapp: تأكد من نشرها ومن الاتصال بالإنترنت' };
    });
  }
  var ok = null;   // null قبل السؤال، ثم { ready, why }
  function service() {
    if (ok && ok.ready) return Promise.resolve(ok);
    return call('status', {}).then(function (d) { ok = { ready: !!d.ready, why: d.error || 'لم يُضبط مفتاح خدمة SendWhats بعد' }; return ok; });
  }
  function templates() { return U.all(function () { return sb().from('wa_templates').select('*').order('sort').order('key'); }); }
  // من أُبلغ عنه غائبًا في هذا اليوم: { معرّف الطالب: حالة الرسالة }
  M.told = function (day) {
    return U.all(function () { return sb().from('wa_messages').select('student_ids,status').in('batch_id', ['fg-absence-' + day, 'open-absence-' + day]).order('id'); }).then(function (rows) {
      var out = {}; rows.forEach(function (m) { if (BAD.indexOf(m.status) < 0) m.student_ids.forEach(function (id) { if (!out[id] || out[id] === 'opened') out[id] = m.status; }); }); return out;
    });
  };
  // آخر يوم أُبلغ فيه ولي الأمر بتكرار الغياب: { معرّف الطالب: اليوم }
  M.lastRepeat = function () {
    return U.all(function () { return sb().from('wa_messages').select('student_ids,status,created_at').eq('kind', 'repeat').gte('created_at', U.yearStart()).order('created_at').order('id'); }).then(function (rows) {
      var out = {}; rows.forEach(function (m) { if (BAD.indexOf(m.status) < 0) m.student_ids.forEach(function (id) { out[id] = U.dayOf(m.created_at); }); }); return out;
    });
  };

  // ---------- النص والمستلمون (كما تفعل الدالة) ----------
  // {الاسم الأول} بمسافة مثل {الاسم_الأول}
  function key(v) { return v.trim().replace(/\s+/g, '_'); }
  function fill(text, vars) { return text.replace(/\{([^{}]+)\}/g, function (all, k) { k = key(k); return k in vars ? String(vars[k]) : all; }); }
  // بيانات السجل في النص. القيمة الفارغة تُحذف جملتها («، والسبب: {السبب}») بدل أن تبقى ناقصة
  function record(text, vars) {
    Object.keys(vars || {}).forEach(function (k) { if (!String(vars[k] || '').trim()) text = text.replace(new RegExp('(،\\s*|\\n)?[^،.\\n:]*:\\s*\\{' + k + '\\}\\.?', 'g'), ''); });
    return fill(text, vars || {});
  }
  function unknown(text, known) { return (text.match(/\{[^{}]*\}/g) || []).filter(function (v, i, a) { return (known || COMMON).indexOf(key(v.slice(1, -1))) < 0 && a.indexOf(v) === i; }); }
  function intl(p) {
    var t = String(p || '').replace(/[٠-٩]/g, function (d) { return d.charCodeAt(0) - 0x660; }).replace(/\D/g, ''), d = /^01\d{9}$/.test(t) ? '2' + t : t.replace(/^00/, '');
    return /^[1-9]\d{9,14}$/.test(d) ? d : '';
  }
  function uniq(a) { return a.filter(function (x, i) { return x && a.indexOf(x) === i; }).join(' و'); }
  function recipients(ids, per) {
    var map = {}, list = [], none = [];
    ids.map(U.student).filter(function (s) { return s.status === 'نشط'; }).sort(   // الموقوف لا يُراسَل ولي أمره من هنا
      function (a, b) { return a.name.localeCompare(b.name, 'ar'); }).forEach(function (s) {
      var ph = intl(s.phone), k = per === 'student' ? 's' + s.id : 'p' + ph; if (!ph) { none.push(s); return; }
      if (!map[k]) list.push(map[k] = { phone: ph, kids: [] }); map[k].kids.push(s);
    });
    return { list: list, none: none };
  }
  // العاملون: رسالة لكل عامل ولو تشارك اثنان رقمًا. رقم الواتساب أولًا ثم جوال الاتصال. والحساب نفسه في دالة الإرسال
  var STAFF_VARS = ['الاسم', 'الاسم_الأول', 'التاريخ', 'المركز'];
  // بعض العاملين كتب رقمه المصري 0010… (بلا 20)، فيُقرأ رقمًا أجنبيًا إن تُرك
  function staffPhone(v) { var d = intl(v); return /^1[0125]\d{8}$/.test(d) ? '20' + d : d; }
  // عدد الرسائل على زر الإرسال. blind: لا يقرأ أرقام الواتساب، فلا يحكم بمن لا رقم له، والدالة تقرر
  M.staffCount = function (r, ids, blind) { return blind ? ids.length : r.list.length; };
  M.staffRecipients = function (staff, ids, whatsapp) {
    var list = [], none = [];
    staff.filter(function (p) { return p.status === 'نشط' && ids.indexOf(p.id) > -1; }).sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); }).forEach(function (p) {
      var ph = staffPhone(whatsapp[p.id]) || staffPhone(p.phone);
      if (ph) list.push({ phone: ph, kids: [p] }); else none.push(p);
    });
    return { list: list, none: none };
  };
  M.staffUnknown = function (text) { return unknown(text, STAFF_VARS); };
  M.staffIds = function (staff, category, off) {
    return staff.filter(function (p) { return p.status === 'نشط' && (!category || p.category === category) && !off[p.id]; }).map(function (p) { return p.id; });
  };
  function textFor(text, kids) {
    return fill(text, { 'الاسم': uniq(kids.map(function (s) { return s.name; })), 'الاسم_الأول': uniq(kids.map(function (s) { return s.name.split(/\s+/)[0]; })), 'الشعبة': uniq(kids.map(function (s) { return s.section; })), 'التاريخ': F.fmtDate(U.today()), 'المركز': F.CFG.CENTER.name });
  }
  function count(k) { return F.plural(k, 'رسالة واحدة', 'رسالتين', 'رسائل', 'رسالة'); }
  function check(text, staff) {
    var u = staff ? M.staffUnknown(text) : unknown(text);
    return !text.trim() ? 'اكتب نص الرسالة' : text.length > MAX ? 'النص أطول من ' + MAX + ' حرف' : u.length ? 'في النص خانات لم تُملأ: ' + u.join('، ') : /\(اكتب التنويه هنا\)/.test(text) ? 'اكتب نص التنويه مكان «(اكتب التنويه هنا)»' : '';
  }
  function result(d) {
    var none = (d.noPhone || []);
    return [d.queued ? 'أُضيفت ' + count(d.queued).replace('رسالتين', 'رسالتان') + ' إلى قائمة الإرسال' : 'لم تُضف رسائل جديدة', d.alreadySent ? 'سبق الإرسال إلى ' + d.alreadySent : '', d.rejected ? 'أرقام مرفوضة: ' + d.rejected : '', none.length ? 'بلا رقم صالح: ' + none.join('، ') : ''].filter(Boolean).join('. ') + '.';
  }

  // القوالب التي تصلح لرسالة حرة. غياب اليوم يُرسل من زر الإبلاغ وحده، كي لا يُبلَّغ ولي الأمر مرتين
  function free(t) { return !unknown(t.body).length && t.key !== 'absence'; }
  function freeStaff(t) { return !M.staffUnknown(t.body).length && t.key !== 'absence'; }

  // ---------- نافذة الإرسال ----------
  // o.to = 'staff': المعرّفات لعاملين، وwa أرقام واتسابهم لمن يحق له قراءتها
  // o: { ids, kind, title, text, vars, per, fixed: نص القالب لا يُعدَّل، each(id): متغيرات كل طالب، batch: معرّف الفتح اليدوي، send(p): الإرسال، done }
  function dialog(o, list, svc, wa) {
    var staff = o.to === 'staff', blind = staff && !F.has('staff.private');
    var tpl = list.find(function (t) { return t.key === o.kind; }), batch = (o.kind || 'custom') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    var text = o.text != null ? o.text : tpl ? record(o.prep ? o.prep(tpl.body) : tpl.body, o.vars) : '', title = o.title || (tpl ? tpl.title : 'رسالة'), per = o.per || 'family', dlg = document.createElement('dialog'), opened = {}, sent = false, touched = false;
    var general = list.filter(staff ? freeStaff : free);
    function who(ids) { return staff ? M.staffRecipients(F.S.data.staff, ids, wa) : recipients(ids, per); }
    dlg.className = 'ed-dlg af-msg';
    dlg.innerHTML = '<div class="ed-form"><div class="dlg-head"><div><h3>' + (staff ? 'رسالة للعاملين' : 'رسالة لأولياء الأمور') + '</h3><small>' + esc(title) + '</small></div><button type="button" class="dlg-x" aria-label="إغلاق">×</button></div><div class="ed-body"><div class="full" data-top></div>' +
      (o.fixed || o.kind ? '' : '<label class="ed-f full"><span>القالب</span><select data-tpl>' + U.opt('', 'بلا قالب') + general.map(function (t) { return U.opt(t.key, t.title); }).join('') + '</select></label>') +
      '<label class="ed-f full"><span>نص الرسالة' + (o.fixed ? ' (يُعدَّل من الرسائل ← القوالب)' : '') + '</span><textarea rows="7" data-text' + (o.fixed ? ' disabled' : '') + '></textarea></label><div class="full" data-view></div></div>' +
      '<div class="alert" data-err hidden style="margin:0 22px"></div><div class="ed-foot"><button type="button" class="btn primary" data-send></button><button type="button" class="btn" data-close>إغلاق</button></div></div>';
    document.body.appendChild(dlg);
    var ta = dlg.querySelector('[data-text]'), btn = dlg.querySelector('[data-send]'), err = dlg.querySelector('[data-err]'), view = dlg.querySelector('[data-view]');
    ta.value = text;
    function say(t, good) { err.textContent = t; err.hidden = !t; err.className = 'alert' + (good ? ' ok' : ''); }
    function body(r) { return textFor(o.each ? record(ta.value, o.each(r.kids[0].id)) : ta.value, r.kids); }
    function bad() { return check(o.each ? fill(ta.value, o.each(o.ids[0])) : ta.value, staff); }
    function draw() {
      var r = who(o.ids), more = o.ids.length > 1, wrong = bad();
      dlg.querySelector('[data-top]').innerHTML = svc.ready ? '' : '<div class="alert"><span>' + esc(svc.why) + '. افتح الرسالة في واتساب واضغط إرسال هناك' + (more ? (staff ? '، لكل عامل على حدة' : '، لكل ولي أمر على حدة') : '') + '.</span></div>';
      view.innerHTML = (r.list.length ? '<h4 class="ed-group">كما تصل إلى ' + (staff ? '' : 'ولي أمر ') + esc(uniq(r.list[0].kids.map(function (s) { return s.name; }))) + '</h4><div class="af-wa">' + esc(body(r.list[0])) + '</div>' : '') +
        (r.none.length ? '<div class="alert"><span>' + (blind ? 'بلا جوال مسجَّل، وسيُستعمل رقم الواتساب إن وُجد' : 'بلا رقم صالح' + (staff ? '' : ' لولي الأمر')) + ' (' + r.none.length + '): ' + r.none.map(function (s) { return esc(s.name); }).join('، ') + '</span></div>' : '') +
        (r.list.length ? '<details' + (svc.ready ? '' : ' open') + '><summary>' + (svc.ready ? 'المستلمون (' + r.list.length + ')، أو فتح رسالة في واتساب' : 'المستلمون (' + r.list.length + ')') + '</summary><div class="af-to">' + r.list.map(function (x, i) {
          var id = x.kids.map(function (s) { return s.id; }).join('|');
          return '<div><span>' + x.kids.map(function (s) { return esc(s.name); }).join('، ') + ' <small class="num">' + esc(staff ? '+' + x.phone : x.kids[0].phone) + '</small></span>' + (opened[id] ? '<span class="tag green">فُتحت</span>' : '') +
            (wrong ? '' : '<a class="btn sm" target="_blank" rel="noopener" data-i="' + i + '" href="https://wa.me/' + x.phone + '?text=' + encodeURIComponent(body(x)) + '">فتح في واتساب</a>') + '</div>';
        }).join('') + '</div></details>' : '');
      var n = staff ? M.staffCount(r, o.ids, blind) : r.list.length;
      btn.hidden = !svc.ready || !n || sent; btn.textContent = 'إرسال ' + count(n);
      view.onclick = function (e) {
        var a = e.target.closest('a[data-i]'); if (!a) return;
        var x = r.list[+a.dataset.i], ids = x.kids.map(function (s) { return s.id; }), id = ids.join('|'); touched = true;
        // تُسجَّل «فُتحت» لا «أُرسلت»: الموقع لا يعلم هل ضغط المستخدم إرسال. إعادة الفتح لا تكرر السجل
        sb().from('wa_messages').insert({ batch_id: o.batch || 'open-' + batch, external_id: id, kind: o.kind || 'custom', title: title, student_ids: staff ? [] : ids, names: x.kids.map(function (s) { return s.name; }).join('، '), phone: '+' + x.phone, body: body(x), status: 'opened' })
          .then(function (z) { if (z.error && z.error.code !== '23505') say('فُتحت الرسالة لكنها لم تُحفظ في الأرشيف: ' + U.message(z.error)); });
        opened[id] = 1; setTimeout(function () { var openList = view.querySelector('details'); draw(); if (openList && openList.open) view.querySelector('details').open = true; }, 0);
      };
    }
    ta.oninput = draw;
    var ts = dlg.querySelector('[data-tpl]'); if (ts) ts.onchange = function () { var t = general.find(function (x) { return x.key === ts.value; }); if (t) { ta.value = t.body; title = t.title; draw(); } };
    btn.onclick = function () {
      var wrong = bad(); if (wrong) return say(wrong);
      say(''); btn.disabled = true; btn.textContent = 'جارٍ الإرسال…';
      (o.send ? o.send() : staff ? sendStaff({ batch_id: batch, kind: o.kind || 'custom', title: title, text: ta.value.trim(), staff_ids: o.ids }) : call('send', { batch_id: batch, kind: o.kind || 'custom', title: title, text: ta.value.trim(), student_ids: o.ids, per: per })).then(function (d) {
        touched = true; btn.disabled = false;
        if (d.error) { draw(); return say((d.queued ? result(d) + ' ثم توقف الإرسال: ' : 'لم يكتمل الإرسال: ') + d.error); }
        sent = true; ta.disabled = true; draw(); say(result(d) + ' تابعها في الرسائل ← الأرشيف.', true);
      }).catch(function (e) { btn.disabled = false; draw(); say('لم يكتمل الإرسال: ' + U.message(e)); });
    };
    dlg.querySelector('.dlg-x').onclick = dlg.querySelector('[data-close]').onclick = function () { dlg.close(); };
    dlg.addEventListener('close', function () { dlg.remove(); if (touched && o.done) o.done(); });
    draw(); dlg.showModal();
  }
  function sendStaff(body) {
    return call('send-staff', body).then(function (d) { return d.error === 'إجراء غير معروف' ? { queued: 0, error: 'أعد نشر الدالة send-whatsapp في Supabase بنسختها الجديدة، فالمنشورة لا ترسل للعاملين' } : d; });
  }
  // رقم الواتساب في staff_details، ولا يقرؤه إلا من له staff.private. غيره يرى جوال الاتصال، والدالة تختار الرقم بنفسها عند الإرسال
  function whatsapps() {
    if (!F.has('staff.private')) return Promise.resolve({});
    return U.all(function () { return sb().from('staff_details').select('staff_id,whatsapp').order('staff_id'); }).then(function (rows) {
      var out = {}; rows.forEach(function (x) { out[x.staff_id] = x.whatsapp; }); return out;
    });
  }
  function open(o) { return Promise.all([templates(), service(), o.to === 'staff' ? whatsapps() : U.fresh(o.ids)]).then(function (r) { dialog(o, r[0], r[1], r[2]); }).catch(U.fail); }
  M.call = call; M.service = service; M.result = result;   // لإرسال روابط الأسر (js/guardians.js)
  M.compose = open;   // { ids, kind, vars }: من سجل إجازة أو إذن أو مخالفة. بلا kind: رسالة حرة
  // نص غياب يوم سابق: «اليوم {التاريخ}» تصير «يوم الثلاثاء 22/12/2026». والتحويل نفسه في دالة الإرسال
  function pastText(text, day) { return fill(text.replace(/(^|[^\p{L}])اليوم(?=\s*\{\s*التاريخ\s*\})/gu, function (all, a) { return a + 'يوم ' + U.dayName(day); }), { 'التاريخ': F.fmtDate(day) }); }
  // غائبو اليوم أو يوم سابق: الدالة تعيد حساب القائمة من سجل الحضور، وتضم الإخوة الغائبين، ولا تكرر لمن أُبلغ عنه
  M.absence = function (day, ids, done) {
    var past = day !== U.today();
    return open({ ids: ids, kind: 'absence', fixed: true, title: 'غياب ' + F.fmtDate(day), batch: 'open-absence-' + day, prep: past ? function (t) { return pastText(t, day); } : null, done: done,
      // absence-day اسم مستقل: الدالة المنشورة قبله ترفضه بدل أن ترسل عن غياب اليوم الحالي
      send: function () {
        return (past ? call('absence-day', { day: day, student_ids: ids }) : call('absence', { student_ids: ids })).then(function (d) { return past && d.error === 'إجراء غير معروف' ? { queued: 0, error: 'أعد نشر الدالة send-whatsapp في Supabase بنسختها الجديدة، فالمنشورة ترسل غياب اليوم الحالي فقط' } : d; });
      } });
  };
  M.repeat = function (p, done) {
    var by = {}; p.rows.forEach(function (r) { by[r.id] = r.absent; });
    return open({ ids: Object.keys(by), kind: 'repeat', fixed: true, per: 'student', title: 'تكرار الغياب ' + F.fmtDate(p.from) + ' – ' + F.fmtDate(p.to), batch: 'open-repeat-' + p.from + '-' + p.to,
      vars: { 'من': F.fmtDate(p.from), 'إلى': F.fmtDate(p.to) }, each: function (id) { return { 'العدد': by[id] }; }, send: function () { return call('repeat', { from: p.from, to: p.to, min: p.min, student_ids: Object.keys(by) }); }, done: done });
  };

  // ---------- تبويب الرسائل ----------
  var VIEWS = [['send', 'رسالة جديدة'], ['archive', 'الأرشيف'], ['templates', 'القوالب']];
  M.tab = function (box, q) {
    var v = VIEWS.some(function (x) { return x[0] === q.view; }) ? q.view : 'send', inner = document.createElement('div');
    box.innerHTML = '<div class="chips">' + VIEWS.map(function (x) { return '<a class="chip" aria-pressed="' + (x[0] === v) + '" href="#/students?tab=messages&view=' + x[0] + '">' + x[1] + '</a>'; }).join('') + '</div>'; box.appendChild(inner);
    box.dirty = function () { return !!inner.dirty && inner.dirty(); };
    return { send: sendView, archive: archiveView, templates: templatesView }[v](inner);
  };

  var draft = { mode: 'sections', sections: {}, gender: '', staffCategory: '', staffOff: {}, ids: [], text: '', title: '', per: 'family' };   // تبقى أثناء التنقل بين التبويبات
  function sendView(box) {
    return templates().then(function (list) {
      var general, secs = U.sections(), pick, canStaff = F.has('staff.view');
      if (draft.mode === 'staff' && !canStaff) draft.mode = 'sections';
      function templateOpts() { general = list.filter(draft.mode === 'staff' ? freeStaff : free); return U.opt('', 'بلا قالب') + general.map(function (t) { return U.opt(t.key, t.title); }).join(''); }
      box.innerHTML = '<div class="card"><h3>المستلمون</h3><div class="chips"><button type="button" class="chip" data-mode="sections">حسب الشعب</button><button type="button" class="chip" data-mode="students">طلاب محددون</button>' + (canStaff ? '<button type="button" class="chip" data-mode="staff">العاملون</button>' : '') + '</div>' +
          '<div data-box="sections"><div class="af-tools"><div class="actions"><button type="button" class="btn sm" data-all="1">تحديد الكل</button><button type="button" class="btn sm" data-all="">إلغاء التحديد</button></div><label class="field"><span>الجنس</span><select data-gender>' + U.opt('', 'الكل', draft.gender) + U.opt('ذكر', 'ذكور', draft.gender) + U.opt('أنثى', 'إناث', draft.gender) + '</select></label></div>' +
          '<div class="af-checks">' + secs.map(function (s) { return '<label class="af-check"><input type="checkbox" data-sec="' + esc(s.id) + '"' + (draft.sections[s.id] ? ' checked' : '') + '> ' + esc(s.name) + '</label>'; }).join('') + '</div></div><div data-box="students"></div>' +
          '<div data-box="staff"><div class="af-tools"><div class="actions"><button type="button" class="btn sm" data-staff-all="1">تحديد الكل</button><button type="button" class="btn sm" data-staff-all="">إلغاء التحديد</button></div><label class="field"><span>الفئة</span><select data-category>' + U.opt('', 'الكل', draft.staffCategory) + U.opt('الإدارة', 'الإدارة', draft.staffCategory) + U.opt('معلمون', 'معلمون', draft.staffCategory) + '</select></label></div><div class="af-checks" data-people></div></div></div>' +
        '<div class="card"><h3>الرسالة</h3><div class="filters"><label class="field"><span>ابدأ من قالب</span><select data-tpl></select></label><label class="field grow"><span>عنوانها في الأرشيف</span><input data-title maxlength="120" value="' + esc(draft.title) + '" placeholder="مثل: موعد اجتماع أولياء الأمور"></label>' +
          '<label class="field" data-siblings><span>الإخوة على رقم واحد</span><select data-per>' + U.opt('family', 'رسالة واحدة باسمهم', draft.per) + U.opt('student', 'رسالة لكل طالب', draft.per) + '</select></label></div>' +
          '<textarea class="af-text" rows="8" data-text aria-label="نص الرسالة" placeholder="اكتب الرسالة"></textarea><div class="chips af-vars"><span class="save-state">أضف في النص:</span>' + COMMON.map(function (v) { return '<button type="button" class="chip" data-var="{' + v + '}">' + v.replace('_', ' ') + '</button>'; }).join('') + '</div></div>' +
        '<div class="af-bar"><button type="button" class="btn primary" data-go>مراجعة وإرسال</button><span class="save-state" data-n role="status"></span></div>';
      var $ = function (s) { return box.querySelector(s); }, ta = $('[data-text]'); ta.value = draft.text;
      pick = U.picker($('[data-box="students"]'), draft.ids, function (ids) { draft.ids = ids.slice(); tell(); });
      function shownStaff() { return M.staffIds(F.S.data.staff, draft.staffCategory, {}); }
      function people() {
        var shown = shownStaff();
        $('[data-people]').innerHTML = F.S.data.staff.filter(function (p) { return shown.indexOf(p.id) > -1; }).map(function (p) { return '<label class="af-check"><input type="checkbox" data-person="' + esc(p.id) + '"' + (draft.staffOff[p.id] ? '' : ' checked') + '> ' + esc(p.name) + '</label>'; }).join('');
      }
      function ids() {
        if (draft.mode === 'staff') return M.staffIds(F.S.data.staff, draft.staffCategory, draft.staffOff);
        if (draft.mode === 'students') return draft.ids.slice();
        return U.active().filter(function (s) { return draft.sections[s.sectionId] && (!draft.gender || s.gender === draft.gender); }).map(function (s) { return s.id; });
      }
      function tell() {
        if (!$('[data-n]')) return; var l = ids(), r;
        if (!l.length) $('[data-n]').textContent = 'لم تختر مستلمين بعد';
        else if (draft.mode === 'staff') $('[data-n]').textContent = 'العاملون: ' + l.length;   // أرقام الواتساب لا تُقرأ هنا، فيُعرف من بلا رقم عند المراجعة
        else { r = recipients(l, draft.per); $('[data-n]').textContent = 'الطلاب: ' + l.length + ' · الرسائل: ' + r.list.length + (r.none.length ? ' · بلا رقم صالح: ' + r.none.length : ''); }
      }
      function mode() { box.querySelectorAll('[data-mode]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.mode === draft.mode); }); box.querySelectorAll('[data-box]').forEach(function (b) { b.hidden = b.dataset.box !== draft.mode; });
        var st = draft.mode === 'staff'; $('[data-siblings]').hidden = st; $('[data-var="{الشعبة}"]').hidden = st; $('[data-tpl]').innerHTML = templateOpts(); tell(); }
      box.querySelectorAll('[data-mode]').forEach(function (b) { b.onclick = function () { draft.mode = b.dataset.mode; mode(); }; });
      box.querySelectorAll('[data-sec]').forEach(function (c) { c.onchange = function () { draft.sections[c.dataset.sec] = c.checked; tell(); }; });
      box.querySelectorAll('[data-all]').forEach(function (b) { b.onclick = function () { box.querySelectorAll('[data-sec]').forEach(function (c) { c.checked = !!b.dataset.all; draft.sections[c.dataset.sec] = c.checked; }); tell(); }; });
      $('[data-category]').onchange = function () { draft.staffCategory = this.value; people(); tell(); };
      $('[data-people]').onchange = function (e) { draft.staffOff[e.target.dataset.person] = !e.target.checked; tell(); };
      box.querySelectorAll('[data-staff-all]').forEach(function (b) { b.onclick = function () { shownStaff().forEach(function (id) { draft.staffOff[id] = !b.dataset.staffAll; }); people(); tell(); }; });
      $('[data-gender]').onchange = function () { draft.gender = this.value; tell(); };
      $('[data-per]').onchange = function () { draft.per = this.value; tell(); };
      $('[data-title]').oninput = function () { draft.title = this.value; };
      ta.oninput = function () { draft.text = ta.value; };
      $('[data-tpl]').onchange = function () {
        var k = this.value, t = general.find(function (x) { return x.key === k; }); if (!t) return;
        if (ta.value.trim() && !general.some(function (x) { return x.body === ta.value; }) && !confirm('سيحل نص القالب محل ما كتبته. هل تريد المتابعة؟')) { this.value = ''; return; }
        ta.value = draft.text = t.body; $('[data-title]').value = draft.title = t.title;
      };
      box.querySelectorAll('[data-var]').forEach(function (b) { b.onclick = function () { ta.setRangeText(b.dataset.var, ta.selectionStart, ta.selectionEnd, 'end'); draft.text = ta.value; ta.focus(); }; });
      $('[data-go]').onclick = function () {
        var l = ids(), st = draft.mode === 'staff', wrong = l.length ? check(ta.value, st) : 'اختر المستلمين أولًا'; if (wrong) return U.say(wrong, true);
        U.say(''); open({ ids: l, to: st ? 'staff' : '', text: ta.value.trim(), title: draft.title.trim() || (st ? 'رسالة للعاملين' : 'رسالة عامة'), per: draft.per, fixed: false, kind: 'custom' });
      };
      people(); mode();
    });
  }

  var arc = { days: '30', status: '', name: '' };
  function archiveView(box) {
    var since = new Date(Date.now() - arc.days * 864e5).toISOString();
    return U.all(function () { return sb().from('wa_messages').select('*').gte('created_at', since).order('created_at', { ascending: false }).order('id'); }).then(function (all) {
      var shown = 200, recent = new Date(Date.now() - 3 * 864e5).toISOString();
      // «أُرسلت» تُتابَع ثلاثة أيام، فمن أغلق واتساب نهائيًا لا يُسأل عنه كل مرة
      var wait = all.filter(function (m) { return WAIT.indexOf(m.status) > -1 && m.batch_id.indexOf('fg-') === 0 && (m.status !== 'sent' || m.created_at >= recent); });
      function num(list) { return all.filter(function (m) { return list.indexOf(m.status) > -1; }).length; }
      box.innerHTML = U.stats([['كل الرسائل', all.length], ['أُرسلت أو وصلت', num(['sent', 'delivered', 'read'])], ['في الانتظار', num(['queued', 'sending']), num(['queued', 'sending']) ? 'amber' : ''], ['لم تُرسل', num(BAD), num(BAD) ? 'red' : ''], ['فُتحت في واتساب', num(['opened'])]]) +
        '<div class="filters"><label class="field"><span>الفترة</span><select data-f="days">' + [['7', 'آخر أسبوع'], ['30', 'آخر 30 يومًا'], ['366', 'آخر سنة']].map(function (o) { return U.opt(o[0], o[1], arc.days); }).join('') + '</select></label><label class="field"><span>الحالة</span><select data-f="status">' + U.opt('', 'الكل', arc.status) + U.opt('bad', 'لم تُرسل', arc.status) + Object.keys(ST).map(function (k) { return U.opt(k, ST[k][0], arc.status); }).join('') + '</select></label>' +
          '<label class="field grow"><span>بحث</span><input type="search" data-f="name" value="' + esc(arc.name) + '" placeholder="اسم المستلم أو عنوان الرسالة"></label><div class="actions">' + (wait.length ? '<button type="button" class="btn" data-refresh>تحديث الحالات</button>' : '') + '</div></div><div data-list></div>';
      var out = box.querySelector('[data-list]');
      function draw() {
        var w = F.norm(arc.name).split(' ').filter(Boolean), rows = all.filter(function (m) { var t = F.norm(m.names + ' ' + m.title); return (!arc.status || (arc.status === 'bad' ? BAD.indexOf(m.status) > -1 : m.status === arc.status)) && w.every(function (x) { return t.indexOf(x) > -1; }); });
        out.innerHTML = rows.length ? U.table(['الوقت', 'المستلم', 'الرسالة', 'الرقم', 'الحالة', 'أرسلها'], rows.slice(0, shown).map(function (m) {
          return ['<span class="num">' + esc(M.when(m.created_at)) + '</span>', m.student_ids.length === 1 ? U.link(m.student_ids[0]) : esc(m.names), '<details><summary>' + esc(m.title || 'رسالة') + '</summary><div class="af-wa">' + esc(m.body) + '</div></details>', '<span class="num">' + esc(m.phone) + '</span>', M.tag(m.status) + (m.error ? '<br><small>' + esc(m.error) + '</small>' : ''), '<small>' + esc(m.created_by) + '</small>'];
        })) + (rows.length > shown ? '<p><button type="button" class="btn" data-more>عرض المزيد</button></p>' : '') : '<div class="card empty">' + (all.length ? 'لا رسائل بهذه الفلاتر.' : 'لا رسائل في هذه الفترة.') + '</div>';
        var more = out.querySelector('[data-more]'); if (more) more.onclick = function () { shown += 200; draw(); };
      }
      box.querySelectorAll('[data-f]').forEach(function (c) { c.oninput = function () { arc[c.dataset.f] = c.value; if (c.dataset.f === 'days') U.reload(); else { shown = 200; draw(); } }; });
      var rf = box.querySelector('[data-refresh]');
      if (rf) rf.onclick = function () {
        rf.disabled = true; rf.textContent = 'جارٍ التحديث…';
        var ids = wait.map(function (m) { return m.batch_id; }).filter(function (b, i, a) { return a.indexOf(b) === i; }), failed = [];
        (function next() {   // الدالة تقبل 60 دفعة في الطلب
          return call('refresh', { batch_ids: ids.splice(0, 60) }).then(function (d) { failed = failed.concat(d.failed || []); return d.error || !ids.length ? { error: d.error, failed: failed } : next(); });
        })().then(function (d) {
          if (d.error) { rf.disabled = false; rf.textContent = 'تحديث الحالات'; return U.say(d.error, true); }
          U.after(d.failed && d.failed.length ? 'حُدّثت الحالات، وتعذّر بعضها: ' + d.failed.slice(0, 2).join(' — ') : 'حُدّثت الحالات.');
        });
      };
      draw();
    });
  }

  function templatesView(box) {
    return templates().then(function (list) {
      function help(k) { return COMMON.concat(EXTRA[k] || []).map(function (v) { return '{' + v + '}'; }).join(' '); }
      function card(t) {
        return '<form class="card" data-key="' + esc(t.key) + '"><div class="filters"><label class="field grow"><span>العنوان</span><input name="title" maxlength="120" required value="' + esc(t.title) + '"></label></div><textarea class="af-text" name="body" rows="6" maxlength="' + MAX + '" required aria-label="نص القالب">' + esc(t.body) + '</textarea>' +
          '<p class="save-state">خانات تُملأ تلقائيًا: <span>' + esc(help(t.key)) + '</span></p><div class="actions"><button class="btn primary">' + (t.key ? 'حفظ' : 'إضافة القالب') + '</button>' + (t.key && !t.fixed ? '<button type="button" class="btn danger" data-del>حذف</button>' : '') + '<span class="save-state">' + (t.fixed ? 'تستعمله أزرار الإبلاغ في الموقع' : '') + (t.updated_by ? (t.fixed ? ' · ' : '') + 'آخر تعديل: ' + esc(t.updated_by) : '') + '</span></div></form>';
      }
      box.innerHTML = '<div class="af-tpls">' + list.map(card).join('') + '</div><h3 class="af-h">قالب جديد</h3>' + card({ key: '', title: '', body: '' });
      box.dirty = function () { return [].some.call(box.querySelectorAll('form'), function (f) { var t = list.find(function (x) { return x.key === f.dataset.key; }) || { title: '', body: '' }; return f.title.value !== t.title || f.body.value !== t.body; }); };
      box.querySelectorAll('form').forEach(function (f) {
        var key = f.dataset.key, t = list.find(function (x) { return x.key === key; });
        f.onsubmit = function (e) {
          e.preventDefault(); var v = { title: f.title.value.trim(), body: f.body.value.trim() }, bad = unknown(v.body).filter(function (x) { return (EXTRA[key] || []).indexOf(x.slice(1, -1)) < 0; });
          if (!v.title || !v.body) return U.say('اكتب العنوان والنص', true);
          if (bad.length) return U.say('خانات غير معروفة في «' + v.title + '»: ' + bad.join('، '), true);
          var b = f.querySelector('.primary'); b.disabled = true;
          (key ? sb().from('wa_templates').update(v).eq('key', key) : sb().from('wa_templates').insert(Object.assign({ key: 'c-' + Date.now().toString(36), sort: 100 }, v))).select('key').then(U.ok).then(function (r) { 
              if (!r.length) throw new Error('القالب محذوف من قبل');
              if (!key) { f.reset(); return U.after('حُفظ قالب «' + v.title + '».'); }
              Object.assign(t, v); f.title.value = v.title; f.body.value = v.body; b.disabled = false; U.say('حُفظ قالب «' + v.title + '».');   // بلا إعادة تحميل، فقد يكون في قالب آخر نص لم يُحفظ
            })
            .catch(function (er) { b.disabled = false; U.say('لم يُحفظ: ' + U.message(er), true); });
        };
        var d = f.querySelector('[data-del]');
        if (d) d.onclick = function () { if (confirm('سيُحذف قالب «' + t.title + '». هل تريد المتابعة؟')) sb().from('wa_templates').delete().eq('key', key).select('key').then(U.ok).then(function () { U.after('حُذف القالب.'); }).catch(U.fail); };
      });
    });
  }
})();
