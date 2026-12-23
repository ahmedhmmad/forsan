// مربو الفصول (supabase/19_homeroom.sql): صفحة تسجيل حضور الشعبة لليوم أو ليوم سابق، وتبويب إدارتهم في شاشة «الطلاب».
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

  // ---------- تبويب «مربو الفصول» (المدير العام) ----------
  function adminTab(box) {
    var d = F.S.data;
    return call('homeroom_admin', {}).catch(function (e) { throw new Error(message(e)); }).then(function (rows) {
      var staff = d.staff.filter(function (p) { return p.status === 'نشط'; }).sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });
      box.innerHTML = '<div class="card"><h3>الطريقة الأولى: رابط مع تسجيل الدخول</h3><p>رابط واحد لكل المربين. يدخل المربي بحسابه فتفتح شعبته مباشرة، ويسجّل حضور اليوم أو أي يوم سابق.</p>' +
          '<div class="hr-link"><input type="text" readonly dir="ltr" value="' + esc(base()) + '" aria-label="رابط المربين"><button type="button" class="btn primary" data-copy>نسخ الرابط</button></div>' +
          '<p class="save-state">يلزم كل مربٍّ حساب مفعّل مربوط بسجله من شاشة <a href="#/users">المستخدمون</a>، وإسناد شعبته إليه أدناه.</p></div>' +
        '<div class="card"><h3>الطريقة الثانية: رابط سري بلا كلمة مرور</h3><p>رابط خاص بكل مربٍّ، لا يعمل حتى تصدره من الجدول. كل من يصله الرابط يرى أسماء طلاب الشعبة ويغيّر حضورها، فأرسله إلى صاحبه وحده، وألغه إن تسرّب.</p></div>' +
        '<div class="card" data-new hidden></div>' +
        U.table(['الشعبة', 'مربي الفصل', 'الحساب', 'حضور اليوم', 'الرابط السري'], rows.map(function (r) {
          var sec = d.secById[r.section_id] || { name: r.section_id }, p = d.staffById[r.staff_id], on = p && p.status === 'نشط';
          return ['<b>' + esc(sec.name) + '</b>', '<select data-assign="' + esc(r.section_id) + '" aria-label="مربي ' + esc(sec.name) + '">' + U.opt('', '— غير مسند —', r.staff_id) + (p && !on ? U.opt(p.id, p.name + ' (غير نشط)', p.id) : '') + staff.map(function (s) { return U.opt(s.id, s.name, r.staff_id); }).join('') + '</select>' + (!p && sec.homeroom ? '<br><small>في السجل: ' + esc(sec.homeroom) + '</small>' : ''),
            !p ? '' : r.has_account ? '<span class="tag green">جاهز</span>' : '<span class="tag amber">بلا حساب</span>',
            r.recorded_by == null ? '<span class="tag amber">لم يُسجَّل</span>' : '<span class="tag green">سُجّل</span> <small>' + esc(r.recorded_by) + '</small>',
            !on ? '' : (r.link_at ? '<small>' + (r.last_used ? 'آخر استعمال ' + F.fmtDate(U.dayOf(r.last_used)) : 'لم يُستعمل بعد') + '</small> ' : '') + '<span class="af-acts"><button type="button" class="btn sm" data-new-link="' + esc(p.id) + '"' + (r.link_at ? ' data-again' : '') + '>' + (r.link_at ? 'رابط بديل' : 'إصدار رابط') + '</button>' + (r.link_at ? '<button type="button" class="btn sm danger" data-off="' + esc(p.id) + '">إلغاء الرابط</button>' : '') + '</span>'];
        }));
      function copy(btn, text) {
        var inp = btn.parentNode.querySelector('input');
        (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { btn.textContent = 'نُسخ'; }, function () { inp.focus(); inp.select(); btn.textContent = 'انسخ النص المحدد'; });
      }
      box.querySelector('[data-copy]').onclick = function () { copy(this, base()); };
      box.querySelectorAll('[data-assign]').forEach(function (s) {
        var old = s.value;
        s.onchange = function () {
          var sec = d.secById[s.dataset.assign], p = d.staffById[s.value];
          if (!confirm(p ? 'إسناد «' + sec.name + '» إلى ' + p.name + '؟' : 'إلغاء إسناد «' + sec.name + '»؟ لن يستطيع المربي الحالي تسجيل حضورها.')) { s.value = old; return; }
          s.disabled = true;
          call('homeroom_assign', { p_section: sec.id, p_staff: s.value }).then(function () {
            sec.homeroomStaffId = s.value || null; sec.homeroom = p ? p.name : '';
            d.staff.forEach(function (x) { if (x.homeroomSectionId === sec.id && x !== p) { var o = d.sections.find(function (c) { return c.homeroomStaffId === x.id; }); x.homeroomSectionId = o ? o.id : null; } });
            if (p) p.homeroomSectionId = sec.id;
            U.after(p ? 'أُسندت «' + sec.name + '» إلى ' + p.name + '.' : 'أُلغي إسناد «' + sec.name + '».');
          }).catch(function (e) { s.disabled = false; s.value = old; U.fail(e); });
        };
      });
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

  F.HR = { open: open, adminTab: adminTab };
  F.register('homeroom', function (app) { if (F.S.local) app.innerHTML = '<div class="card empty">تحتاج هذه الصفحة الربط بـ Supabase.</div>'; else open(app, ''); });
})();
