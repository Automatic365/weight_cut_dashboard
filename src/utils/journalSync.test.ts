import { it, expect } from 'vitest';
import { reconcile } from './journalSync';
const d = '2027-01-05';
const original = { [d]: { weight: 173, activity: true } };
it('merges independent edits for the same day including false flags', () => {
  const phone = { [d]: { weight: 173, activity: false } };
  const desktop = { [d]: { weight: 172, activity: true } };
  expect(reconcile(original, phone, desktop).journal).toEqual({ [d]: { weight: 172, activity: false } });
});
it('preserves a reset against an unchanged copy', () => {
  expect(reconcile(original, {}, original).journal).toEqual({});
});
it('blocks writes until conflicting values are resolved', () => {
  const other = { [d]: { ...original[d], weight: 171 } };
  const result = reconcile(original, {}, other);
  expect(result.journal).toBeNull();
  expect(result.conflicts).toHaveLength(1);
  expect(reconcile(original, {}, other, { [d + '/weight']: 'remote' }).journal).toEqual({
    [d]: { weight: 171 },
  });
});
it('merges first sync without discarding a second device’s notes', () => {
  expect(reconcile({}, original, { [d]: { notes: 'Sparring' } }).journal).toEqual({
    [d]: { ...original[d], notes: 'Sparring' },
  });
});
