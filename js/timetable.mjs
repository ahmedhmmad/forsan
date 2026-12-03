import { bellTimes, periods } from './periods.mjs';

const schedule = document.querySelector('#schedule');
const showBells = document.body.dataset.view === 'bells';
const bellRows = [];

function add(parent, tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  parent.append(element);
  return element;
}

function addTime(parent, time) {
  const element = add(parent, 'time', time);
  element.dateTime = time;
  element.dir = 'ltr';
}

function renderPeriod(period, index) {
  const section = add(schedule, 'section', undefined, 'period');
  const heading = add(section, 'h2', period.name);
  heading.id = `period-${index + 1}`;
  section.setAttribute('aria-labelledby', heading.id);

  const summary = add(section, 'p', undefined, 'summary');
  const range = add(summary, 'bdi');
  range.dir = 'ltr';
  addTime(range, period.start);
  range.append('–');
  addTime(range, period.end);
  add(summary, 'span', `${period.lessonCount} حصص`);

  if (!period.slots?.length) {
    add(section, 'p', 'مواعيد الحصص والاستراحة بانتظار التحديد.', 'pending');
    return;
  }

  const table = add(section, 'table');
  table.setAttribute('aria-labelledby', heading.id);
  const columns = showBells ? ['الوقت', 'الحدث'] : ['البند', 'البداية', 'النهاية'];
  const header = add(add(table, 'thead'), 'tr');
  for (const column of columns) add(header, 'th', column).scope = 'col';

  const rows = add(table, 'tbody');
  if (showBells) {
    for (const bell of bellTimes(period)) {
      const row = add(rows, 'tr');
      bellRows.push({ ...bell, row });
      addTime(add(row, 'td'), bell.time);
      add(row, 'td', bell.label);
    }
    return;
  }

  for (const slot of period.slots) {
    const row = add(rows, 'tr', undefined, slot.isBreak ? 'break' : undefined);
    add(row, 'th', slot.name).scope = 'row';
    addTime(add(row, 'td'), slot.start);
    addTime(add(row, 'td'), slot.end);
  }
}

periods.forEach(renderPeriod);
const overlapStart = periods.map((period) => period.start).sort().at(-1);
const overlapEnd = periods.map((period) => period.end).sort()[0];

if (overlapStart < overlapEnd) {
  const note = add(schedule, 'p', undefined, 'notice');
  note.append('تتداخل الفترتان من ');
  addTime(note, overlapStart);
  note.append(' إلى ');
  addTime(note, overlapEnd);
  note.append('. راجع القاعات والمعلمين المشتركين عند توزيع الحصص.');
}


if (showBells) {
  const toggle = document.querySelector('#bell-toggle');
  const test = document.querySelector('#bell-test');
  const status = document.querySelector('#bell-status');
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const schoolDays = new Set(['Sat', 'Sun', 'Mon', 'Tue', 'Wed']);
  let audio;
  let enabled = false;
  let lastTick = Date.now() / 1000;
  let lastMinute;

  async function prepareAudio() {
    try {
      audio ??= new AudioContext();
      await audio.resume();
      status.textContent = '';
      return true;
    } catch {
      status.textContent = 'تعذر تشغيل الصوت في هذا المتصفح.';
      return false;
    }
  }

  function ring(kind) {
    if (audio?.state !== 'running') return;
    const notes = kind === 'break' ? [440, 554, 659] : [659, 523];
    for (const [index, frequency] of notes.entries()) {
      const oscillator = audio.createOscillator();
      const volume = audio.createGain();
      const start = audio.currentTime + index * 0.23;
      oscillator.frequency.value = frequency;
      volume.gain.setValueAtTime(0.1, start);
      volume.gain.exponentialRampToValueAtTime(0.001, start + 0.33);
      oscillator.connect(volume).connect(audio.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.34);
    }
  }

  function tick() {
    const now = new Date();
    const epoch = now.getTime() / 1000;
    const { weekday, hour, minute, second } = Object.fromEntries(
      clock.formatToParts(now).map(({ type, value }) => [type, value]),
    );
    const time = hour + ':' + minute;
    const schoolDay = schoolDays.has(weekday);
    const boundary = epoch - Number(second) - now.getMilliseconds() / 1000;

    // صوت واحد لكل موعد فعلي، مع تجاهل المواعيد التي فاتت أثناء تعليق الصفحة.
    if (enabled && schoolDay && boundary > lastTick && epoch - boundary < 5) {
      const due = bellRows.find((bell) => bell.time === time);
      if (due) ring(due.kind);
    }
    lastTick = epoch;

    const currentMinute = weekday + time;
    if (currentMinute === lastMinute) return;
    lastMinute = currentMinute;
    for (const bell of bellRows) {
      if (schoolDay && bell.time === time) bell.row.setAttribute('aria-current', 'time');
      else bell.row.removeAttribute('aria-current');
    }
  }

  toggle.addEventListener('click', async () => {
    toggle.disabled = true;
    enabled = enabled ? false : await prepareAudio();
    lastTick = Date.now() / 1000;
    toggle.setAttribute('aria-pressed', String(enabled));
    toggle.textContent = enabled ? 'إيقاف الأجراس' : 'تفعيل الأجراس';
    toggle.disabled = false;
  });
  test.addEventListener('click', async () => {
    if (await prepareAudio()) ring('lesson');
  });

  tick();
  setInterval(tick, 500);
}
