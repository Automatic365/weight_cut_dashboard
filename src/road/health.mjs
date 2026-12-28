import { changes, valid } from './ledger.mjs';
import { fold } from './engine.mjs';

export function preview(events, snapshot, today) {
  if (snapshot.date !== today) throw Error('Day changed. Refresh MacroFactor.');
  const live = fold(events).live.filter(e => e.date === today);
  if (live.some(e => e.type === 'close')) throw Error('Day closed. Reopen it before importing.');
  const data = {};
  if (snapshot.count > 0 && Number.isFinite(snapshot.kcal) && Number.isFinite(snapshot.protein)) {
    data.kcal = Math.round(snapshot.kcal);
    data.protein = Math.round(snapshot.protein);
  }
  if (Number.isFinite(snapshot.weight)) data.weight = Math.round(snapshot.weight * 10) / 10;
  const before = {};
  for (const e of live) {
    if (e.type === 'total') Object.assign(before, {kcal:e.kcal, protein:e.protein});
    if (e.type === 'weight') before.weight = e.lb;
  }
  const batch = changes(events, today, data);
  if (!batch.every(valid)) throw Error('Unexpected values. Check MacroFactor.');
  return {data, before, batch};
}
