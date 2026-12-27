import { it, expect } from 'vitest';
import { parseLogContent } from '../../scripts/sync_logs.js';
it('limits legacy overrides to the original year', () => {
  const rows = parseLogContent('## 2026-01-19\n\n## 2027-01-19\n', { '01/19': { protein: 190 } });
  expect(rows.map((r) => r.isoDate)).toEqual(['2026-01-19', '2027-01-19']);
  expect(rows[0].protein).toBe(190);
  expect(rows[1].protein).not.toBe(190);
});
