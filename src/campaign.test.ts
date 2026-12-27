import { expect, it } from 'vitest';
import { deadlines, remaining, summary, todayInDallas } from './campaign';
import type { DayEntry } from './types';

it('uses Central midnight across daylight saving time', () => {
  expect(deadlines.map((m) => new Date(m.end).toISOString())).toEqual([
    '2027-03-01T06:00:00.000Z',
    '2027-04-18T05:00:00.000Z',
    '2027-06-22T05:00:00.000Z',
  ]);
  for (const m of deadlines) {
    expect(todayInDallas(m.end)).toBe(m.date);
    expect(remaining(m.end, m.end - 1)).toEqual(['00', '00', '00', '01']);
    expect(remaining(m.end, m.end + 1)).toEqual(['00', '00', '00', '00']);
  }
});
const row = { date: '01/05', calories: 2000, protein: 175, sleep: 8, weight: 175 } as DayEntry;
it('isolates campaigns and awards each objective once', () => {
  const today = '2027-01-05';
  expect(summary([row], today, {}).xp).toBe(0);
  const current = { ...row, isoDate: today };
  expect(summary([current, current], today, { [today]: { lift: true } }).xp).toBe(50);
  expect(summary([current], '2027-01-13', {}).avg).toBeNull();
  expect(summary([{ ...current, calories: 1200 }], today, {}).hits).toBe(0);
});
it('requires two sufficiently sampled weeks and advances milestones', () => {
  const rows = Array.from({ length: 14 }, (_, i) => ({
    ...row,
    weight: i < 7 ? 175 : 174,
    isoDate: '2027-01-' + String(i + 5).padStart(2, '0'),
  }));
  expect(summary(rows, '2027-01-18', {}).delta).toBe(-1);
  expect(summary(rows, '2027-01-12', {}).projection).toBeNull();
  expect(summary(rows, '2027-03-01', {}).next?.date).toBe('2027-04-18');
  expect(summary(rows, '2027-06-22', {}).next).toBeUndefined();
});
