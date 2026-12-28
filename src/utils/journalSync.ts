import { readJournal, type Journal, type Patch } from './runtimeData';

export type Resolution = 'local' | 'remote';
export interface Conflict {
  date: string;
  field: keyof Patch;
  local: Patch[keyof Patch];
  remote: Patch[keyof Patch];
}

// Compare both edits to the last acknowledged snapshot. Omitting a field
// after sync means "restore source", including when the whole day was reset.
export function reconcile(
  base: Journal,
  local: Journal,
  remote: Journal,
  choices: Record<string, Resolution> = {},
) {
  const merged: Journal = {};
  const conflicts: Conflict[] = [];
  const dates = new Set([base, local, remote].flatMap((j) => Object.keys(j)));
  for (const date of [...dates].sort()) {
    const keys = Object.keys({ ...base[date], ...local[date], ...remote[date] }) as (keyof Patch)[];
    const patch: Patch = {};
    for (const field of keys.sort()) {
      const before = base[date]?.[field];
      const mine = local[date]?.[field];
      const theirs = remote[date]?.[field];
      const choice = choices[date + '/' + field];
      if (mine !== theirs && mine !== before && theirs !== before && !choice) {
        conflicts.push({ date, field, local: mine, remote: theirs });
        continue;
      }
      const value = mine === before || choice === 'remote' ? theirs : mine;
      if (value !== undefined) Object.assign(patch, { [field]: value });
    }
    if (Object.keys(patch).length) merged[date] = patch;
  }
  return { conflicts, journal: conflicts.length ? null : readJournal(JSON.stringify(merged)) };
}
