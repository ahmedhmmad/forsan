// الدعم النفسي: القوائم كما في نماذج الوحدة، والبحث والإحصاءات (FG.PSY). الجداول في supabase/23_psych_support.sql والمفاتيح مطابقة لقيودها.
// الملفات: psych-data (هذا)، psych (الشاشة وسجلا الاستشارات والمتابعة والإحصائيات)، psych-docs (الجلسات وحصص التوجيه واعتمادها وطباعتها).
(function () {
  var F = FG, P = F.PSY = {};

  P.KINDS = { individual: 'فردية', group: 'جماعية', family: 'أسرية (ولي أمر)', urgent: 'طارئة', followup: 'متابعة' };
  P.SOURCES = { self: 'ذاتي (الطالب)', teacher: 'معلم / رائد فصل', admin: 'إدارة المدرسة', parent: 'ولي أمر', observed: 'رصد سلوكي' };
  P.DOMAINS = { psych: 'نفسي', social: 'اجتماعي', educational: 'تربوي', behavior: 'سلوكي', health: 'صحي' };
  P.PROBLEMS = { psych: 'نفسية', social: 'اجتماعية', educational: 'تربوية', behavior: 'سلوكية', health: 'صحية', other: 'أخرى' };
  P.STATUS = { draft: 'مسودة', review: 'بانتظار الاعتماد', approved: 'معتمد' };

  function between(r, f) { return (!f.from || r.day >= f.from) && (!f.to || r.day <= f.to); }
  // f: { from, to, name, section, kind }. سجل الطالب: section اسم الشعبة المحفوظ في السجل. حصة التوجيه بلا طالب: section معرّف الشعبة، ويُبحث في موضوعها
  P.filter = function (rows, f, studentOf) {
    var words = F.norm(f.name || '').split(' ').filter(Boolean);
    return rows.filter(function (r) {
      var s = r.student_id ? studentOf(r.student_id) : null, text = F.norm(s ? s.name : r.topic);
      return between(r, f) && (!f.kind || (r.kind || r.domain || r.problem || r.status) === f.kind) &&
        (!f.section || (s ? r.section_name === f.section : (r.section_ids || []).indexOf(f.section) > -1)) &&
        words.every(function (w) { return text.indexOf(w) > -1; });
    });
  };
  P.stats = function (data, f) {
    function inRange(list) { return list.filter(function (r) { return between(r, f); }); }
    function tally(list, map, key) { var out = {}; Object.keys(map).forEach(function (k) { out[k] = list.filter(function (r) { return r[key] === k; }).length; }); return out; }
    function approved(list) { return list.filter(function (r) { return r.status === 'approved'; }).length; }
    var c = inRange(data.consultations), s = inRange(data.sessions), g = inRange(data.groups);
    return { consultations: c.length, byKind: tally(c, P.KINDS, 'kind'), bySource: tally(c, P.SOURCES, 'source'),
      followups: inRange(data.followups).length, sessions: s.length, sessionsApproved: approved(s), groups: g.length, groupsApproved: approved(g) };
  };
})();
