const date = document.querySelector('#home-date');
const updated = document.querySelector('#home-updated');
const dayFormat = new Intl.DateTimeFormat('ar-EG', { dateStyle: 'full', timeZone: 'Africa/Cairo' });
const clockFormat = new Intl.DateTimeFormat('ar-EG', { hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' });

function refresh() {
  const now = new Date();
  date.dateTime = now.toISOString();
  date.textContent = dayFormat.format(now);
  updated.textContent = 'آخر تحديث للعرض ' + clockFormat.format(now);
}

document.querySelector('#home-refresh').addEventListener('click', refresh);
refresh();
