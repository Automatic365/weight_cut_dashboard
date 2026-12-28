import { changes, valid } from './ledger.mjs';
import { fold, addDays } from './engine.mjs';

export function preview(events, snapshot, today) {
  const date = snapshot.date;
  if (![today, addDays(today,-1)].includes(date)) throw Error('Day changed. Refresh MacroFactor.');
  const live = fold(events).live.filter(e => e.date === date);
  if (live.some(e => e.type === 'close')) throw Error('Day closed. Reopen it before importing.');
  const data = {};
  if (snapshot.count > 0 && Number.isFinite(snapshot.kcal)) {
    data.kcal = Math.round(snapshot.kcal);
    data.protein = Number.isFinite(snapshot.protein) ? Math.round(snapshot.protein) : null;
  }
  if (Number.isFinite(snapshot.weight)) data.weight = Math.round(snapshot.weight * 10) / 10;
  const before = {};
  for (const e of live) {
    if (e.type === 'total') Object.assign(before, {kcal:e.kcal, protein:e.protein});
    if (e.type === 'weight') before.weight = e.lb;
  }
  const batch = changes(events, date, data).map(e => ({...e, source:'macrofactor'}));
  if (!batch.every(valid)) throw Error('Unexpected values. Check MacroFactor.');
  return {date, data, before, batch};
}

export function reconcileHealth(events, days, today, auto) {
  if (days[0]?.date !== today) throw Error('Tracker date changed. Refresh again.');
  const {live, conflicts} = fold(events);
  const apply = [], review = [], notes = [];
  for (const snapshot of days) {
    const active = live.filter(e=>e.date === snapshot.date);
    if (active.some(e=>e.type==='close')) continue;
    const p = preview(events, snapshot, today);
    if (p.data.kcal == null) notes.push(p.date+' · No usable food entries. Saved totals kept.');
    else if (p.data.protein == null) notes.push(p.date+' · Protein unknown.');
    for (const entry of p.batch) {
      const old = active.filter(e=>e.type===entry.type);
      // A manual clear is a correction too. Never silently resurrect a voided field.
      const owned = old.length === 1 ? old[0].source === 'macrofactor' :
        !events.some(e=>e.date===entry.date && e.type===entry.type);
      if (auto && owned && !conflicts.length) apply.push(entry);
      else review.push({entry, before:p.before, previous:old.at(-1)?.id});
    }
  }
  return {apply, review, notes};
}
