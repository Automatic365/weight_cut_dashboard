import { expect, it, afterEach, vi } from 'vitest';
import { canonical, fold, evaluate } from './engine.mjs';
import { changes, read, save } from './ledger.mjs';
import { sync } from './sheets.mjs';
import { ingest } from './ingest.mjs';
import { parseSource } from '../utils/runtimeData';
const date = '2027-02-10',
  now = date + 'T16:00:00-06:00';
const row = {
  date,
  id: 'a',
  at: now,
  type: 'total',
  kcal: 1150,
  protein: 95,
  confirmed: true,
  source: 'dashboard',
};
afterEach(() => vi.unstubAllGlobals());
it('preserves the lunch budget and yesterday’s coverage', () => {
  const s = evaluate({ events: [row], now });
  expect(s.remaining.protein).toBe(75);
  expect(s.target.kcal - s.intake.kcal).toBe(850);
  expect(s.coverage).toEqual(evaluate({ events: [], now }).coverage);
});
it('returns the same winner for competing corrections across offsets', () => {
  const b = { ...row, id: 'b', replaces: 'a' },
    c = { ...b, id: 'c', at: date + 'T22:00:00Z' };
  for (const list of [
    [c, b, row],
    [b, row, c],
  ])
    expect(fold(list).live).toEqual([c]);
  expect(fold([row, Object.fromEntries(Object.entries(row).reverse())]).conflicts).toEqual([]);
});
it('holds unconfirmed corrections without hiding the previous value', () => {
  expect(fold([row, { ...row, id: 'b', replaces: 'a', confirmed: false }]).live).toEqual([row]);
});
it('keeps a single copy across offline retries and reloads', () => {
  const store = {};
  Object.defineProperties(store, {
    getItem: { value: (k) => store[k] },
    setItem: { value: (k, v) => (store[k] = v) },
  });
  const first = changes([], date, row, 'cg1', now);
  save(first, store);
  save(first, store);
  expect(read(store)).toEqual(first);
  expect(changes(read(store), date, row, 'cg1', now)).toEqual([]);
});
it('uses the same raw totals for source Markdown and paste', () => {
  const text = '## ' + date + '\n### App Parse Block\nRaw Calories: 1150\nRaw Protein: 95g';
  const { accepted } = ingest(text, { today: date });
  expect(parseSource(text)[0]).toMatchObject({
    calories: accepted.kcal,
    protein: accepted.protein,
  });
});
it('stops before uploading to a shared sheet', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(Response.json({ files: [{ id: 'a', ownedByMe: true, shared: true }] }));
  vi.stubGlobal('fetch', fetch);
  await expect(sync('fake', [row])).rejects.toThrow('private');
  expect(fetch).toHaveBeenCalledTimes(1);
});
it('verifies writes and retries after a dropped acknowledgement without reappending', async () => {
  let appends = 0;
  const fetch = vi.fn(async (url, req) => {
    if (url.includes('drive/v3'))
      return Response.json({ files: [{ id: 'abc', ownedByMe: true, shared: false }] });
    if (req.method === 'POST') {
      appends++;
      throw Error('offline');
    }
    return Response.json({ values: appends ? [[canonical(row)]] : [] });
  });
  vi.stubGlobal('fetch', fetch);
  await expect(sync('fake', [row])).rejects.toThrow('offline');
  expect(await sync('fake', [row])).toEqual([row]);
  expect(appends).toBe(1);
});
it('rejects duplicate keys and unknown fields in links', () => {
  const link = '#log=1&date=' + date + '&id=a&kcal=1&kcal=2';
  expect(ingest(link, { today: date }).rejected[0].reason).toBe('conflicting');
});
