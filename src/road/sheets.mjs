import { unique, valid } from './ledger.mjs';
import { canonical, identity } from './engine.mjs';
const api = 'https://sheets.googleapis.com/v4/spreadsheets';
export const scope = 'https://www.googleapis.com/auth/drive.file';
export async function sync(token, events, create = false, store) {
  async function request(url, body) {
    const response = await fetch(url, {
      cache: 'no-store',
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok)
      throw Error('Google returned ' + response.status + '. Saved locally. Reconnect to retry.');
    return response.json();
  }
  const pinned = store?.getItem('road40:sheet:id');
  const drive = 'https://www.googleapis.com/drive/v3/files';
  const q = encodeURIComponent(
    "trashed=false and name='Road40 Ledger v2' and mimeType='application/vnd.google-apps.spreadsheet'",
  );
  const { files } = await request(drive + '?q=' + q + '&fields=files(id,ownedByMe,shared)');
  if (files.length > 1)
    throw Error('Multiple ledgers found. Resolve duplicate files before syncing.');
  let id = files[0]?.id;
  if (id && (!files[0].ownedByMe || files[0].shared))
    throw Error('Only a private, owner-only ledger can sync.');
  if (pinned && pinned !== id && (id || !create))
    throw Error('Original private ledger unavailable. Check the selected Google account.');
  if (!id) {
    if (!create) throw Error('No private ledger found. Check your account or create a ledger.');
    id = (
      await request(api, {
        properties: { title: 'Road40 Ledger v2' },
        sheets: [{ properties: { title: 'Events' } }],
      })
    ).spreadsheetId;
  }
  if (!id) throw Error('Missing Google Sheet ID.');
  if (store) store.setItem('road40:sheet:id', id);
  const url = api + '/' + id + '/values/Events!A:A';
  async function pull() {
    const { values = [] } = await request(url);
    const good = [],
      bad = [];
    values.forEach(([line], i) => {
      if (!line || (i === 0 && line === 'Event')) return;
      try {
        const row = JSON.parse(line);
        if (!valid(row)) throw Error();
        good.push(row);
      } catch {
        bad.push(i + 1);
      }
    });
    return Object.defineProperty(unique(good), 'bad', { value: bad });
  }
  const remote = await pull();
  const seen = new Set(remote.map(identity));
  const missing = unique(events).filter((x) => !seen.has(identity(x)));
  if (missing.length)
    await request(url + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', {
      values: missing.map((x) => [canonical(x)]),
    });
  const result = missing.length ? await pull() : remote;
  const verified = new Set(result.map(identity));
  if (missing.some((x) => !verified.has(identity(x))))
    throw Error('Could not verify every write. Retry sync.');
  return result;
}
