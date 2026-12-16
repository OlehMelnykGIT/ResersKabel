/**
 * Статус «Зараз працюємо» / «Відповімо о 08:00» за графіком, у часовому поясі Києва.
 * Чистий модуль: рахується в браузері (src/scripts/work-status.ts) і перевіряється юніт-тестом.
 */
export interface Schedule {
  /** Робочі дні: 1 = пн … 7 = нд */
  days: number[];
  /** «08:00» */
  from: string;
  /** «20:00» */
  to: string;
}

export type WorkStatus =
  { open: true } | { open: false; time: string; when: 'today' | 'tomorrow' | 'weekday'; weekday: number };

export const DAYS_BY_KEY: Record<string, number[]> = {
  'mo-su': [1, 2, 3, 4, 5, 6, 7],
  'mo-fr': [1, 2, 3, 4, 5],
  'mo-sa': [1, 2, 3, 4, 5, 6],
};

const WEEKDAY: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h! * 60 + m!;
};

/** День тижня й хвилини від півночі за Києвом. */
export function kyivNow(now: Date): { day: number; min: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Kyiv',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return { day: WEEKDAY[get('weekday')] ?? 1, min: Number(get('hour')) * 60 + Number(get('minute')) };
}

export function workStatus(now: Date, s: Schedule): WorkStatus {
  const { day, min } = kyivNow(now);
  const from = toMin(s.from);
  const to = toMin(s.to);
  const works = (d: number) => s.days.includes(d);
  if (works(day) && min >= from && min < to) return { open: true };
  if (works(day) && min < from) return { open: false, time: s.from, when: 'today', weekday: day };
  for (let i = 1; i <= 7; i++) {
    const d = ((day - 1 + i) % 7) + 1;
    if (works(d)) return { open: false, time: s.from, when: i === 1 ? 'tomorrow' : 'weekday', weekday: d };
  }
  return { open: false, time: s.from, when: 'weekday', weekday: day };
}
