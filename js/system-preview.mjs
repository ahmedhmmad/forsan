const storageKey = 'forsan:system-preview:settings';
const format = 'forsan-integration-preview';
const defaults = { notifications: 'off', notificationType: 'absence', frequency: 'off', scheduleTime: '14:00' };
const labels = {
  notifications: ['الإشعارات', { off: 'متوقفة', on: 'مفعّلة للمعاينة' }],
  notificationType: ['نوع الإشعار', { absence: 'تنبيه الغياب', general: 'إشعار عام' }],
  frequency: ['تكرار النسخ', { off: 'متوقف', daily: 'يومي', weekly: 'أسبوعي' }],
  scheduleTime: ['وقت النسخ في المعاينة'],
};
const byId = (id) => document.getElementById(id);
const status = byId('settings-status');

function parseSettings(value) {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== Object.keys(labels).length) return null;
  for (const [field, [, options]] of Object.entries(labels)) {
    if (typeof value[field] !== 'string' || (options && !Object.hasOwn(options, value[field]))) return null;
  }
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.scheduleTime)) return null;
  return Object.fromEntries(Object.keys(labels).map((field) => [field, value[field]]));
}

function read() {
  return parseSettings(JSON.parse(localStorage.getItem(storageKey) ?? 'null')) ?? defaults;
}

function save(settings) {
  localStorage.setItem(storageKey, JSON.stringify(settings));
}

function showSummary(settings, createdAt) {
  const list = byId('snapshot-summary');
  const entries = Object.entries(labels).map(([field, [label, options]]) => [label, options?.[settings[field]] ?? settings[field]]);
  if (createdAt) entries.unshift(['تاريخ النسخ', new Date(createdAt).toLocaleString('ar')]);
  list.replaceChildren();
  for (const [label, value] of entries) {
    const title = document.createElement('dt');
    const detail = document.createElement('dd');
    title.textContent = label;
    detail.textContent = value;
    list.append(title, detail);
  }
}

function showIntegrations() {
  const form = byId('integration-form');
  for (const [field, value] of Object.entries(read())) form.elements.namedItem(field).value = value;

  function formSettings() {
    return parseSettings(Object.fromEntries(new FormData(form)));
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const settings = formSettings();
    if (!settings) {
      status.textContent = 'راجع القيم المدخلة قبل الحفظ.';
      return;
    }
    save(settings);
    status.textContent = 'تم حفظ الإعدادات التجريبية في المتصفح.';
  });
  byId('integration-test').addEventListener('click', () => {
    if (!form.reportValidity()) return;
    const settings = formSettings();
    if (!settings) return;
    status.textContent = 'نتيجة المحاكاة: الإشعارات ' + labels.notifications[1][settings.notifications] +
      '، والنسخ المجدول ' + labels.frequency[1][settings.frequency] + '.';
  });
}

function showBackup() {
  showSummary(read());
  window.addEventListener('storage', (event) => {
    if (event.key === storageKey) showSummary(read());
  });
  byId('backup-download').addEventListener('click', () => {
    const createdAt = new Date().toISOString();
    const snapshot = { format, version: 1, createdAt, settings: read() };
    const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'forsan-integration-preview-' + createdAt.slice(0, 10) + '.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = 'تم تجهيز ملف النسخة التجريبية للتنزيل.';
  });
}

function showRestore() {
  const form = byId('restore-form');
  const input = byId('restore-file');
  const apply = byId('restore-apply');
  const result = byId('restore-result');
  let pending = null;

  function reset() {
    pending = null;
    apply.disabled = true;
    result.hidden = true;
    status.textContent = '';
  }

  input.addEventListener('change', reset);
  byId('restore-inspect').addEventListener('click', async () => {
    reset();
    if (!input.reportValidity()) return;
    const file = input.files[0];
    if (file.size > 64 * 1024) {
      status.textContent = 'حجم الملف أكبر من حجم نسخة المعاينة.';
      return;
    }
    try {
      const snapshot = JSON.parse(await file.text());
      if (file !== input.files[0]) return;
      const settings = parseSettings(snapshot?.settings);
      if (snapshot?.format !== format || snapshot.version !== 1 || !settings ||
          typeof snapshot.createdAt !== 'string' || !Number.isFinite(Date.parse(snapshot.createdAt))) {
        throw new Error('Invalid preview snapshot');
      }
      pending = settings;
      showSummary(settings, snapshot.createdAt);
      result.hidden = false;
      apply.disabled = false;
      status.textContent = 'الملف صالح. راجع القيم قبل استبدال إعدادات المعاينة الحالية.';
    } catch {
      if (file === input.files[0]) status.textContent = 'تعذّر قراءة الملف كنسخة احتياطية تجريبية صالحة.';
    }
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!pending) return;
    try {
      save(pending);
      pending = null;
      apply.disabled = true;
      status.textContent = 'تمت استعادة إعدادات التكامل والجدولة في هذا المتصفح.';
    } catch {
      status.textContent = 'تعذّر حفظ الإعدادات المستعادة في هذا المتصفح.';
    }
  });
}

const pages = { integrations: showIntegrations, 'backup-preview': showBackup, 'restore-preview': showRestore };
pages[document.body.dataset.preview]();
