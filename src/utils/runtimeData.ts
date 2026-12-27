import fallback from '../data.json';
import overrides from '../data-overrides.json';
import { parseLogContent } from '../logParser.js';
import { iso, plan } from '../campaign';
import type { DayEntry } from '../types';

export const source =
  import.meta.env.VITE_DAILY_LOG_URL ??
  'https://raw.githubusercontent.com/Automatic365/daily_nutrition_logs/main/daily_log.md';
export const cacheKey = 'road40:source:' + source;
export const editKey = 'road40:journal:v1';
export const archive = fallback as DayEntry[];
export const fields = {
  weight: 'Weight (lb)',
  waistNavel: 'Abdomen (navel)',
  waistPlus2: 'Waist (+2″)',
  waistMinus2: 'Below (−2″)',
  calories: 'Calories',
  protein: 'Protein (g)',
  sleep: 'Sleep (h)',
};
export type Patch = Partial<
  Pick<
    DayEntry,
    | keyof typeof fields
    | 'activity'
    | 'lift'
    | 'notes'
    | 'bossName'
    | 'bossOutcome'
    | 'upcomingBossName'
    | 'isBossFight'
  >
>;
export type Journal = Record<string, Patch>;
export function validDate(date: string) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date
  );
}
export function readJournal(text: string): Journal {
  const obj = JSON.parse(text);
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw Error('Invalid backup.');
  for (const [date, patch] of Object.entries(obj)) {
    if (!validDate(date) || !patch || typeof patch !== 'object' || Array.isArray(patch))
      throw Error('Invalid date or fields.');
    for (const [k, v] of Object.entries(patch)) {
      const ok =
        k === 'bossOutcome'
          ? ['pass', 'fail', 'none'].includes(String(v)) && typeof v === 'string'
          : ['bossName', 'upcomingBossName'].includes(k)
            ? typeof v === 'string' && v.length <= 150
            : k === 'notes'
              ? typeof v === 'string' && v.length <= 2000
              : ['lift', 'activity', 'isBossFight'].includes(k)
                ? typeof v === 'boolean'
                : Object.prototype.hasOwnProperty.call(fields, k) &&
                  typeof v === 'number' &&
                  Number.isFinite(v) &&
                  v >= 0 &&
                  (k !== 'sleep' || v <= 24) &&
                  (!/weight|waist/i.test(k) || v > 0);
      if (!ok) throw Error('Invalid field: ' + k);
    }
  }
  return obj;
}
export function loadJournal() {
  const legacy = localStorage.getItem('workouts-' + plan.start);
  return readJournal(localStorage.getItem(editKey) ?? legacy ?? '{}');
}
export function parseSource(text: string) {
  const rows = parseLogContent(text.replace(/\r/g, ''), overrides, {
    printDiagnostics: false,
  }) as unknown as DayEntry[];
  if (!rows.length || rows.some((r) => !r.isoDate || !validDate(r.isoDate)))
    throw Error('No valid dated log. Kept saved entries.');
  return rows;
}
export async function fetchLog(signal: AbortSignal) {
  const response = await fetch(source, {
    signal,
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });
  if (!response.ok) throw Error('Log returned HTTP ' + response.status);
  return parseSource(await response.text());
}
export function mergeRows(remote: DayEntry[], journal: Journal, base: DayEntry[] = archive) {
  const rows = new Map([...base, ...remote].map((d) => [iso(d), d]));
  for (const [date, patch] of Object.entries(journal)) {
    const original = rows.get(date);
    const empty: DayEntry = {
      date: date.slice(5).replace('-', '/'),
      isoDate: date,
      weight: null,
      waistNavel: null,
      waistPlus2: null,
      waistMinus2: null,
      calories: 0,
      protein: null,
      sleep: null,
      notes: '',
      tier: 'Linear',
      isFast: false,
      isBossFight: false,
      bossName: null,
      upcomingBossName: null,
      adherenceScore: null,
      status: 'Pending',
    };
    rows.set(date, { ...(original ?? empty), ...patch });
  }
  return [...rows.values()].sort((a, b) => iso(a).localeCompare(iso(b)));
}
