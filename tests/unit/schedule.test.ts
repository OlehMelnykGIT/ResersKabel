import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workStatus } from '../../src/lib/schedule.ts';

const everyDay = { days: [1, 2, 3, 4, 5, 6, 7], from: '08:00', to: '20:00' };
const weekdays = { days: [1, 2, 3, 4, 5], from: '08:00', to: '20:00' };
// Київ узимку UTC+2, улітку UTC+3
const kyiv = (iso: string) => new Date(iso);

test('усередині графіка — працюємо', () => {
  assert.deepEqual(workStatus(kyiv('2026-12-16T10:00:00+02:00'), everyDay), { open: true });
  assert.deepEqual(workStatus(kyiv('2026-12-16T19:59:00+02:00'), everyDay), { open: true });
});

test('до початку — «сьогодні о 08:00», після кінця — «завтра»', () => {
  assert.deepEqual(workStatus(kyiv('2026-12-16T07:30:00+02:00'), everyDay), {
    open: false,
    time: '08:00',
    when: 'today',
    weekday: 3,
  });
  assert.equal(
    (workStatus(kyiv('2026-12-16T20:00:00+02:00'), everyDay) as { when: string }).when,
    'tomorrow',
  );
});

test('часовий пояс Києва, а не пристрою (літо, UTC+3)', () => {
  // 05:30 UTC = 08:30 за Києвом улітку
  assert.deepEqual(workStatus(new Date('2026-07-15T05:30:00Z'), everyDay), { open: true });
  // 04:30 UTC = 07:30 за Києвом — ще ні
  assert.equal(workStatus(new Date('2026-07-15T04:30:00Z'), everyDay).open, false);
});

test('пн–пт: у суботу — «у понеділок о 08:00»', () => {
  // 19.12.2026 — субота
  assert.deepEqual(workStatus(kyiv('2026-12-19T12:00:00+02:00'), weekdays), {
    open: false,
    time: '08:00',
    when: 'weekday',
    weekday: 1,
  });
  // п'ятниця ввечері → понеділок
  assert.equal((workStatus(kyiv('2026-12-18T21:00:00+02:00'), weekdays) as { weekday: number }).weekday, 1);
  // неділя ввечері → завтра
  assert.equal(
    (workStatus(kyiv('2026-12-20T21:00:00+02:00'), weekdays) as { when: string }).when,
    'tomorrow',
  );
});
