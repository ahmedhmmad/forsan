export const periods = [
  {
    name: 'الفترة الأولى · توجيهي صباحي',
    start: '09:00',
    end: '13:30',
    lessonCount: 4,
    slots: [
      { name: 'الحصة الأولى', start: '09:00', end: '10:00' },
      { name: 'الحصة الثانية', start: '10:00', end: '11:10' },
      { name: 'الاستراحة', start: '11:10', end: '11:20', isBreak: true },
      { name: 'الحصة الثالثة', start: '11:20', end: '12:30' },
      { name: 'الحصة الرابعة', start: '12:30', end: '13:30' },
    ],
  },
  {
    name: 'الفترة الثانية',
    start: '13:25',
    end: '17:10',
    lessonCount: 5,
    slots: null,
  },
];

export function bellTimes(period) {
  if (!period.slots?.length) return [];
  return [
    ...period.slots.map((slot) => ({
      time: slot.start,
      kind: slot.isBreak ? 'break' : 'lesson',
      label: slot.isBreak ? 'بداية الاستراحة' : `بداية ${slot.name}`,
    })),
    { time: period.end, kind: 'lesson', label: 'نهاية الفترة' },
  ];
}

