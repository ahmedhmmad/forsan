// إعدادات المركز والواجهة. عند الربط بقاعدة بيانات Supabase لاحقًا يُضاف هنا SUPABASE_URL و SUPABASE_ANON_KEY (مفتاح anon فقط).
// بنود الدرجات لا تُعرَّف هنا: تُعدّ من شاشة «إعداد الدرجات» في صفحة الدرجات.
window.APP_CONFIG = {
  SCHOOL_YEAR: '2026/2027',
  // الربط بـ Supabase (مفتاح anon/publishable فقط، لا تضع service_role هنا). اتركهما فارغين للعمل المحلي بلا تسجيل دخول.
  SUPABASE_URL: 'https://nskizhyysrwbrhnhuofu.supabase.co',
  // اسم المستخدم (رقم هوية مثلًا) يتحوّل داخليًا إلى بريد: اسم_المستخدم@LOGIN_DOMAIN. غيّره قبل إنشاء حسابات جديدة فقط، فالحسابات القائمة مرتبطة به.
  LOGIN_DOMAIN: 'ahmedhmmad.github.io',
  SUPABASE_ANON_KEY: 'sb_publishable_JxNNICFNe4SeRN8g7FbQ_A_EQDryUY8',
  DATA_URL: 'data/school.json', // الوضع المحلي فقط
  CENTER: { name: 'مركز فرسان الغد التعليمي', place: 'العاشر من رمضان', shift: 'مسائية', days: 'من السبت إلى الأربعاء' },
  TERMS: ['الفصل الدراسي الأول', 'الفصل الدراسي الثاني'],
  STAGES: ['KG', 'أساسي', 'ثانوي'],
  SUBJECTS: ['اللغة العربية', 'اللغة الإنجليزية', 'التربية الإسلامية', 'الرياضيات', 'التربية الوطنية', 'الدراسات الاجتماعية', 'العلوم العامة', 'التكنولوجيا'],
};
