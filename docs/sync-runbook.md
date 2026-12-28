# Road to 40 updates

## Daily use

Open **+ Daily log**. Choose the date in Dallas time. Enter only the fields you want to change, or select **Paste a daily handoff**, paste one day, and preview the fields. Check the values before saving. A simple handoff can look like this.

```text
Raw Calories: 2000
Raw Protein: 170g
Strength completed: yes
Muay Thai completed: yes
App Parse Block
Weight: 172.5
Abdomen (navel): 32.0
+2": 31.5
Below: 32.5
Sleep: 7h 30m
```

The importer also recognizes an Unadjusted Totals heading followed by Calories and Protein lines. Adjusted App Parse Block macros are excluded from new campaign scoring. If the handoff only contains adjusted totals, enter actual totals manually. Do not reverse the multipliers. Mark completed training explicitly. The Tuesday, Thursday and Saturday schedule only changes the suggested activity.

Local changes apply immediately to this browser profile and site origin. They are not sent to GitHub or ChatGPT. Clear an individual numeric field to restore its source value. Under **Manage local records**, reset a date and save to discard that date's local edits. Export before clearing browser data, changing devices or moving from the development URL to production. A backup contains private local edits, including training and notes. Import merges independent fields and asks you to resolve differences.

## Shared history

The dashboard reads daily_log.md directly from Automatic365/daily_nutrition_logs on load, window focus, reconnection and Refresh. There is no dashboard data branch, dispatch event or rebuild dependency. The app makes no authenticated requests. Only use a browser-readable source with VITE_DAILY_LOG_URL. Never include credentials in this value. The app does not read a private ChatGPT Library automatically.

The newest source date and latest merged date are separate. A reachable source can be stale. The last successful parsed records are cached locally. A failed refresh leaves them available alongside the bundled archive and local edits. Each source date replaces the cached version for that date. Missing dates are retained for history. Local edits override individual fields. Reloading cannot fetch new entries that were never written to the source.

## Maintenance

Campaign dates, zone, thresholds, goals and XP live in src/campaign.ts. src/config.js holds historical rules and simulator defaults. src/archive contains retired calculations for regression tests only. The CLI snapshot importer and browser share src/logParser.js. Keep private local records out of the bundled snapshot.

Run npm test, npm run typecheck and npm run build before release. GitHub Pages builds from main. Once that build is live, the old upstream Trigger Dashboard Rebuild workflow and its dedicated secret can be retired separately. No source credentials are needed by this repository.

## Google Drive app data

Sign in with the same Google test account on each device. This uploads the local journal, including notes. Only edits are synced. The historical source feed remains separate. The public OAuth client ID is for https://automatic365.github.io. Access tokens stay in memory. Reconnect after reload or expiry. This browser stays bound to the first Drive account.

Each changed journal creates a private snapshot in appDataFolder. Old versions include previous values of reset fields. Independent edits merge automatically and conflicting values require review. Sync checks on save, focus, reconnection and every 90 seconds while connected. Disconnect stops this session and keeps existing files. Export local records before changing site origins or clearing browser data.
