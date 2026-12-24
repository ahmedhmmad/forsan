// مربو الفصول (supabase/19_homeroom.sql): صفحة تسجيل حضور الشعبة لليوم أو ليوم سابق، وشاشة «مربو الصفوف» (#/homerooms) لتنسيب الصفوف إلى المعلمين.
// الصفحة نفسها بطريقتين: #/homeroom بالحساب، و #/homeroom?k=… بالرابط السري بلا تسجيل دخول (core.boot يفتحها عبر F.HR.open).
(function () {
  var F = FG, esc = F.esc, U = F.AFF, MARKS = ['present', 'absent', 'excused'];
  function message(e) { return /PGRST202|42883/.test((e && e.code) || '') ? 'صفحة مربي الفصل لم تُجهَّز بعد: يلزم تشغيل supabase/19_homeroom.sql في Supabase.' : U.message(e); }
  function call(fn, args) { return F.S.sb.rpc(fn, args).then(U.ok); }
  function base() { return location.origin + location.pathname + '#/homeroom'; }

  // ---------- صفحة المربي ----------
  // day: فارغ لليوم الحالي
  function step(day, k) { do { day = U.addDays(day, k); } while (U.isOff(day)); return day; }
  function open(app, token, day) {
    var cards = [];
    app.innerHTML = '<div class="af hr-page"><div class="loading">جارٍ تحميل كشف الشعبة…</div></div>';
    var box = app.firstChild;
    call(token ? 'homeroom_link_sheet' : 'homeroom_sheet', Object.assign(token ? { p_token: token } : {}, day ? { p_day: day } : {})).then(function (sh) {
      if (!box.isConnected) return;
      var today = sh.today || sh.day, next = step(sh.day, 1);
      box.innerHTML = '<div class="page-head"><div><h2>حضور شعبتي</h2><p>' + esc([sh.name, U.fullDay(sh.day)].filter(Boolean).join(' · ')) + '</p></div></div>' +
        '<div class="filters"><div class="af-day"><button type="button" class="btn" data-go="' + step(sh.day, -1) + '" aria-label="اليوم السابق">السابق</button><label class="field"><span>' + esc(U.dayName(sh.day)) + (sh.day === today ? ' (اليوم)' : '') + '</span><input type="date" data-day value="' + sh.day + '" max="' + today + '"></label>' +
          '<button type="button" class="btn" data-go="' + next + '" aria-label="اليوم التالي"' + (next > today ? ' disabled' : '') + '>التالي</button>' + (sh.day === today ? '' : '<button type="button" class="btn" data-go="">اليوم</button>') + '</div></div>' +
        (U.isOff(sh.day) ? '<div class="alert hr-off"><span>هذا اليوم عطلة أسبوعية في المركز. سجّل الحضور إن كان يوم دوام بديلًا.</span></div>' : '');
      var inp = box.querySelector('[data-day]');
      function go(d) { if (U.leave()) open(app, token, d); else inp.value = sh.day; }
      box.querySelectorAll('[data-go]').forEach(function (b) { b.onclick = function () { go(b.dataset.go); }; });
      inp.onchange = function () { if (!U.isDay(inp.value) || inp.value > today) inp.value = sh.day; else go(inp.value); };
      if (!sh.sections.length) { box.insertAdjacentHTML('beforeend', '<div class="card empty">لا توجد شعبة مسندة إليك. اطلب من إدارة المركز إسناد شعبتك إليك' + (token ? '.' : ' وربط حسابك بسجلك في العاملين.') + '</div>'); return; }
      sh.sections.forEach(function (sec) { var el = document.createElement('div'); el.className = 'card'; box.appendChild(el); cards.push(card(el, sec, sh.day, token)); });
      U.dirty = function () { return box.isConnected && cards.some(function (c) { return c.dirty(); }); };
    }).catch(function (e) {
      if (!box.isConnected) return;
      box.innerHTML = '<div class="card empty"><p>' + esc(message(e)) + '</p><button type="button" class="btn">إعادة المحاولة</button></div>';
      box.querySelector('button').onclick = function () { open(app, token, day); };
    });
  }

  function card(el, sec, day, token) {
    var cur, was;
    function reset() {
      cur = {}; was = {};
      sec.students.forEach(function (s) {
        var m = s.mark || (sec.recorded ? null : s.leave ? 'absent' : 'present');   // من أُضيف بعد التسجيل يبقى بلا علامة حتى يختارها المربي
        was[s.id] = { mark: m, note: s.note || '' }; cur[s.id] = { mark: m, note: s.note || '' };
      });
    }
    function changed() { return sec.students.filter(function (s) { var c = cur[s.id], w = was[s.id]; return c.mark !== w.mark || (c.mark && c.mark !== 'present' && c.note.trim() !== w.note); }); }
    function say(text, ok) { var m = el.querySelector('[data-say]'); m.className = 'alert' + (ok ? ' ok' : ''); m.hidden = !text; m.textContent = text; }
    function draw(done) {
      reset();
      el.innerHTML = '<h3><span>' + esc(sec.name) + '</span>' + (sec.recorded ? '<small>سجّلها: ' + esc(sec.recorded_by || '—') + '</small>' : '<span class="tag amber">لم تُسجَّل</span>') + '</h3>' +
        (sec.students.length ? '<p class="save-state">' + (sec.recorded ? 'غيّر ما يلزم ثم احفظ.' : 'كل الطلاب حاضرون ما لم تغيّر علامتهم. غيّر علامة الغائب ثم احفظ.') + '</p><div class="af-roll">' + sec.students.map(function (s, i) {
          var c = cur[s.id];
          return '<div class="af-row" data-row="' + esc(s.id) + '"><span class="num">' + (i + 1) + '</span><div><b class="nm">' + esc(s.name) + '</b>' + (s.leave ? ' <span class="tag gray">' + U.ST[s.leave].t + '</span>' : '') + '</div>' +
            '<div class="af-marks" role="radiogroup" aria-label="حضور ' + esc(s.name) + '">' + MARKS.map(function (m) { return '<label><input type="radio" name="h-' + esc(s.id) + '" value="' + m + '"' + (c.mark === m ? ' checked' : '') + '><span class="st-' + m + '">' + U.ST[m === 'absent' && s.leave ? s.leave : m].t + '</span></label>'; }).join('') + '</div>' +
            '<input type="text" class="af-note" value="' + esc(c.note) + '" maxlength="300" placeholder="ملاحظة أو سبب" aria-label="ملاحظة ' + esc(s.name) + '"' + (c.mark && c.mark !== 'present' ? '' : ' hidden') + '></div>';
        }).join('') + '</div>' : '<p class="save-state">لا طلاب نشطين في هذه الشعبة.</p>') +
        '<div class="alert" data-say role="status" hidden></div>' + (sec.students.length ? '<div class="af-bar"><button type="button" class="btn primary" data-save></button><span class="save-state" data-count role="status"></span></div>' : '');
      if (!sec.students.length) return;
      el.querySelectorAll('[data-row]').forEach(function (r) {
        var id = r.dataset.row, note = r.querySelector('.af-note');
        r.querySelectorAll('[type=radio]').forEach(function (b) { b.onchange = function () { cur[id].mark = b.value; note.hidden = b.value === 'present'; refresh(); }; });
        note.oninput = function () { cur[id].note = note.value; refresh(); };
      });
      el.querySelector('[data-save]').onclick = save;
      refresh(); if (done) say(done, true);
    }
    function refresh() {
      var c = { present: 0, absent: 0, excused: 0, away: 0, none: 0 }, ch = changed().length, btn = el.querySelector('[data-save]');
      sec.students.forEach(function (s) { var m = cur[s.id].mark; c[!m ? 'none' : m === 'absent' && s.leave ? 'away' : m]++; });
      btn.textContent = sec.recorded ? 'حفظ التعديلات' : 'تسجيل حضور الشعبة'; btn.disabled = sec.recorded && !ch;
      el.querySelector('[data-count]').textContent = 'حاضر ' + c.present + ' · غائب ' + c.absent + ' · مأذون ' + c.excused + (c.away ? ' · في إجازة أو فصل ' + c.away : '') + (c.none ? ' · بلا علامة ' + c.none : '') + (ch ? ' — لم يُحفظ بعد' : '');
      say('');
    }
    function save() {
      if (!sec.recorded && U.isOff(day) && !confirm(U.fullDay(day) + ' عطلة أسبوعية. هل تريد تسجيل الحضور فيه؟')) return;
      var marks = changed().map(function (s) { var c = cur[s.id], m = { id: s.id, status: c.mark }; if (c.mark !== 'present' && c.note.trim() !== was[s.id].note) m.note = c.note.trim(); return m; });
      var a = { p_section: sec.id, p_day: day, p_marks: marks, p_roll: sec.students.map(function (s) { return s.id; }) }; if (token) a.p_token = token;
      var btn = el.querySelector('[data-save]'); btn.disabled = true; btn.textContent = 'جارٍ الحفظ…'; el.inert = true;
      call(token ? 'homeroom_link_save' : 'homeroom_save', a).then(function (sh) {
        el.inert = false; sec = sh.sections.find(function (x) { return x.id === sec.id; }) || sec; draw('حُفظ حضور ' + sec.name + ' ليوم ' + U.fullDay(day) + '.');
      }).catch(function (e) { el.inert = false; refresh(); say('لم يُحفظ الحضور: ' + message(e)); });
    }
    draw();
    return { dirty: function () { return changed().length > 0; } };
  }

  // ---------- شاشة «مربو الصفوف» (المدير العام): يختار المعلم ثم يعلّم صفوفه ----------
  function adminPage(box) {
    var d = F.S.data;
    return call('homeroom_admin', {}).catch(function (e) { throw new Error(message(e)); }).then(function (rows) {
      var owner = {}, mine = {};   // الشعبة ← مربيها، والمربي ← شعبه
      rows.forEach(function (r) {
        owner[r.section_id] = r.staff_id || ''; if (r.staff_id) (mine[r.staff_id] = mine[r.staff_id] || []).push(r);
        if (d.secById[r.section_id]) d.secById[r.section_id].homeroomStaffId = r.staff_id || null;
      });
      function sname(id) { return (d.secById[id] || { name: id }).name; }
      function who(id) { return (d.staffById[id] || { name: 'عامل غير معروف' }).name; }
      function byName(a, b) { return a.name.localeCompare(b.name, 'ar'); }
      var active = d.staff.filter(function (p) { return p.status === 'نشط'; }).sort(byName), free = rows.filter(function (r) { return !r.staff_id; });
      function group(label, list) { return list.length ? '<optgroup label="' + label + '">' + list.map(function (p) { return U.opt(p.id, p.name + (mine[p.id] ? ' (' + mine[p.id].length + ')' : ''), ''); }).join('') + '</optgroup>' : ''; }
      box.innerHTML = '<form class="card" data-form><h3>تنسيب الصفوف</h3><label class="field hr-who"><span>المعلم</span><select data-who>' + U.opt('', '— اختر المعلم —', '') +
          group('المعلمون', active.filter(function (p) { return p.isTeacher; })) + group('بقية العاملين', active.filter(function (p) { return !p.isTeacher; })) + '</select></label><div data-secs></div></form>' +
        (free.length ? '<div class="alert"><span>صفوف بلا مربٍّ (' + free.length + '): ' + esc(free.map(function (r) { return sname(r.section_id); }).join('، ')) + '</span></div>' : '') +
        '<div class="card" data-new hidden></div>' +
        (Object.keys(mine).length ? U.table(['المعلم', 'صفوفه وحضور اليوم', 'الحساب', 'الرابط السري', ''], Object.keys(mine).sort(function (a, b) { return who(a).localeCompare(who(b), 'ar'); }).map(function (id) {
          var r = mine[id][0], p = d.staffById[id], on = p && p.status === 'نشط';
          return ['<b>' + esc(who(id)) + '</b>' + (on ? '' : ' <span class="tag gray">غير نشط</span>'),
            mine[id].map(function (x) { return '<div class="hr-sec">' + esc(sname(x.section_id)) + ' ' + (x.recorded_by == null ? '<span class="tag amber">لم يُسجَّل</span>' : '<span class="tag green" title="سجّله: ' + esc(x.recorded_by) + '">سُجّل</span>') + '</div>'; }).join(''),
            r.has_account ? '<span class="tag green">جاهز</span>' : '<span class="tag amber">بلا حساب</span>',
            !on ? '' : (r.link_at ? '<small>' + (r.last_used ? 'آخر استعمال ' + F.fmtDate(U.dayOf(r.last_used)) : 'لم يُستعمل بعد') + '</small> ' : '') + '<span class="af-acts"><button type="button" class="btn sm" data-new-link="' + esc(id) + '"' + (r.link_at ? ' data-again' : '') + '>' + (r.link_at ? 'رابط بديل' : 'إصدار رابط') + '</button>' + (r.link_at ? '<button type="button" class="btn sm danger" data-off="' + esc(id) + '">إلغاء الرابط</button>' : '') + '</span>',
            on ? '<button type="button" class="btn sm" data-edit="' + esc(id) + '">تعديل الصفوف</button>' : ''];
        })) : '<div class="card empty">لم يُنسَّب أي صف بعد. اختر معلمًا أعلاه وعلّم صفوفه.</div>') +
        '<div class="card hr-how"><h3>كيف يسجّل المعلم الحضور؟</h3><p><b>بحسابه:</b> أرسل هذا الرابط إلى الجميع. يدخل المعلم بحسابه فتفتح صفوفه وحدها. يلزم أن يكون الحساب مفعّلًا ومربوطًا بسجله من شاشة <a href="#/users">المستخدمون</a>، فيظهر أمامه «جاهز».</p>' +
          '<div class="hr-link"><input type="text" readonly dir="ltr" value="' + esc(base()) + '" aria-label="رابط المربين"><button type="button" class="btn primary" data-copy>نسخ الرابط</button></div>' +
          '<p><b>برابط سري بلا كلمة مرور:</b> أصدره من الجدول. كل من يصله الرابط يرى أسماء طلاب الصف ويغيّر حضورهم، فأرسله إلى صاحبه وحده، وألغه إن تسرّب.</p></div>';
      box.querySelector('.table-wrap') && box.querySelector('.table-wrap').classList.add('hr-table');
      function copy(btn, text) {
        var inp = btn.parentNode.querySelector('input');
        (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { btn.textContent = 'نُسخ'; }, function () { inp.focus(); inp.select(); btn.textContent = 'انسخ النص المحدد'; });
      }
      box.querySelector('[data-copy]').onclick = function () { copy(this, base()); };
      var form = box.querySelector('[data-form]'), sel = box.querySelector('[data-who]'), secs = box.querySelector('[data-secs]'), cur = '';
      function diff() {   // ما تغيّر عن المحفوظ
        var on = [], off = [];
        secs.querySelectorAll('input').forEach(function (i) { var was = owner[i.value] === cur; if (i.checked && !was) on.push(i.value); if (!i.checked && was) off.push(i.value); });
        return { on: on, off: off, n: on.length + off.length };
      }
      function pick(id) {
        cur = sel.value = id;
        secs.innerHTML = !id ? '' : '<fieldset class="hr-secs"><legend>صفوف ' + esc(who(id)) + '</legend>' + rows.map(function (r) {
          var o = owner[r.section_id];
          return '<label><input type="checkbox" value="' + esc(r.section_id) + '"' + (o === id ? ' checked' : '') + '><span>' + esc(sname(r.section_id)) + (o && o !== id ? '<small>مع ' + esc(who(o)) + '</small>' : '') + '</span></label>';
        }).join('') + '</fieldset><button type="submit" class="btn primary" disabled>حفظ التنسيب</button>';
        secs.onchange = function () { secs.querySelector('[type=submit]').disabled = !diff().n; };
        U.dirty = function () { return form.isConnected && !!cur && diff().n > 0; };
      }
      sel.onchange = function () { var id = sel.value; if (U.leave()) pick(id); else sel.value = cur; };
      box.querySelectorAll('[data-edit]').forEach(function (b) { b.onclick = function () { if (!U.leave()) return; pick(b.dataset.edit); form.scrollIntoView({ block: 'center' }); }; });
      form.onsubmit = function (e) {
        e.preventDefault(); var x = diff(), id = cur, btn = secs.querySelector('[type=submit]'); if (!id || !x.n) return;
        var moved = x.on.filter(function (s) { return owner[s]; });
        if (moved.length && !confirm('ستُنقل هذه الصفوف من مربيها الحالي إلى ' + who(id) + ':\n' + moved.map(function (s) { return sname(s) + ' (مع ' + who(owner[s]) + ')'; }).join('\n') + '\nهل تريد المتابعة؟')) return;
        btn.disabled = true; btn.textContent = 'جارٍ الحفظ…'; form.inert = true;
        x.off.map(function (s) { return [s, '']; }).concat(x.on.map(function (s) { return [s, id]; })).reduce(function (p, a) {
          return p.then(function () { return call('homeroom_assign', { p_section: a[0], p_staff: a[1] }).then(function () { applied(a[0], a[1]); }); });
        }, Promise.resolve()).then(function () { U.dirty = null; U.after('حُفظت صفوف ' + who(id) + '.'); })
          .catch(function (err) { U.dirty = null; U.fail(err); U.reload(); });   // ما حُفظ قبل الخطأ يظهر بعد إعادة التحميل
      };
      // تحديث البيانات المحمّلة كما فعلت القاعدة، فتراه بقية الشاشات
      function applied(sid, id) {
        var sec = d.secById[sid], p = d.staffById[id]; owner[sid] = id; if (!sec) return;
        sec.homeroomStaffId = id || null; sec.homeroom = p ? p.name : '';
        d.staff.forEach(function (x) { if (x.homeroomSectionId === sid && x !== p) { var o = d.sections.find(function (c) { return c.homeroomStaffId === x.id; }); x.homeroomSectionId = o ? o.id : null; } });
        if (p) p.homeroomSectionId = sid;
      }
      box.querySelectorAll('[data-off]').forEach(function (b) { b.onclick = function () {
        var p = d.staffById[b.dataset.off]; if (!confirm('إلغاء الرابط السري لـ' + p.name + '؟ يتوقف عن العمل فورًا.')) return;
        b.disabled = true; call('homeroom_link_off', { p_staff: p.id }).then(function () { U.after('أُلغي رابط ' + p.name + '.'); }).catch(function (e) { b.disabled = false; U.fail(e); });
      }; });
      box.querySelectorAll('[data-new-link]').forEach(function (b) { b.onclick = function () {
        var p = d.staffById[b.dataset.newLink]; if ('again' in b.dataset && !confirm('إصدار رابط بديل لـ' + p.name + '؟ الرابط السابق يتوقف عن العمل فورًا.')) return;
        b.disabled = true;
        call('homeroom_link_new', { p_staff: p.id }).then(function (k) {
          var link = base() + '?k=' + k, c = box.querySelector('[data-new]'), text = 'السلام عليكم. رابط تسجيل حضور شعبتك في ' + F.CFG.CENTER.name + '، وهو خاص بك فلا ترسله إلى أحد:\n' + link;
          c.innerHTML = '<h3>رابط ' + esc(p.name) + '</h3><p><b>يظهر هنا مرة واحدة فقط.</b> انسخه أو أرسله الآن، وإن ضاع فأصدر بديلًا.</p><div class="hr-link"><input type="text" readonly dir="ltr" value="' + esc(link) + '" aria-label="الرابط السري"><button type="button" class="btn primary">نسخ الرابط</button>' +
            (p.phone ? '<a class="btn" target="_blank" rel="noopener noreferrer" href="https://wa.me/2' + esc(p.phone) + '?text=' + encodeURIComponent(text) + '">فتح في واتساب</a>' : '') + '</div>';
          c.hidden = false; c.querySelector('button').onclick = function () { copy(this, link); }; c.scrollIntoView({ block: 'center' });
          box.querySelectorAll('[data-new-link]').forEach(function (x) { if (x.dataset.newLink === p.id) { x.disabled = false; x.dataset.again = ''; x.textContent = 'رابط بديل'; } });
        }).catch(function (e) { b.disabled = false; U.fail(e); });
      }; });
    });
  }

  F.HR = { open: open };
  F.register('homeroom', function (app) { if (F.S.local) app.innerHTML = '<div class="card empty">تحتاج هذه الصفحة الربط بـ Supabase.</div>'; else open(app, ''); });
  var draw = 0;   // رقم آخر رسم: نتيجة شاشة تُركت لا تُعرض فوق ما بعدها
  F.register('homerooms', function (app) {
    var me = ++draw;
    app.innerHTML = '<div class="page-head"><div><h2>مربو الصفوف</h2><p>اختر المعلم وعلّم صفوفه، فيسجّل حضور طلابها وحدها.</p></div></div><div class="af-say" id="af-say" role="status" hidden></div><div class="af" id="hr-box"><div class="loading">جارٍ التحميل…</div></div>';
    var box = F.el('hr-box'), stage = document.createElement('div');
    if (F.S.local) { box.innerHTML = '<div class="card empty">تحتاج هذه الصفحة الربط بـ Supabase.</div>'; return; }
    adminPage(stage).then(function () {
      if (me !== draw || !box.isConnected) return;
      box.textContent = ''; box.appendChild(stage);
      if (U.next) { U.say.apply(null, U.next); U.next = null; }
    }).catch(function (e) { if (me === draw && box.isConnected) box.innerHTML = '<div class="card empty">' + esc(U.message(e)) + '</div>'; });
  });
})();
