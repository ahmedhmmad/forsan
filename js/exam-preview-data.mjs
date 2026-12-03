const sections = [
  { id: '7a', grade: 'السابع', name: 'السابع (أ)' },
  { id: '7b', grade: 'السابع', name: 'السابع (ب)' },
  { id: '8a', grade: 'الثامن', name: 'الثامن (أ)' },
];
const subjects = ['الرياضيات', 'اللغة العربية', 'العلوم'];
const terms = ['الفصل الأول', 'الفصل الثاني'];
const students = ['طالب تجريبي ١', 'طالب تجريبي ٢', 'طالب تجريبي ٣'];
const assignments = [
  { section: '7a', subject: 'الرياضيات', term: 'الفصل الأول' },
  { section: '7b', subject: 'العلوم', term: 'الفصل الأول' },
];
const storagePrefix = 'forsan:exam-preview:v1:';

function readScope(key) {
  const stored = localStorage.getItem(storagePrefix + key);
  const saved = JSON.parse(stored ?? '{}');
  const [section, subject, term] = JSON.parse(key);
  return {
    active: stored !== null || assignments.some((item) => item.section === section && item.subject === subject && item.term === term),
    plan: saved.plan ?? defaultPlan(),
    scores: new Map((saved.scores ?? sampleScores(section, subject, term)).map(([student, marks]) => [student, new Map(marks)])),
  };
}

function saveScope(key, plan, scores) {
  localStorage.setItem(storagePrefix + key, JSON.stringify({
    plan,
    scores: [...scores].map(([student, marks]) => [student, [...marks]]),
  }));
}

function defaultPlan() {
  return [
    { id: 1, name: 'اختبار الشهر الأول', max: 10 },
    { id: 2, name: 'اختبار منتصف الفصل', max: 20 },
    { id: 3, name: 'اختبار الشهر الثاني', max: 20 },
    { id: 4, name: 'اختبار نهاية الفصل', max: 50 },
  ];
}
const demoScores = {
  '7a': [
    [9, 18, 17, 46],
    [8, 16, 15, 41],
    [7, 14],
  ],
  '7b': [[8, 17], [], [9]],
};

function sampleScores(section, subject, term) {
  if (!assignments.some((item) => item.section === section && item.subject === subject && item.term === term)) return [];
  return students.map((name, index) => [name, (demoScores[section]?.[index] ?? []).map((mark, item) => [item + 1, mark])]);
}

function scopeKey(section, subject, term) {
  return JSON.stringify([section, subject, term]);
}

export { assignments, sections, subjects, terms, students, storagePrefix, readScope, saveScope, scopeKey };
