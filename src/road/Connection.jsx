import Files from './Files';
import { useState, useEffect, useRef } from 'react';
import { authorize, drive, heads } from '../utils/drive';
import { loadJournal } from '../utils/runtimeData';
import { changes, read, save, raw } from './ledger.mjs';
import { scope, sync } from './sheets.mjs';
export const enabled = import.meta.env.VITE_ENABLE_SHEETS === 'true';
const client =
  import.meta.env.VITE_GOOGLE_CLIENT_ID ||
  '1062283820651-hp9mskahiukqh59dmd5q6sksn49em7ka.apps.googleusercontent.com';
export default function Connection({ events, replace, commit }) {
  const [session, setSession] = useState(null);
  const [message, report] = useState('Saved on this device');
  const [ready, setReady] = useState(false);
  const [busy, working] = useState(false);
  const lock = useRef(false);
  const verified = useRef(-1);
  useEffect(() => {
    if (!enabled || !client) return;
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = () => setReady(true);
    s.onerror = () => report('Google sign-in unavailable. Local saving still works.');
    document.head.append(s);
    return () => s.remove();
  }, []);
  async function connect() {
    try {
      const token = await authorize(client, scope);
      setSession({ token: token.access_token, until: Date.now() + token.expires_in * 1000 });
      report('Connected. Choose a private ledger below.');
    } catch (e) {
      report(e.message);
    }
  }
  async function send(create = false) {
    if (!enabled || lock.current) return;
    if (
      create &&
      !confirm(
        'Confirm the correct Google account. Start a new ledger if missing and upload local records?',
      )
    )
      return;
    if (!session || Date.now() >= session.until) {
      setSession(null);
      report('Sign in again to sync. Your records are saved here.');
      return;
    }
    lock.current = true;
    working(true);
    try {
      const incoming = await sync(session.token, read(), create, localStorage);
      const merged = save(incoming);
      verified.current = incoming.length;
      replace(merged);
      report(
        incoming.bad.length
          ? 'Skipped invalid Sheet rows ' + incoming.bad.join(', ')
          : merged.length === incoming.length
            ? 'Verified in private Sheet'
            : 'Local edits waiting for sync',
      );
    } catch (err) {
      report(err.message);
    } finally {
      lock.current = false;
      working(false);
    }
  }
  useEffect(() => {
    if (!session || verified.current < 0) return;
    const retry = () => send();
    const id = verified.current !== events.length ? setTimeout(retry, 1200) : null;
    window.addEventListener('online', retry);
    window.addEventListener('focus', retry);
    return () => {
      clearTimeout(id);
      window.removeEventListener('online', retry);
      window.removeEventListener('focus', retry);
    };
  }, [events, session]);
  async function migrate(cloud = false) {
    try {
      let journal;
      if (cloud) {
        const token = await authorize(client);
        const api = drive(token.access_token);
        const ids = heads(await api.list());
        if (ids.length !== 1)
          return report(
            ids.length
              ? 'Multiple Drive versions. Resolve in V2.1 before import.'
              : 'No V2.1 Drive records found.',
          );
        journal = await api.read(ids[0]);
      } else journal = loadJournal();
      const batch = Object.entries(journal).flatMap(([date, row]) => {
        if (events.some((e) => e.date === date)) return [];
        const both = row.calories != null && row.protein != null;
        const partial = !both && (row.calories != null || row.protein != null);
        const notes = [
          row.notes,
          partial
            ? 'Partial totals · ' +
              (row.calories ?? '—') +
              ' kcal / ' +
              (row.protein ?? '—') +
              ' g protein'
            : '',
          row.activity ? 'Activity logged in V2.1' : '',
        ]
          .filter(Boolean)
          .join(' · ');
        return changes(
          [],
          date,
          {
            weight: row.weight,
            sleep: row.sleep,
            lift: row.lift,
            notes: notes || undefined,
            kcal: both ? row.calories : null,
            protein: row.protein,
            above: row.waistPlus2,
            waist: row.waistNavel,
            below: row.waistMinus2,
          },
          'legacy-' + date,
          date + 'T18:00:00Z',
        );
      });
      if (!batch.length) return report('No earlier entries found here.');
      if (commit(batch)) report('Imported previous entries as open days.');
    } catch (e) {
      report('Import stopped. ' + e.message);
    }
  }
  return (
    <section className="box">
      <span className="tag">Data & sync</span>
      <h2>{busy ? 'Checking Sheet…' : message}</h2>
      <p>{events.length} local records · Google Sheets sync is optional.</p>
      {!enabled ? (
        <p>Single-device mode · Sheets paused</p>
      ) : !session ? (
        <button disabled={!ready} onClick={connect}>
          {client ? 'Connect Google' : 'Google client not configured'}
        </button>
      ) : (
        <>
          <button disabled={busy} onClick={() => send()}>
            Sync existing ledger
          </button>
          <button disabled={busy} onClick={() => send(true)}>
            Start a new ledger if missing
          </button>
          <button
            disabled={busy}
            onClick={() => {
              verified.current = -1;
              setSession(null);
              report('Disconnected · saved here');
            }}
          >
            Disconnect
          </button>
        </>
      )}
      <details>
        <summary>Backups and previous logs</summary>
        {window.RoadFiles ? <Files events={events} commit={commit} /> : <>
        <p>Imports only dates absent from this device. Previous records stay intact.</p>
        <button disabled={!ready} onClick={() => migrate(true)}>
          Import V2.1 from Drive
        </button>
        <button onClick={() => migrate()}>Import V2.1 entries from this device</button>
        <button
          onClick={() => {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(
              new Blob([JSON.stringify(events.bad?.length ? raw() : events)], {
                type: 'application/json',
              }),
            );
            a.download = 'road40.private.json';
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 5000);
          }}
        >
          {events.bad?.length ? 'Export raw backup' : 'Export private backup'}
        </button>
        <label>
          Merge a V2.2 backup
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              try {
                const rows = JSON.parse(await e.target.files[0].text());
                if (commit(rows)) report('Backup merged locally');
              } catch {
                report('Invalid backup');
              }
            }}
          />
        </label>
        </>}
      </details>
    </section>
  );
}
