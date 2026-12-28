# Road to 40 data contract v2.2

The log day changes at 04:00 America/Chicago, including daylight saving changes. Use an explicit YYYY-MM-DD log date and an ISO timestamp with offset for every event. Dates before the campaign are retained separately from campaign scoring.

## ChatGPT handoff

Use actual cumulative daily totals. Never apply a protocol multiplier. Use one date per paste. Example with synthetic data

```text
## 2027-01-05
### App Parse Block
Raw Calories: 1150
Raw Protein: 95g
```

Approximate and unlabeled intake requires confirmation. Ranges, unsupported fields, duplicate conflicting values and invalid dates need correction. Only an explicit close grades nutrition. Coverage counts eligible past calendar dates. Missing and still-open dates remain distinct.

For a prefilled link, append this fragment to the dashboard root. Generate a unique ID for each new update and reuse the same ID for retries. An explicit user save is mandatory. The fragment contains personal data. Keep the link private.

```text
#log=1&date=2027-01-05&id=example-20270105-1&kcal=1150&protein=95&state=open
```

## Private ledger

One UTF-8 JSON object per row in Events column A, no header. Write literal strings, never formulas. No API keys in links or source. Use the app-created private spreadsheet Road40 Ledger v2. Verify ownership and sharing before any write. A signed-in ChatGPT Sheets tool can use appendCells with stringValue. Read back the matching ID and content after each append. If direct access fails, return a review link. Never claim a successful sync without the readback.

```json
{"id":"example-20270105-1","type":"total","source":"chatgpt","date":"2027-01-05","at":"2027-01-05T16:00:00-06:00","confirmed":true,"kcal":1150,"protein":95}
```

Every event carries id, date, at, source, type and a confirmation flag. Send only confirmed rows from outside the app. The latest total is cumulative. A close event records completion. For corrections append an event with a new ID and replaces set to the corrected ID. A void tombstones a previous ID. An unconfirmed correction cannot hide a confirmed event. Concurrent corrections sort by instant, ID, then canonical JSON. Retain both records and flag conflicts. Duplicate content with reordered object keys is identical.

Other types include weight in lb, sleep in hours, above, waist and below in inches, session with kind lift or muaythai, schedule with days, plan with snack and dinner, call with choice, notes with text, unwell and resume. The v1.1 harness key waist refers to Abdomen (navel). Above means Waist (+2″). Below means Below (−2″). Never combine these series.
