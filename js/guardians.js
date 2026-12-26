// شاشة «أولياء الأمور» للمدير العام (supabase/25_parents.sql): إظهار درجات كل فصل لأولياء الأمور، واعتماد الأسر وروابطها.
// الأسر المقترحة تُحسب هنا من ملفات الطلاب ولا تُحفظ إلا باعتمادها. الرابط يُطلب من الخادم عند الضغط فقط، لأن طلبه يلغي حالة «الرابط ملغى».
(function () {
  var F = FG, esc = F.esc, G = F.GUARD = {};
  var NOT_READY = 'شغّل supabase/25_parents.sql أولًا.';

  // ---------- المنطق ----------
  function latin(v) { return String(v == null ? '' : v).replace(/[٠-٩۰-۹]/g, function (c) { return String(c.charCodeAt(0) & 15); }); }
  // الهاتف موحَّدًا كما توحّده رسائل واتساب (js/messages.js)، بلا «+». فارغ إن لم يصلح
  function phoneKey(p) {
    var t = latin(p).replace(/[^0-9]/g, ''), d = /^01[0-9]{9}$/.test(t) ? '2' + t : t.replace(/^00/, '');
    return /^[1-9][0-9]{9,14}$/.test(d) ? d : '';
  }
  // رقم مكرر (000000000) حشوٌ لا هوية
  function idKey(v) { var t = latin(v).replace(/[\s\-]/g, ''); return /^[0-9]{9}$/.test(t) && !/^([0-9])\1{8}$/.test(t) ? t : ''; }
  // عشرة أرقام تبدأ بـ1: رقم مصري سقط صفره، ولو أُرسل إليه لذهب إلى رقم أجنبي
  function lostZero(p) { return /^1[0-9]{9}$/.test(latin(p).replace(/[^0-9]/g, '')); }
  G.linkPhone = function (p) { return lostZero(p) ? '' : phoneKey(p); };
  // ما يختلف بين أبناء المجموعة من بيانات ولي الأمر، فيُنبَّه المدير قبل اعتمادها
  G.conflicts = function (ids, byId, details) {
    function differ(value) { return new Set(ids.map(value).filter(Boolean)).size > 1; }
    function of(id) { return details[id] || {}; }
    return [
      ['اسم ولي الأمر', function (id) { return F.norm(of(id).guardian_name); }],
      ['رقم هوية ولي الأمر', function (id) { return idKey(of(id).guardian_id); }],
      ['الهاتف', function (id) { return samePhone((byId[id] || {}).phone); }],
    ].filter(function (x) { return differ(x[1]); }).map(function (x) { return x[0]; });
  };

  // أسر مقترحة من النشطين غير المأخوذين: برقم هوية ولي الأمر، وإلا بالهاتف. takenIds: مصفوفة أو Set
  G.suggest = function (students, details, takenIds) {
    var taken = new Set(takenIds), groups = new Map(), byPhone = {}, rest = [];
    var pool = students.filter(function (s) { return s.status === 'نشط' && !taken.has(s.id); });
    function add(key, s) { if (!groups.has(key)) groups.set(key, []); groups.get(key).push(s); }
    pool.forEach(function (s) {
      var g = idKey((details[s.id] || {}).guardian_id), ph = phoneKey(s.phone);
      if (!g) return rest.push(s);
      add('g' + g, s);
      if (ph) (byPhone[ph] = byPhone[ph] || new Set()).add('g' + g);
    });
    rest.forEach(function (s) {
      var ph = phoneKey(s.phone), on = byPhone[ph];
      if (on && on.size === 1) add(on.values().next().value, s);
      else if (ph) add('p' + ph, s);
    });
    return Array.from(groups.values()).map(function (list) {
      var named = list.map(function (s) { return String((details[s.id] || {}).guardian_name || '').trim(); }).filter(Boolean)[0];
      var withPhone = list.filter(function (s) { return G.linkPhone(s.phone); })[0] || list.filter(function (s) { return phoneKey(s.phone); })[0];
      return { label: named || 'أسرة ' + String(list[0].name).trim().split(/\s+/)[0], phone: withPhone ? withPhone.phone : '', student_ids: list.map(function (s) { return s.id; }) };
    });
  };
  // الهاتف للمقارنة: الصفر الساقط يُعاد
  function samePhone(p) { return phoneKey(lostZero(p) ? '0' + latin(p).replace(/[^0-9]/g, '') : p); }
  // أسرة معتمدة هاتفها لا يطابق هاتف أي ابن نشط في ملف الطلاب الآن: ربما تغيّر الرقم بعد الاعتماد
  G.stalePhone = function (f, byId) {
    var mine = phoneKey(f.phone), kids = f.student_ids.map(function (id) { return byId[id]; }).filter(function (s) { return s && s.status === 'نشط'; });
    return !!f.approved_at && !!mine && !!kids.length && kids.every(function (s) { return samePhone(s.phone) !== mine; });
  };
  // الدخول بالهوية يلزمه ابن نشط واحد على الأقل له الرقمان معًا، كما تفحص parents_view_id (لا حشو ولا رقمان متطابقان)
  G.idLogin = function (ids, byId, details) {
    return ids.some(function (id) {
      var d = details[id] || {};
      function real(v) { return /^[0-9]{9}$/.test(v || '') && !/^([0-9])\1{8}$/.test(v); }
      return !!byId[id] && byId[id].status === 'نشط' && real(d.national_id) && real(d.guardian_id) && d.national_id !== d.guardian_id;
    });
  };

  // من يُرسل إليهم: المحددة، أو كل المعتمدة إن لم تُحدَّد. off: رابطها ملغى، idle: لا طالب نشطًا فيها. وكلاهما يتخطاه الخادم. stale: أسماء من يُرسل إليهم وهاتفهم يخالف ملف الطلاب (لا يُتخطون)
  G.sendTargets = function (families, byId, selected) {
    var chosen = new Set(selected), out = { ids: [], off: 0, idle: 0, noPhone: 0, zero: 0, stale: [] };
    families.forEach(function (f) {
      if (!f.approved_at || (chosen.size && !chosen.has(f.id))) return;
      if (f.link_off) return out.off++;
      if (!f.student_ids.some(function (id) { return byId[id] && byId[id].status === 'نشط'; })) return out.idle++;
      if (lostZero(f.phone)) return out.zero++;   // الدالة تعدّه صالحًا، فلا يُرسل إليها أصلًا
      if (!phoneKey(f.phone)) out.noPhone++;
      if (G.stalePhone(f, byId)) out.stale.push(f.label || 'أسرة بلا اسم');
      out.ids.push(f.id);
    });
    return out;
  };
  function count(k) { return F.plural(k, 'أسرة واحدة', 'أسرتين', 'أسر', 'أسرة'); }
  G.sendQuestion = function (t) {
    return 'إرسال رابط الدرجات بواتساب إلى ' + count(t.ids.length) + '؟' + (t.off ? '\nتُتخطى أسر رابطها ملغى: ' + t.off + '.' : '') +
      (t.idle ? '\nتُتخطى أسر بلا طلاب نشطين: ' + t.idle + '.' : '') + (t.noPhone ? '\nمنها بلا رقم صالح ولن تصلها: ' + t.noPhone + '.' : '') +
      (t.zero ? '\nتُتخطى أسر رقمها ناقص (سقط الصفر من أوله): ' + t.zero + '.' : '') +
      (t.stale.length ? '\nتنبيه: أسر هاتفها لا يطابق هاتف أي من أبنائها في ملف الطلاب، وستُرسل إلى الهاتف المعتمد: ' + t.stale.length + ' (' + names(t.stale) + ').' : '');
  };
  // مربع التأكيد يقصّ النص الطويل؛ الباقون موسومون في القائمة
  function names(list) { return list.slice(0, 20).join('، ') + (list.length > 20 ? '، و' + (list.length - 20) + ' غيرها موسومة في القائمة' : ''); }

  // تأكيد إظهار الدرجات لشعبة، أو لـ«إظهار الكل» (all). rows: صفوف grades_publish_status للفصل
  G.publishQuestion = function (term, rows, name, all) {
    if (!all) {
      var x = rows[0];
      return 'إظهار درجات «' + term + '» لأولياء الأمور لشعبة «' + name(x.section_id) + '»؟' +
        (!x.subjects ? '\nتنبيه: لم يبدأ الرصد في هذه الشعبة.' : x.missing ? ' الدرجات الناقصة: ' + x.missing + '.' : '');
    }
    var empty = rows.filter(function (x) { return !x.subjects; });
    return 'إظهار درجات «' + term + '» لأولياء الأمور لكل الشعب المخفية (' + rows.length + ')؟ مجموع الدرجات الناقصة: ' + rows.reduce(function (a, x) { return a + x.missing; }, 0) + '.' +
      (empty.length ? '\nمنها شعب لم يبدأ الرصد فيها: ' + empty.length + ' (' + empty.map(function (x) { return name(x.section_id); }).join('، ') + ').' : '');
  };

  // ---------- أجزاء مشتركة ----------
  function sb() { return F.S.sb; }
  function message(e) { return /PGRST202|42883/.test((e && e.code) || '') ? NOT_READY : F.AFF.message(e); }
  function rpc(fn, args) { return sb().rpc(fn, args).then(F.AFF.ok); }
  function say(text, bad) { F.AFF.say(text, bad); }
  function fail(box, e) { if (box.isConnected) box.innerHTML = '<div class="card empty">' + esc(message(e)) + '</div>'; }
  var SAY = '<div class="af-say" id="af-say" role="status" hidden></div>';

  // ---------- إظهار الدرجات ----------
  var TERMS = ['الفصل الدراسي الأول', 'الفصل الدراسي الثاني'];
  function publishTab(box) {
    var rows = [];
    box.innerHTML = SAY + '<div data-list><div class="loading">جارٍ التحميل…</div></div>';
    var list = box.querySelector('[data-list]');
    function name(id) { var s = F.S.data.secById[id]; return s ? s.name : id; }
    function load(done) {
      return rpc('grades_publish_status').then(function (r) {
        if (!list.isConnected) return;
        // الشعب التي لا طلاب نشطين فيها لا تظهر إلا إن كانت درجاتها ظاهرة
        var used = {}; F.S.data.students.forEach(function (s) { if (s.status === 'نشط') used[s.sectionId] = 1; });
        rows = (r || []).filter(function (x) { return used[x.section_id] || x.published; });
        draw(); if (done) say(done);
      }).catch(function (e) { fail(list, e); });
    }
    function draw() {
      list.innerHTML = '<div class="alert"><span>الدرجات محفوظة باسم الفصل دون العام. قبل إظهار درجات فصل في عام دراسي جديد خذ نسخة احتياطية من درجات العام السابق وامسحها، وإلا ظهرت لأولياء الأمور.</span></div>' +
        (rows.length ? '<p class="save-state">العام الدراسي <span class="num">' + esc(rows[0].year) + '</span>. «الناقص» درجات لم تُرصد في المواد التي بدأ رصدها.</p>' : '<div class="card empty">لا توجد شعب فيها طلاب نشطون.</div>') +
        TERMS.map(function (t, i) {
          var mine = rows.filter(function (x) { return x.term === t; });
          if (!mine.length) return '';
          var left = mine.some(function (x) { return !x.published; });
          return '<div class="card"><h3>' + t + (left ? ' <button type="button" class="btn sm primary" data-all="' + i + '">إظهار الكل</button>' : '') + '</h3>' +
            F.AFF.table(['الشعبة', 'الحالة', 'الناقص', ''], mine.map(function (x) {
              return [esc(name(x.section_id)), x.published ? '<span class="tag green">ظاهرة</span>' : '<span class="tag gray">مخفية</span>',
                !x.subjects ? '<span class="tag amber">لم يبدأ الرصد</span>' : x.missing ? '<span class="tag amber">' + F.n(x.missing) + '</span>' : F.n(0),
                '<button type="button" class="btn sm' + (x.published ? ' danger' : '') + '" data-term="' + i + '" data-sec="' + esc(x.section_id) + '" data-on="' + (x.published ? '' : '1') + '">' + (x.published ? 'إخفاء الدرجات' : 'إظهار الدرجات') + '</button>'];
            })) + '</div>';
        }).join('');
    }
    function publish(btn, term, sections, on, done) {
      btn.disabled = true;
      rpc('grades_publish', { p_term: term, p_sections: sections, p_on: on }).then(function () { return load(done); }).catch(function (e) { btn.disabled = false; say(message(e), true); });
    }
    list.onclick = function (e) {
      var all = e.target.closest('[data-all]'), one = e.target.closest('[data-sec]');
      if (all) {
        var term = TERMS[all.dataset.all], wait = rows.filter(function (x) { return x.term === term && !x.published; });
        if (confirm(G.publishQuestion(term, wait, name, true))) publish(all, term, wait.map(function (x) { return x.section_id; }), true, 'نُشرت درجات «' + term + '».');
      } else if (one) {
        var t = TERMS[one.dataset.term], id = one.dataset.sec, on = !!one.dataset.on;
        var row = rows.filter(function (x) { return x.term === t && x.section_id === id; })[0];
        var ask = on ? G.publishQuestion(t, [row], name)
          : 'إخفاء درجات «' + t + '» لشعبة «' + name(id) + '»؟ تختفي من صفحة ولي الأمر.';
        if (confirm(ask)) publish(one, t, [id], on, on ? 'ظهرت الدرجات لأولياء الأمور.' : 'أُخفيت الدرجات.');
      }
    };
    load();
  }

  // ---------- الأسر ----------
  var VIEWS = [['suggested', 'مقترحة'], ['approved', 'معتمدة'], ['unapproved', 'غير معتمدة']];
  var view = 'suggested', query = '', PAGE = 50;   // تبقى بين الزيارات

  function familiesTab(box) {
    box.innerHTML = SAY + '<div data-main><div class="loading">جارٍ التحميل…</div></div>';
    var main = box.querySelector('[data-main]'), families = [], suggested = [], byId = {}, details = {}, shown = PAGE, pick = null;
    var ready = false, selected = {}, batch = null, sending = false;   // ready: خدمة الإرسال مضبوطة
    // busy: إجراء لم يُحدَّث بعده العرض، فلا يبدأ آخر على حالة قديمة. editing: المحرر مفتوح، فلا يُعاد الرسم فوقه
    var busy = false, editing = false;
    F.S.data.students.forEach(function (s) { byId[s.id] = s; });

    function load(done) {
      return Promise.all([rpc('parents_admin'), F.STU.load()]).then(function (r) {
        if (!main.isConnected) return;
        details = r[1] || {};
        families = (r[0].families || []).map(function (f) { f.key = f.id; return f; });
        var taken = []; families.forEach(function (f) { taken = taken.concat(f.student_ids); });
        suggested = G.suggest(F.S.data.students, details, taken).sort(function (a, b) { return a.label.localeCompare(b.label, 'ar'); });
        suggested.forEach(function (f, i) { f.key = 's' + i; });
        draw(); if (done) say(done);
      }).catch(function (e) {
        if (!done) return fail(main, e);
        // لا تبقى أزرار على حالة قديمة (كرابط أُلغي ولم يظهر إلغاؤه)
        if (main.isConnected) main.innerHTML = '<div class="card empty">' + esc(done + ' لكن تعذّر تحديث القائمة: ' + message(e) + ' حدّث الصفحة.') + '</div>';
      });
    }
    function inView(v) {
      return v === 'suggested' ? suggested : families.filter(function (f) { return !!f.approved_at === (v === 'approved'); });
    }
    function find(key) { return families.concat(suggested).filter(function (f) { return f.key === key; })[0]; }
    function matches(f) {
      var words = F.norm(query).split(' ').filter(Boolean);
      var text = F.norm([f.label, f.phone].concat(f.student_ids.map(function (id) { return byId[id] ? byId[id].name : ''; })).join(' '));
      return words.every(function (w) { return text.indexOf(w) > -1; });
    }
    function btn(act, f, label, cls) { return '<button type="button" class="btn sm ' + (cls || '') + '" data-act="' + act + '" data-key="' + esc(f.key) + '">' + label + '</button>'; }
    function guardian(id) { return String((details[id] || {}).guardian_name || '').trim() || 'غير مسجّل'; }
    function kidItem(id) {
      var s = byId[id] || F.AFF.student(id);
      return '<li>' + esc(s.name) + (s.section ? ' — ' + esc(s.section) : '') + (s.status && s.status !== 'نشط' ? ' <span class="tag gray">' + esc(s.status) + '</span>' : '') +
        '<small class="save-state">ولي الأمر: ' + esc(guardian(id)) + ' · <span class="num">' + esc(s.phone || 'بلا هاتف') + '</span></small></li>';
    }
    function warning(ids) {
      var diff = G.conflicts(ids, byId, details);
      return diff.length ? '<span class="tag red">يختلف بين الأبناء: ' + diff.join('، ') + '</span>' : '';
    }
    function familyCard(f) {
      var kids = f.student_ids.map(kidItem).join('');
      var tags = '', actions = btn('edit', f, 'تعديل');
      if (f.approved_at) {
        tags = '<span class="tag green">معتمدة</span> ' + (f.link_off ? '<span class="tag red">الرابط ملغى</span>' : f.link_at ? '<span class="tag">رابط صادر</span>' : '<span class="tag gray">بلا رابط</span>') +
          (f.last_used ? ' <span class="save-state">آخر استخدام ' + F.fmtDate(F.AFF.dayOf(f.last_used)) + '</span>' : '') +
          (G.idLogin(f.student_ids, byId, details) ? '' : ' <span class="tag amber">لا دخول بالهوية</span>');
        actions = btn('whatsapp', f, 'فتح في واتساب', 'primary') + btn('copy', f, 'نسخ الرابط') + (f.link_at ? btn('new', f, 'رابط بديل') + btn('off', f, 'إلغاء الرابط', 'danger') : '') + actions + btn('unapprove', f, 'إلغاء الاعتماد', 'danger');
      } else {
        if (f.id) tags = '<span class="tag amber">غير معتمدة</span>' + (f.link_off ? ' <span class="tag red">الرابط ملغى</span>' : '');
        actions = btn('approve', f, 'اعتماد', 'primary') + actions;
      }
      var warn = warning(f.student_ids) + (G.stalePhone(f, byId) ? ' <span class="tag amber">الهاتف لا يطابق ملف الطلاب</span>' : '') + (f.phone && !G.linkPhone(f.phone) ? ' <span class="tag amber">رقم الأسرة غير صالح</span>' : '');
      var check = ready && f.approved_at && !f.link_off ? '<p><label class="af-check"><input type="checkbox" data-send-one="' + esc(f.id) + '"' + (selected[f.id] ? ' checked' : '') + '> تحديد للإرسال</label></p>' : '';
      return '<div class="card gd-family"><h3><span>' + esc(f.label || 'أسرة بلا اسم') + '</span><small class="num">' + esc(f.phone || 'بلا هاتف') + '</small></h3>' + check +
        (tags || warn ? '<p>' + tags + ' ' + warn + '</p>' : '') + '<ul>' + kids + '</ul><div class="gd-acts">' + actions + '</div></div>';
    }
    function drawList() {
      var list = inView(view).filter(matches);
      main.querySelector('[data-families]').innerHTML = (list.length ? list.slice(0, shown).map(familyCard).join('') : '<div class="card empty">لا توجد أسر هنا.</div>') +
        (list.length > shown ? '<button type="button" class="btn" data-more>عرض المزيد (' + (list.length - shown) + ')</button>' : '');
    }
    function draw() {
      if (editing) return;   // ردّ متأخر لا يمحو المحرر، ويُعاد الرسم عند إغلاقه
      var noPhone = F.S.data.students.filter(function (s) { return s.status === 'نشط' && !G.linkPhone(s.phone); }).length;
      var noId = inView('approved').filter(function (f) { return !G.idLogin(f.student_ids, byId, details); }).length;
      main.innerHTML = '<p class="save-state">طلاب نشطون بلا رقم هاتف: <b>' + F.n(noPhone) + '</b> · أسر معتمدة لا يمكنها الدخول بالهوية: <b>' + F.n(noId) + '</b></p>' +
        '<div data-editor></div><div data-browse><div class="chips">' + VIEWS.map(function (v) { return '<button type="button" class="chip" data-view="' + v[0] + '" aria-pressed="' + (v[0] === view) + '">' + v[1] + '<b>' + inView(v[0]).length + '</b></button>'; }).join('') + '</div>' +
        '<div class="filters"><label class="field grow"><span>بحث باسم الأسرة أو الطالب أو الهاتف</span><input type="search" data-q autocomplete="off" value="' + esc(query) + '"></label><div class="actions"><button type="button" class="btn" data-add-family>أسرة جديدة</button></div></div>' +
        (ready && inView('approved').length ? '<div class="gd-acts gd-send"><button type="button" class="btn primary" data-send></button><button type="button" class="btn" data-unselect hidden>إلغاء التحديد</button></div>' : '') +
        '<div data-families></div></div>';
      main.querySelector('[data-q]').oninput = function () { query = this.value; shown = PAGE; drawList(); };
      drawList(); drawSend();
    }
    function chosen() { return Object.keys(selected).filter(function (id) { return selected[id]; }); }
    function drawSend() {
      var b = main.querySelector('[data-send]'); if (!b) return;
      var ids = chosen(), t = G.sendTargets(families, byId, ids);
      b.textContent = sending ? 'جارٍ الإرسال…' : 'إرسال الروابط ' + (ids.length ? 'للمحددة' : 'لكل المعتمدة') + ' (' + t.ids.length + ')';
      b.disabled = sending || !t.ids.length;
      main.querySelector('[data-unselect]').hidden = !ids.length;
    }
    // الرابط يُركَّب في الدالة، ولا يمر بالمتصفح ولا بالأرشيف
    function send() {
      var t = G.sendTargets(families, byId, chosen());
      if (busy || !t.ids.length || !confirm(G.sendQuestion(t))) return;
      var key = t.ids.join();
      // إعادة المحاولة للقائمة نفسها بالدفعة نفسها، فلا تتكرر رسالة وصلت إلى الخدمة
      if (!batch || batch.key !== key) batch = { key: key, id: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8) };
      busy = sending = true; drawSend(); say('');
      F.MSG.call('parents', { batch_id: batch.id, family_ids: t.ids, base: location.origin + location.pathname }).then(function (d) {
        sending = false;
        if (d.error) {
          busy = false; drawSend();
          var why = d.error === 'إجراء غير معروف' ? 'أعد نشر الدالة send-whatsapp في Supabase بنسختها الجديدة، فالمنشورة لا ترسل الروابط' : d.error;
          return say((d.queued ? F.MSG.result(d) + ' ثم توقف الإرسال: ' : 'لم يكتمل الإرسال: ') + why, true);
        }
        batch = null; selected = {};
        var skipped = t.off + t.idle + t.zero + (d.skipped || 0);
        return load(F.MSG.result(d) + (skipped ? ' تُخطيت ' + count(skipped) + ' (رابط ملغى، أو أُلغي اعتمادها، أو بلا طلاب نشطين، أو رقمها ناقص).' : '') + ' تابعها في الطلاب ← الرسائل ← الأرشيف.').then(function () { busy = false; drawSend(); });
      }).catch(function (e) { busy = sending = false; drawSend(); say('لم يكتمل الإرسال: ' + message(e), true); });
    }

    function closed() { editing = false; F.AFF.dirty = null; }
    // ما دام المحرر مفتوحًا تُخفى القائمة وأزرارها، فلا يُعتمد أو يُرسل غير ما فيه
    function edit(f) {
      var at = main.querySelector('[data-editor]');
      at.innerHTML = '<form class="card gd-edit" novalidate><h3>' + (f.id ? 'تعديل الأسرة' : 'أسرة جديدة') + '</h3>' +
        '<div class="filters"><label class="field grow"><span>اسم الأسرة</span><input name="label" maxlength="120" value="' + esc(f.label) + '"></label><label class="field"><span>هاتف ولي الأمر</span><input name="phone" type="tel" dir="ltr" maxlength="30" value="' + esc(f.phone) + '"></label></div>' +
        '<p class="save-state">الأبناء</p><div data-pick></div><p data-warn></p><ul data-kids></ul><div class="gd-acts"><button type="button" class="btn primary" data-save>اعتماد</button><button type="button" class="btn" data-cancel>إغلاق</button></div></form>';
      var form = at.querySelector('form'), taken = {};
      editing = true; main.querySelector('[data-browse]').hidden = true;
      families.forEach(function (x) { if (x.id !== f.id) x.student_ids.forEach(function (id) { taken[id] = 1; }); });
      pick = F.AFF.picker(at.querySelector('[data-pick]'), f.student_ids, function (ids) {
        at.querySelector('[data-kids]').innerHTML = ids.map(kidItem).join('');
        at.querySelector('[data-warn]').innerHTML = warning(ids);
      }, function () {
        return F.S.data.students.filter(function (s) { return s.status === 'نشط' && !taken[s.id]; });
      });
      function state() { return JSON.stringify([form.elements.label.value, form.elements.phone.value, pick.ids()]); }
      var first = state();
      F.AFF.dirty = function () { return form.isConnected && state() !== first; };
      form.onsubmit = function (e) { e.preventDefault(); };   // Enter في الحقول لا يعتمد
      at.querySelector('[data-cancel]').onclick = function () { if (busy || !F.AFF.leave()) return; closed(); at.innerHTML = ''; draw(); };
      at.querySelector('[data-save]').onclick = function () { save(f, form.elements.label.value, form.elements.phone.value, pick.ids(), this); };
      form.scrollIntoView({ block: 'nearest' });
    }
    function save(f, label, phone, ids, button) {
      if (busy) return;
      if (!ids.length) {
        if (!f.id) return say('أضف طالبًا واحدًا على الأقل إلى الأسرة', true);
        if (!confirm('حفظ أسرة بلا أبناء يحذفها نهائيًا مع اعتمادها ورابطها. هل تريد حذف «' + f.label + '»؟')) return;
      }
      var diff = G.conflicts(ids, byId, details);
      if (diff.length && !confirm('يختلف بين هؤلاء الأبناء: ' + diff.join('، ') + '. تأكد أنهم من أسرة واحدة:\n' + ids.map(function (id) {
        var s = byId[id] || F.AFF.student(id);
        return '• ' + s.name + ' — ولي الأمر: ' + guardian(id) + ' — ' + (s.phone || 'بلا هاتف');
      }).join('\n') + '\nهل تعتمدهم أسرة واحدة؟')) return;
      var number = latin(phone).trim();
      // تغيّر الهاتف يبطل الرابط في parents_save، فلا يظن المدير أن الأسرة ما زالت تملك رابطًا يعمل
      var dropped = !!f.link_at && number !== f.phone;
      var saving = rpc('parents_save', { p_family: f.id || null, p_label: label, p_phone: number, p_students: ids }).then(closed);
      act(button, saving, !ids.length ? 'حُذفت الأسرة.' : 'اعتُمدت الأسرة.' + (dropped ? ' تغيّر رقم الهاتف فتوقف الرابط القديم عن العمل، ويجب إرسال رابط جديد.' : ''));
    }
    // keepBatch: فتح الرابط أو نسخه لا يغيّر ما يُرسل. غيره يبدأ دفعة جديدة، وإلا تخطّت الإعادةُ الرابطَ الجديد أو الرقم المصحَّح
    function act(button, promise, done, keepBatch) {
      busy = button.disabled = true;
      return promise.then(function () { if (!keepBatch) batch = null; return load(typeof done === 'function' ? done() : done); })
        .then(function () { busy = false; })
        .catch(function (e) { busy = button.disabled = false; say(message(e), true); });
    }

    function linkUrl(token) { return location.origin + location.pathname + '#/parents?k=' + token; }
    var copied = false;   // هل دخل الرابط الحافظة فعلًا، أو عُرض فقط لينسخه المدير
    function copy(url) {
      var ask = function () { copied = false; prompt('انسخ الرابط:', url); };
      if (!navigator.clipboard) return Promise.resolve(ask());
      return navigator.clipboard.writeText(url).then(function () { copied = true; }, ask);
    }
    // فتح واتساب أو نسخ الرابط: هنا وحده يُصدر الرابط
    function share(f, how, button) {
      var ph = G.linkPhone(f.phone), wa = how === 'whatsapp';
      if (wa && !ph) return say('لا يوجد رقم صالح لهذه الأسرة. عدّل الهاتف أو انسخ الرابط.', true);
      if (f.link_off && !confirm('رابط هذه الأسرة ملغى. هل تريد إصدار رابط جديد لها؟')) return;
      var tab = wa ? window.open('', '_blank') : null;   // يُفتح مع الضغطة نفسها وإلا منعه المتصفح
      if (tab) tab.opener = null;
      act(button, rpc('parents_link', { p_family: f.id }).then(function (token) {
        var url = linkUrl(token);
        if (tab) tab.location.href = 'https://wa.me/' + ph + '?text=' + encodeURIComponent('السلام عليكم، هذا رابط الاطلاع على درجات أبنائكم في مركز فرسان الغد التعليمي:\n' + url);
        else return copy(url);
      }).catch(function (e) { if (tab) tab.close(); throw e; }), function () {
        if (tab) return 'فُتحت الرسالة في واتساب. اضغط إرسال هناك.';
        return (wa ? 'منع المتصفح فتح واتساب. ' : '') + (copied ? 'نُسخ الرابط.' : 'صدر الرابط.');
      }, !f.link_off);
    }

    main.onclick = function (e) {
      var chip = e.target.closest('[data-view]'), a = e.target.closest('[data-act]');
      if (busy) return;
      if (chip) { view = chip.dataset.view; shown = PAGE; return draw(); }
      if (e.target.closest('[data-more]')) { shown += PAGE; return drawList(); }
      if (e.target.closest('[data-send]')) return send();
      if (e.target.closest('[data-unselect]')) { selected = {}; drawList(); return drawSend(); }
      if (e.target.closest('[data-add-family]')) return edit({ id: null, label: '', phone: '', student_ids: [] });
      if (!a) return;
      var f = find(a.dataset.key), name = '«' + f.label + '»';
      if (a.dataset.act === 'edit') return edit(f);
      if (a.dataset.act === 'approve') return save(f, f.label, f.phone, f.student_ids, a);
      if (a.dataset.act === 'whatsapp' || a.dataset.act === 'copy') return share(f, a.dataset.act, a);
      if (a.dataset.act === 'new' && confirm('إصدار رابط بديل لأسرة ' + name + '؟ الرابط السابق يتوقف عن العمل.')) {
        return act(a, rpc('parents_link_new', { p_family: f.id }).then(function (t) { return copy(linkUrl(t)); }), function () { return 'صدر رابط بديل' + (copied ? ' ونُسخ' : '') + '. السابق لم يعد يعمل.'; });
      }
      if (a.dataset.act === 'off' && confirm('إلغاء رابط أسرة ' + name + '؟ يتوقف الرابط عن العمل، ويبقى الدخول برقمي الهوية.')) {
        return act(a, rpc('parents_link_off', { p_family: f.id }), 'أُلغي الرابط.');
      }
      if (a.dataset.act === 'unapprove' && confirm('إلغاء اعتماد أسرة ' + name + '؟ يتوقف رابطها والدخول برقمي الهوية.' + (f.link_off ? ' وتُنسى أيضًا حالة «الرابط ملغى».' : ''))) {
        return act(a, rpc('parents_unapprove', { p_family: f.id }), 'أُلغي الاعتماد.');
      }
    };
    main.onchange = function (e) {
      var id = e.target.dataset.sendOne; if (!id) return;
      selected[id] = e.target.checked; drawSend();
    };
    load();
    F.MSG.service().then(function (s) { ready = s.ready; if (ready && main.querySelector('[data-families]')) draw(); });
  }

  // ---------- الشاشة ----------
  var TABS = [['publish', 'إظهار الدرجات', publishTab], ['families', 'الأسر', familiesTab]];
  F.register('guardians', function (app, q) {
    var tab = TABS.filter(function (t) { return t[0] === q.tab; })[0] || TABS[0];
    app.innerHTML = '<div class="page-head"><div><h2>أولياء الأمور</h2><p>إظهار الدرجات، واعتماد الأسر وروابطها</p></div></div>' +
      (F.S.local ? '<div class="card empty">تحتاج هذه الصفحة الربط بـ Supabase.</div>' :
        '<div class="tabs no-print" role="tablist">' + TABS.map(function (t) { return '<a class="tab" role="tab" href="#/guardians?tab=' + t[0] + '" aria-selected="' + (t === tab) + '">' + t[1] + '</a>'; }).join('') + '</div><div data-tab></div>');
    if (!F.S.local) tab[2](app.querySelector('[data-tab]'));
  });
})();
