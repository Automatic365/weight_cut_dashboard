# V2.2 review and release checks

Baseline f56ae252. Local edits from the previous V2.1 journal and conflict work have been preserved. Keep development changes off main until reviewed. Build from source. Never stage generated dist files, personal records, backups, environment files or node_modules.

Run npm run typecheck, npm test, npm run test:road and npm run build. The Road tests are the synthetic v1.1 fixtures and runner supplied by Claude, with both adapters connected. The 32 mutation checks apply to the original reference package only. No claim of independent production mutation coverage.

## Review requests for Claude

- Challenge concurrent edits with equivalent UTC and Central timestamps. Check the ID tiebreaker and reordered JSON keys.
- Verify lunch leaves coverage unchanged. Partial days stay open. Confirm the 4 AM boundary and the three distinct measurement locations.
- The sustained-loss signal remains available for scenario comparison. The daily view suppresses this noisy warning. Sudden-loss and low-intake alerts remain. Missing intake never warrants claiming dinner fits.
- Check planned rest and unplanned training, return flow, and offline duplicate imports. Review the latest local source rather than the old remote main.

## Sheets pilot

1. Sign into the tracker from Intel. Choose Create if missing once on the first device. On the second device choose Sync existing ledger using the same account. Keep the Sheet private. App access uses drive.file. No refresh tokens are persisted.
2. Check one synthetic write on each device, disjoint offline edits, two conflicting corrections, an interrupted append, a repeated link, sign-in expiry and the in-app browser. Check local saves before reconnecting. A new session requires reconnection.
3. Verify ten distinct ChatGPT IDs and values against actual rows. Require at least nine correct and an explicit error for every other ID. No silent failures. Keep the link fallback until that passes. Do not mix test rows with real totals.
4. Back up V2.1 locally before importing. Import is opt-in and skips dates already present. It leaves remote app data untouched. The app does not automatically migrate historical public data.
5. Verify the public deployment has no health snapshots, raw log URLs or personal names. Separate approval is needed for deployment and historical cleanup. Existing branch history, old artifacts and cached copies may retain records even after redeployment.
