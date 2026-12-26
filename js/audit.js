// تبويب «سجل التعديلات» في الإعدادات (المدير العام فقط): من فعل ماذا ومتى. البيانات من supabase/26_audit_log.sql.
(function () {
  var F = FG;
  var ACTIONS = { insert: 'إضافة', update: 'تعديل', delete: 'حذف', restore: 'استعادة نسخة' };
  // أعمدة القاعدة بالعربية؛ ما ليس هنا يظهر باسمه
  var FIELDS = {
    name: 'الاسم', full_name: 'الاسم الكامل', email: 'اسم المستخدم', role: 'المجموعة', extra_roles: 'أدوار إضافية', perms: 'الصلاحيات', perm_on: 'صلاحيات مضافة', perm_off: 'صلاحيات معطّلة',
    must_change_password: 'يلزمه تغيير كلمة المرور', gender: 'الجنس', phone: 'الهاتف', status: 'الحالة', section_id: 'الشعبة', section_ids: 'الشعب', section_name: 'الشعبة', section_names: 'الشعب', section_inferred: 'الشعبة مستنتجة',
    category: 'الفئة', is_teacher: 'معلم', job: 'الوظيفة', specialty: 'التخصص', subject: 'المادة', qualification: 'المؤهل', start_date: 'تاريخ البدء', end_date: 'تاريخ الانتهاء', homeroom: 'مربي الفصل', homeroom_staff_id: 'مربي الفصل', homeroom_section_id: 'شعبة المربي',
    stage: 'المرحلة', level: 'المستوى', track: 'المسار', sort: 'الترتيب', planned_total: 'العدد المخطط', planned_male: 'المخطط (ذكور)', planned_female: 'المخطط (إناث)',
    national_id: 'رقم الهوية', birth_date: 'تاريخ الميلاد', address: 'العنوان', whatsapp: 'واتساب', notes: 'ملاحظات', note: 'ملاحظة', reason: 'السبب', score: 'الدرجة', max_score: 'الدرجة العظمى', term: 'الفصل الدراسي', year: 'العام الدراسي',
    day: 'اليوم', from_day: 'من يوم', to_day: 'إلى يوم', kind: 'النوع', arrive_time: 'وقت الوصول', leave_time: 'وقت المغادرة', periods: 'الحصص', violation: 'المخالفة', action: 'الإجراء', recorded_by: 'سجّله', decided_by: 'بتّ فيه', decided_at: 'وقت البتّ', decision_note: 'سبب الرفض',
    title: 'العنوان', body: 'النص', names: 'الأسماء', student_ids: 'الطلاب', error: 'الخطأ', sent_at: 'وقت الإرسال', delivered_at: 'وقت التسليم', batch_id: 'الدفعة', external_id: 'معرّف الرسالة', key: 'المفتاح', fixed: 'قالب ثابت', builtin: 'مجموعة أساسية',
    data: 'حقول النموذج', issued_on: 'تاريخ الإصدار', status_date: 'تاريخ الحالة', effect_at: 'وقت تنفيذ القرار', voided_at: 'وقت إبطال القرار', leave_id: 'سجل الفصل',
    visit_date: 'تاريخ الزيارة', class_section: 'الشعبة', period: 'الحصة', lesson_title: 'عنوان الدرس', visit_number: 'رقم الزيارة', strengths: 'نقاط القوة', development: 'جوانب التطوير', recommendations: 'التوصيات', supervisor_name: 'المشرف', principal_name: 'المدير',
    approved_by: 'اعتمده', approved_at: 'وقت الاعتماد', published_at: 'وقت الإظهار', published_by: 'أظهرها', ratings: 'التقييمات', approver_notes: 'ملاحظات المعتمِد', visible: 'ظاهر', field: 'المجال', show_totals: 'إظهار المجموع', show_items: 'إظهار البنود', show_notes: 'إظهار الملاحظات', show_approver_notes: 'إظهار ملاحظات المعتمِد',
    label: 'اسم الأسرة', family_id: 'الأسرة', link_off: 'الرابط ملغى',
    student_phone: 'هاتف الطالب', last_grade: 'آخر صف', prev_school: 'المدرسة السابقة', quran_parts: 'أجزاء القرآن', quran_level: 'مستوى القرآن', test_level: 'مستوى الاختبار', teams_status: 'حالة Teams', talents: 'المواهب', guardian_name: 'ولي الأمر', guardian_relation: 'صلة القرابة', guardian_id: 'هوية ولي الأمر', alt_phone: 'هاتف بديل',
    father_status: 'حالة الأب', father_job: 'عمل الأب', mother_job: 'عمل الأم', left_gaza_date: 'تاريخ مغادرة غزة', family_count: 'أفراد الأسرة', siblings_count: 'عدد الإخوة', martyr_relation: 'صلة الشهيد', neighborhood: 'الحي', war_injury: 'إصابة حرب', illness: 'مرض', disability: 'إعاقة', family_illness: 'أمراض الأسرة', financial_status: 'الوضع المادي', housing_status: 'السكن', rent: 'الإيجار', sponsorship: 'الكفالة', filled_by: 'عبّأه', review_notes: 'ملاحظات المراجعة',
    housing_rent: 'إيجار السكن', prev_work_gaza: 'العمل السابق في غزة', prev_work_egypt: 'العمل السابق في مصر', experience_years: 'سنوات الخبرة', prev_grades: 'الصفوف السابقة', committee: 'اللجنة', marital_status: 'الحالة الاجتماعية', children_count: 'عدد الأبناء', supports_family: 'يعيل أسرة', health_condition: 'الحالة الصحية', martyr_in_family: 'شهيد في الأسرة', feedback: 'ملاحظات العامل', staff_id: 'سجل العامل'
  };
  var VALUES = { present: 'حاضر', absent: 'غائب', excused: 'بعذر', leave: 'إجازة', suspension: 'فصل مؤقت', late: 'تأخير', exit: 'مغادرة', violation: 'مخالفة', warning: 'إنذار',
    pending: 'بانتظار', approved: 'معتمد', rejected: 'مرفوض', cancelled: 'ملغى', edit: 'قيد الإعداد', draft: 'مسودة', review: 'للاعتماد', published: 'ظاهر للمعلم', days: 'أيام', periods: 'حصص',
    queued: 'في الانتظار', sending: 'قيد الإرسال', sent: 'أُرسلت', delivered: 'وصلت', read: 'قُرئت', failed: 'فشلت', nophone: 'بلا هاتف', opened: 'فُتحت في واتساب' };
  // تظهر في عمود «على من» أو لا تفيد القارئ
  var HIDE = ['id', 'created_at', 'updated_at', 'updated_by', 'created_by', 'student_id', 'staff_id', 'item_id'];

  function label(t) { return (F.TABLE_LABELS || {})[t] || t; }

  function show(key, v, sections) {
    if (v === null || v === undefined || v === '') return '—';
    if (typeof v === 'boolean') return v ? 'نعم' : 'لا';
    if (key === 'section_id' || key === 'homeroom_section_id') return sections[v] || String(v);
    if (key === 'section_ids' && Array.isArray(v)) return v.map(function (x) { return sections[x] || x; }).join('، ');
    if ((key === 'status' || key === 'kind') && VALUES[v]) return VALUES[v];
    if (Array.isArray(v) && v.every(function (x) { return typeof x !== 'object'; })) return v.length ? v.join('، ') : '—';
    return typeof v === 'object' ? JSON.stringify(v) : String(v);
  }

  // التغييرات في سطر واحد: from فارغ في الإضافة، و to فارغ في الحذف
  function changes(row, sections) {
    if (row.action === 'restore') {
      return (row.new_data || []).filter(function (t) { return t.added || t.changed; }).map(function (t) {
        return { label: label(t.table), from: '', to: 'أُضيف ' + t.added + ' وعُدّل ' + t.changed };
      });
    }
    var o = row.old_data || {}, n = row.new_data || {}, keys = Object.keys(row.action === 'delete' ? o : n);
    return keys.filter(function (k) {
      // ربط الحساب بسجل عامل تغيير بذاته، لا تعريف بصاحب السطر
      if (HIDE.indexOf(k) > -1 && !(k === 'staff_id' && row.table_name === 'profiles')) return false;
      if (row.action === 'update') return true;
      var v = row.action === 'delete' ? o[k] : n[k];   // الإضافة والحذف: القيم غير الفارغة وحدها
      return !(v === null || v === '' || (Array.isArray(v) && !v.length));
    }).map(function (k) {
      var name = FIELDS[k] || k;
      if (row.table_name === 'grades' && k === 'score') name = [(row.row_key || {}).subject || n.subject || o.subject, row.item].filter(Boolean).join(' / ') || name;
      return { label: name, from: row.action === 'insert' ? '' : show(k, o[k], sections), to: row.action === 'delete' ? '' : show(k, n[k], sections) };
    });
  }

  function when(iso) { return new Date(iso).toLocaleString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }

  function details(row, sections) {
    var esc = F.esc;
    if (String(row.table_name).indexOf('psych_') === 0) return '<span class="save-state">المحتوى سري ولا يُسجَّل</span>';
    var list = changes(row, sections);
    if (!list.length) return '—';
    return '<details><summary>' + esc(list.map(function (c) { return c.label; }).slice(0, 3).join('، ') + (list.length > 3 ? '…' : '')) + '</summary><ul class="au-ch">' + list.map(function (c) {
      return '<li><b>' + esc(c.label) + ':</b> ' + (c.from && c.to ? '<span>' + esc(c.from) + '</span> ← <span>' + esc(c.to) + '</span>' : '<span>' + esc(c.from || c.to) + '</span>') + '</li>';
    }).join('') + '</ul></details>';
  }

  function tr(row, sections) {
    var esc = F.esc, role = (F.ROLES || {})[row.actor_role] || '';
    var who = row.who || sections[(row.row_key || {}).section_id] || '—';
    var kind = row.who_kind === 'student' ? 'طالب: ' : row.who_kind === 'staff' ? 'عامل: ' : '';
    return '<tr><td><span class="num">' + esc(when(row.at)) + '</span></td><td>' + esc(row.actor_name) + (role ? '<br><small>' + esc(role) + '</small>' : '') + '</td><td>' + esc(ACTIONS[row.action] || row.action) + '</td><td>' +
      esc(row.table_name ? label(row.table_name) : 'النسخة الاحتياطية') + '</td><td>' + esc(who === '—' ? who : kind + who) + '</td><td>' + details(row, sections) + '</td></tr>';
  }

  function options(select, list, text) {
    var v = select.value;
    select.innerHTML = '<option value="">الكل</option>' + list.map(function (x) { return '<option value="' + F.esc(x) + '">' + F.esc(text(x)) + '</option>'; }).join('');
    select.value = v;
  }

  function open(box) {
    box.innerHTML = '<div class="filters"><label class="field"><span>المستخدم</span><select data-actor><option value="">الكل</option></select></label>' +
      '<label class="field"><span>القسم</span><select data-table><option value="">الكل</option></select></label>' +
      '<label class="field"><span>من</span><input type="date" data-from></label><label class="field"><span>إلى</span><input type="date" data-to></label>' +
      '<button type="button" class="btn" data-reload>تحديث</button></div>' +
      '<div data-list></div><p><button type="button" class="btn" data-more hidden>المزيد</button></p>';
    var el = function (n) { return box.querySelector('[data-' + n + ']'); };
    var actor = el('actor'), table = el('table'), from = el('from'), to = el('to'), list = el('list'), more = el('more');
    var rows = [], sections = {}, turn = 0;

    function load(next) {
      var me = ++turn;
      if (!next) { rows = []; list.innerHTML = '<div class="loading">جارٍ التحميل…</div>'; more.hidden = true; }
      more.disabled = true;
      F.sb.rpc('audit_list', { p_actor: actor.value || null, p_table: table.value || null, p_from: from.value || null, p_to: to.value || null,
        p_before: next ? rows[rows.length - 1].id : null }).then(function (r) {
        if (me !== turn) return;   // رد طلب قديم
        if (r.error) throw r.error;
        var d = r.data;
        rows = rows.concat(d.rows); sections = d.sections || {};
        options(actor, d.actors, String);
        options(table, d.tables, label);
        list.innerHTML = rows.length ? '<div class="table-wrap"><table class="t au-t"><thead><tr><th>الوقت</th><th>المستخدم</th><th>العملية</th><th>القسم</th><th>على من</th><th>التغيير</th></tr></thead><tbody>' +
          rows.map(function (x) { return tr(x, sections); }).join('') + '</tbody></table></div>' : '<div class="card empty">لا توجد عمليات</div>';
        more.hidden = !d.more; more.disabled = false;
      }).catch(function (e) {
        if (me !== turn) return;
        var m = (e && e.message) || String(e);
        if (/audit_list/.test(m) && /find|exist/.test(m)) m = 'شغّل الملف supabase/26_audit_log.sql أولًا';
        var note = '<div class="card empty">تعذّر تحميل السجل: ' + F.esc(m) + '</div>';
        // فشل «المزيد» يُبقي المعروض
        if (next) { alert(note.replace(/<[^>]+>/g, '')); more.disabled = false; } else list.innerHTML = note;
      });
    }
    actor.onchange = table.onchange = from.onchange = to.onchange = el('reload').onclick = function () { load(false); };
    more.onclick = function () { load(true); };
    load(false);
  }

  F.AUDIT = { open: open, changes: changes };
})();
