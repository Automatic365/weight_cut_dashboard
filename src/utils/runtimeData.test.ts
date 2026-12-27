import { it, expect, vi, afterEach } from 'vitest';
import { parseSource, readJournal, mergeRows, fetchLog, source } from './runtimeData';
import { summary } from '../campaign';
const date = '2027-01-05';
const block =
  '## ' + date + '\nApp Parse Block\nWeight: 170\nCalories: 2500\nProtein: 136g\nSleep: 7h 30m\n';
const raw = block.replace(
  'App Parse Block',
  'Unadjusted Totals\nCalories: 2000\nProtein: 170g\nStrength completed: yes\nApp Parse Block',
);
afterEach(() => vi.unstubAllGlobals());
it('reads the original markdown in one request without credentials', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(raw));
  vi.stubGlobal('fetch', fetch);
  const rows = await fetchLog(new AbortController().signal);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith(source, expect.objectContaining({ credentials: 'omit' }));
  expect(rows[0]).toMatchObject({ calories: 2000, protein: 170, lift: true, weight: 170, sleep: 7.5 });
  expect(summary(rows, date, {}).xp).toBe(50);
});
it('does not use adjusted macros as actual intake', () => {
  const rows = parseSource(block);
  expect(rows[0]).toMatchObject({ adjustedCalories: 2500, adjustedProtein: 136, protein: null });
  expect(summary(rows, date, {}).logged).toBe(0);
});
it('keeps new remote fields beside local corrections and deduplicates dates', () => {
  const rows = mergeRows([...parseSource(block), ...parseSource(raw)], { [date]: { weight: 174 } }, []);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ weight: 174, protein: 170 });
});
it('rejects invalid dates, error pages and malformed backups', () => {
  expect(() => parseSource('## 2027-02-30')).toThrow();
  expect(() => parseSource('<html>')).toThrow();
  for (const value of [
    { sleep: 25 },
    { calories: -1 },
    { weight: 'NaN' },
    { activity: 'no' },
    { bogus: true },
  ]) {
    expect(() => readJournal(JSON.stringify({ [date]: value }))).toThrow();
  }
});
it('handles HTTP failures without returning empty history', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 404 })));
  await expect(fetchLog(new AbortController().signal)).rejects.toThrow('404');
});
it('restores edits without awarding XP twice', () => {
  const backup = readJournal(JSON.stringify({ [date]: { calories: 2000, protein: 180, lift: true } }));
  const rows = mergeRows([], backup, []);
  expect(summary(rows, date, backup).xp).toBe(40);
  expect(summary(rows, '2027-01-06', backup).streak).toBe(1);
});
it('detects a sustained plateau only with three sampled weeks', () => {
  const rows = Array.from({ length: 21 }, (_, i) => ({
    ...parseSource(raw)[0],
    isoDate: '2027-01-' + String(5 + i).padStart(2, '0'),
  }));
  expect(summary(rows, '2027-01-25', {}).plateau).toBe(true);
  expect(summary(rows.slice(7), '2027-01-25', {}).plateau).toBe(false);
});
it('only awards an event trophy for a confirmed win', () => {
  const rows = parseSource(raw + 'Boss Mode: execution\nBoss Name: Trip\nBoss Outcome: pass\n');
  expect(summary(rows, date, {}).wins).toEqual(['Trip']);
  expect(summary([{ ...rows[0], bossOutcome: 'none' }], date, {}).wins).toEqual([]);
});
it('keeps adjusted sections and ranges out of the daily totals', () => {
  const rows = parseSource(
    block.replace('App Parse Block', 'Adjusted Totals\nCalories: 2600\nProtein: 154g\nApp Parse Block'),
  );
  expect(rows[0].protein).toBeNull();
  expect(rows[0].calories).toBe(0);
  const actual = parseSource(
    block.replace('App Parse Block', 'Raw Calories: 2,040\nRaw Protein: 174g\nApp Parse Block'),
  );
  expect(actual[0]).toMatchObject({ calories: 2040, protein: 174 });
});
