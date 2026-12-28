// Regression cases from Claude's December 28 V2.2 review. Synthetic records only.
import { expect, it, vi, afterEach } from 'vitest';
import { evaluate, fold, addDays } from './engine.mjs';
import { changes } from './ledger.mjs';
import { ingest } from './ingest.mjs';
import { sync } from './sheets.mjs';

afterEach(() => vi.unstubAllGlobals());
let n = 0;
const START = '2027-01-05', WED = '2027-02-10', NOISE = [0.6, -0.4, 0.3, -0.7, 0.9, 0.2, -0.9];
const ev = (date, time, type, rest = {}) => ({ id: 'r' + ++n, date, at: date+'T'+time+':00-06:00', type, source: 'dashboard', confirmed: true, ...rest });
const run = (days, f = () => ({})) => Array.from({ length: days }, (_, i) => {
  const d = addDays(START, i), o = { lb: 163.5 - 0.1 * i + NOISE[i % 7], kcal: 2000, protein: 172, ...f(i) };
  return [ev(d, '07:00', 'weight', { lb: o.lb }), ev(d, '20:30', 'total', { kcal: o.kcal, protein: o.protein }), ev(d, '21:00', 'close')];
}).flat();
const lunch = () => ev(WED, '12:45', 'total', { kcal: 1150, protein: 95 });
const google = (rows, files = [{ id: 's', ownedByMe: true, shared: false }]) => vi.stubGlobal('fetch', async (url) => ({ ok: true, json: async () => (url.includes('drive/v3') ? { files } : { values: rows, spreadsheetId: 'new' }) }));
const now=WED+'T16:00:00-06:00'
it('B2: eating too little is still flagged when weight is also falling too fast', () => {
  const events = run(36, (i) => ({ lb: 165 - (1.8 * i) / 7 + NOISE[i % 7] / 3, kcal: i > 30 ? 1200 : 1900 }));
  expect(evaluate({now,events}).banner?.id).toBe('LOW_INTAKE');
});
it.each(['Raw Calories: 1650\nRaw Protein 120g','Raw Calories: 1650 | Raw Protein: 120g'])('B5: no silent loss %s',text=>{
 const r=ingest(text,{today:WED})
 expect(r.accepted.protein === 120 || r.needsConfirmation.protein === 120 || r.rejected.some((x) => x.field === 'protein')).toBe(true);
})
it('B6: the same link saved on two devices is not a conflict', () => {
  const base = [lunch()], save = (t) => changes(base, WED, { kcal: 1650, protein: 120 }, 'cg-1', WED+'T'+t+':00-06:00');
  expect(fold([...base, ...save('16:00'), ...save('16:03')]).conflicts).toEqual([]);
});
it('B3: clearing a saved value removes it', () => {
  const base = [ev(WED, '07:00', 'weight', { lb: 613 })];
  const after = [...base, ...changes(base, WED, { weight: null, closed: false })];
  expect(fold(after).live.filter((e) => e.type === 'weight')).toEqual([]);
});
it('P1: lifts left flexible in the weekly plan still earn credit', () => {
  const days = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((i) => [addDays(START, i), [0, 2, 4].includes(i) ? ['muaythai'] : []]));
  const events = [ev('2027-01-04', '20:00', 'schedule', { days }), ...run(7), ...[3, 6].map((i) => ev(addDays(START, i), '18:00', 'session', { kind: 'lift' }))];
  expect(evaluate({ now: '2027-01-11T21:30:00-06:00', events }).training.credited).toBe(2);
});
it('P1: after dinner, hunger help does not repeat the afternoon advice', () => {
  const plan = ev(WED, '07:30', 'plan', { snack: { name: 'Yogurt', kcal: 200, protein: 20 }, dinner: { name: 'Chicken', kcal: 650, protein: 55 } });
  const s = evaluate({ now: WED+'T21:00:00-06:00', choice: 'hungry', events: [plan, ev(WED, '20:30', 'total', { kcal: 2050, protein: 171 })] });
  expect(s.primary.body).not.toMatch(/keep dinner as planned/i);
});
it('P1: one bad Sheet row does not stop every good row from syncing', async () => {
  const good = lunch();
  google([['Event'], [JSON.stringify(good)], [],['broken']]);
  const rows=await sync('t',[good]);expect(rows[0]).toEqual(good);expect(rows.bad).toEqual([4])
});
it('P1: a trashed ledger can be replaced from the app', async () => {
  const store = { getItem: () => 'old-id', setItem: vi.fn() };
  let made = false;
  vi.stubGlobal('fetch', async (url, req) => ({ ok: true, json: async () => { if (url.includes('drive/v3')) return { files: [] }; if (req.method === 'POST' && !url.includes('append')) made = true; return { values: [], spreadsheetId: 'new' }; } }));
  await sync('t', [], true, store);
  expect(made).toBe(true);
});
it('P2: a conflict clears once Jason corrects the winning row', () => {
  const a = lunch(), b = { ...a, id: 'b', replaces: a.id, kcal: 1200 }, c = { ...a, id: 'c', replaces: a.id, kcal: 1300, at: WED+'T14:00:00-06:00' };
  expect(fold([a, b, c, { ...a, id: 'd', replaces: 'c', kcal: 1250, at: WED+'T15:00:00-06:00' }]).conflicts).toEqual([]);
});
it('P2: a first check-in is not a return', () => {
  expect(evaluate({ now: '2027-01-07T12:00:00-06:00', events: [ev('2027-01-07', '11:00', 'total', { kcal: 900, protein: 60 })] }).weekXp.returned).toBe(0);
});

it.each([[175, 3, 'LOSS_RAPID'], [161, 1.8, 'MAINTAIN']])(
  'daily warning survives sustained loss from %i lb', (start, rate, expected) => {
    const events = run(36, i => ({ lb: start - rate * i / 7 }));
    expect(evaluate({ now, events }).banner?.id).toBe(expected);
  },
);
it('late hunger checks for dinner until it is recorded', () => {
  const late = events => evaluate({ now: WED+'T21:00:00-06:00', choice: 'hungry', events }).primary.id;
  expect(late([lunch()])).toBe('CHECK_DINNER');
  expect(late([lunch(), ev(WED, '20:45', 'eaten', { kind: 'dinner' })])).toBe('AFTER_DINNER');
});
