// تعريف حقول ملف الطالب (جدول student_details) في مكان واحد: يستعملها نموذج الطالب وبطاقته وشاشة التقارير وأداة الاستيراد.
// type: text | textarea | select | date | number. req: إلزامي عند إضافة طالب جديد.
(function () {
  var F = FG, LEVELS = ['ممتاز', 'متوسط', 'ضعيف'];
  var LAST = ['لم يتم أي مرحلة', 'KG1', 'KG2', 'أول', 'ثاني', 'ثالث', 'رابع', 'خامس', 'سادس', 'سابع', 'ثامن', 'تاسع', 'عاشر', '11 علمي', '11 أدبي'];
  var GROUPS = [
    { id: 'basic', title: 'بيانات الطالب', fields: [
      { k: 'national_id', label: 'رقم هوية الطالب', req: true, dir: 'ltr' },
      { k: 'birth_date', label: 'تاريخ الميلاد', type: 'date', req: true },
      { k: 'student_phone', label: 'جوال الطالب', dir: 'ltr' },
    ] },
    { id: 'study', title: 'البيانات الدراسية', fields: [
      { k: 'last_grade', label: 'آخر مرحلة اجتازها', type: 'select', options: LAST },
      { k: 'prev_school', label: 'مدرسة العام الماضي' },
      { k: 'quran_parts', label: 'أجزاء القرآن المحفوظة', type: 'number', max: 30 },
      { k: 'quran_level', label: 'مستوى قراءة القرآن', type: 'select', options: LEVELS },
      { k: 'test_level', label: 'نتيجة اختبار المستوى', type: 'select', options: LEVELS },
      { k: 'teams_status', label: 'المتابعة على التيمز', type: 'select', options: ['متابع', 'غير مسجل في التيمز', 'لا يتابع', 'روضة'] },
      { k: 'talents', label: 'المواهب', full: true },
    ] },
    { id: 'guardian', title: 'ولي الأمر والوالدان', fields: [
      { k: 'guardian_name', label: 'اسم ولي الأمر الموجود في مصر', req: true },
      { k: 'guardian_relation', label: 'صلة القرابة', type: 'select', options: ['الأب', 'الأم', 'الأخ', 'الأخت', 'الجد', 'الجدة', 'العم', 'العمة', 'الخال', 'الخالة', 'قريب آخر'], req: true },
      { k: 'guardian_id', label: 'رقم هوية ولي الأمر', dir: 'ltr' },
      { k: 'alt_phone', label: 'جوال بديل', dir: 'ltr' },
      { k: 'whatsapp', label: 'واتساب (إن اختلف عن الجوال)', dir: 'ltr' },
      { k: 'father_status', label: 'وجود الأب', type: 'select', options: ['مصر', 'غزة', 'الخارج', 'شهيد', 'متوفى', 'مفقود'] },
      { k: 'father_job', label: 'وظيفة الأب' },
      { k: 'mother_job', label: 'وظيفة الأم' },
    ] },
    { id: 'family', title: 'الأسرة والسكن', fields: [
      { k: 'left_gaza_date', label: 'تاريخ الخروج من غزة', type: 'date' },
      { k: 'family_count', label: 'عدد أفراد الأسرة في مصر', type: 'number', int: true, max: 40 },
      { k: 'siblings_count', label: 'عدد الأبناء في المركز', type: 'number', int: true, max: 15 },
      { k: 'martyr_relation', label: 'شهيد من الدرجة الأولى (من؟)' },
      { k: 'neighborhood', label: 'المجاورة / الحي' },
      { k: 'address', label: 'العنوان تفصيلي', full: true },
    ] },
    { id: 'health', title: 'الصحة', fields: [
      { k: 'war_injury', label: 'إصابة حرب' },
      { k: 'illness', label: 'مشكلة مرضية' },
      { k: 'disability', label: 'إعاقة أو حالة خاصة' },
      { k: 'family_illness', label: 'مرض في الأسرة' },
    ] },
    { id: 'money', title: 'الوضع المادي', fields: [
      { k: 'financial_status', label: 'الوضع المادي للأسرة', type: 'select', options: ['متيسر', 'متوسط', 'صعب', 'صعب جدا'] },
      { k: 'housing_status', label: 'حالة السكن', type: 'select', options: ['يدفع', 'مكفول', 'ملك'] },
      { k: 'rent', label: 'قيمة الإيجار (جنيه)', type: 'number', max: 1000000 },
      { k: 'sponsorship', label: 'كفالة من مؤسسة', type: 'select', options: ['نعم', 'أحيانا', 'لا'] },
    ] },
    { id: 'other', title: 'أخرى', fields: [
      { k: 'filled_by', label: 'اسم من ملأ البيانات' },
      { k: 'notes', label: 'ملاحظات', type: 'textarea', full: true },
      { k: 'review_notes', label: 'يحتاج مراجعة (امسح النص بعد التصحيح)', type: 'textarea', full: true },
    ] },
  ];
  var FIELDS = GROUPS.reduce(function (a, g) { return a.concat(g.fields); }, []);
  function has(v) { return !!v && v !== 'لا'; }   // «لا» تعني عدم الوجود في حقول الصحة والشهداء

  // تُحمَّل عند الحاجة فقط (البطاقة والتقارير) كي لا تبطئ فتح الموقع
  function load() {
    var d = F.S.data;
    if (F.S.local) d.details = d.details || {};
    if (d.details) return Promise.resolve(d.details);
    if (d.detailsLoading) return d.detailsLoading;
    var map = {};
    function page(from) {
      return F.S.sb.from('student_details').select('*').order('student_id').range(from, from + 999).then(function (r) {
        if (r.error) throw new Error(/PGRST205|42P01/.test(r.error.code || '') ? 'جدول ملف الطالب غير موجود بعد. شغّل supabase/13_student_details.sql' : r.error.message);
        r.data.forEach(function (x) { map[x.student_id] = x; });
        return r.data.length === 1000 ? page(from + 1000) : map;
      });
    }
    return (d.detailsLoading = page(0).then(function (m) { d.details = m; d.detailsLoading = null; return m; }, function (e) { d.detailsLoading = null; throw e; }));
  }
  function of(id) { return (F.S.data.details || {})[id] || {}; }
  function age(iso) {
    if (!iso) return null;
    var p = iso.split('-').map(Number), t = new Date(), a = t.getFullYear() - p[0];
    return t.getMonth() + 1 < p[1] || (t.getMonth() + 1 === p[1] && t.getDate() < p[2]) ? a - 1 : a;
  }
  // قائمة المراجعة: كل مبدئي، وكل طالب عليه ملاحظة لم تُراجع (أيًا كانت حالته)
  function needsReview(s) { return s.status === 'مبدئي' || !!of(s.id).review_notes; }
  F.STU = { needsReview: needsReview, GROUPS: GROUPS, FIELDS: FIELDS, load: load, of: of, age: age, has: has, canView: function () { return F.has('students.file'); } };
})();
