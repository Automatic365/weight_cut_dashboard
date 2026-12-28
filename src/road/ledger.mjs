import { canonical, fold, identity } from './engine.mjs';
import { limits, validDate } from './ingest.mjs';
const prefix = 'road40:v22:batch:';
const num = (n, max) => Number.isFinite(n) && n >= 0 && n <= max;
const food = (f) =>
  f && typeof f.name === 'string' && num(f.kcal, limits.kcal) && num(f.protein, limits.protein);
export function valid(e) {
  if (
    !e ||
    !validDate(e.date) ||
    !Number.isFinite(Date.parse(e.at)) ||
    typeof e.id !== 'string' ||
    !e.id ||
    e.id === e.replaces
  )
    return false;
  switch (e.type) {
    case 'total':
      return num(e.kcal, limits.kcal) && (e.protein === null || num(e.protein, limits.protein));
    case 'eaten':
      return ['snack', 'dinner'].includes(e.kind);
    case 'session':
      return ['muaythai', 'lift'].includes(e.kind);
    case 'call':
      return ['hungry', 'scale', 'offplan'].includes(e.choice);
    case 'plan':
      return food(e.snack) && food(e.dinner);
    case 'schedule':
      return (
        e.days &&
        Object.entries(e.days).every(
          ([d, k]) =>
            validDate(d) &&
            Array.isArray(k) &&
            k.every((x) => ['rest', 'lift', 'muaythai'].includes(x)),
        )
      );
    case 'weight':
      return e.lb > 0 && num(e.lb, 1500);
    case 'sleep':
      return num(e.hours, 24);
    case 'above':
    case 'below':
    case 'waist':
      return e.inches > 0 && num(e.inches, 150);
    case 'notes':
      return typeof e.text === 'string';
    case 'void':
      return !!e.replaces;
    default:
      return ['close', 'resume', 'unwell'].includes(e.type);
  }
}
export function unique(events) {
  if (!events.every(valid)) throw Error('Invalid record. Saved data was kept.');
  return [...new Map(events.map((e) => [canonical(e), e])).values()];
}
export function raw(store = localStorage) {
  return Object.fromEntries(
    Object.keys(store)
      .filter((k) => k.startsWith(prefix))
      .map((k) => [k, store.getItem(k)]),
  );
}
export function read(store = localStorage) {
  const rows = [],
    bad = [];
  for (const [key, text] of Object.entries(raw(store))) {
    try {
      const batch = JSON.parse(text);
      if (!Array.isArray(batch)) throw Error();
      batch.forEach((e, i) => (valid(e) ? rows.push(e) : bad.push(key + ' #' + i)));
    } catch {
      bad.push(key);
    }
  }
  return Object.defineProperty(unique(rows), 'bad', { value: bad });
}
export function save(batch, store = localStorage) {
  const seen = new Set(read(store).map(identity));
  const pending = unique(batch).filter((e) => !seen.has(identity(e)));
  if (pending.length) store.setItem(prefix + crypto.randomUUID(), JSON.stringify(pending));
  return read(store);
}
export function changes(events, date, data, link, at = new Date().toISOString()) {
  const day = fold(events).live.filter((e) => e.date === date);
  const batch = [];
  function put(type, values, previous) {
    const id = link ? 'link:' + link + ':' + type + (values.kind || '') : crypto.randomUUID();
    if (link && events.some((e) => e.id === id)) {
      const old = events.find((e) => e.id === id);
      if (old.date !== date || Object.keys(values).some((k) => old[k] !== values[k]))
        throw Error('This link ID already has different values.');
      return;
    }
    batch.push({
      id,
      date,
      at,
      type,
      source: link ? 'link' : 'dashboard',
      confirmed: true,
      ...values,
      ...(previous ? { replaces: previous.id } : {}),
    });
  }
  for (const [key, type, unit] of [
    ['kcal', 'total', 'kcal'],
    ['weight', 'weight', 'lb'],
    ['sleep', 'sleep', 'hours'],
    ['waist', 'waist', 'inches'],
    ['above', 'above', 'inches'],
    ['below', 'below', 'inches'],
    ['notes', 'notes', 'text'],
  ]) {
    if (!(key in data) || data[key] === undefined) continue;
    if (data[key] === null) {
      for (const old of day.filter((e) => e.type === type)) put('void', {}, old);
      continue;
    }
    const old = day.filter((e) => e.type === type).at(-1);
    const values =
      type === 'total' ? { kcal: data.kcal, protein: data.protein ?? null } : { [unit]: data[key] };
    if (!old || Object.entries(values).some(([k, v]) => old[k] !== v)) put(type, values, old);
  }
  for (const kind of ['lift', 'muaythai']) {
    const existing = day.filter((e) => e.type === 'session' && e.kind === kind);
    if (data[kind] && !existing.length) put('session', { kind });
    if (data[kind] === false) existing.forEach((e) => put('void', {}, e));
  }
  const closed = day.filter((e) => e.type === 'close');
  if (data.closed && !closed.length) put('close', {});
  if (data.closed === false) closed.forEach((e) => put('void', {}, e));
  return batch;
}
