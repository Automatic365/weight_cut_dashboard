import { useEffect, useState } from 'react';
import { raw, unique } from './ledger.mjs';

export default function Files({events, commit}) {
  const [message, report] = useState('');
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const files = window.RoadFiles;
    files.onmessage = ({data}) => {
      setBusy(false);
      try {
        const r = JSON.parse(data);
        if (r.cancel) return report('Cancelled');
        if (r.error) return report(r.error);
        if (r.saved) return report('Backup saved');
        const parsed = JSON.parse(r.text);
        const valid = unique(Array.isArray(parsed) ? parsed : Object.values(parsed).flatMap(x => JSON.parse(x)));
        if (!valid.length) return report('Backup is empty');
        setRows(valid);
        report('Review before merging');
      } catch { report('Invalid backup. Nothing changed.'); }
    };
    return () => { files.onmessage = null; };
  }, []);
  function send(body) {
    setRows(null);
    setBusy(true);
    report('');
    window.RoadFiles.postMessage(JSON.stringify(body));
  }
  return <section>
    <p>Backups contain private health data. Choose a private folder.</p>
    <button disabled={busy} onClick={() => send({text: JSON.stringify(events.bad?.length ? raw() : events)})}>
      {events.bad?.length ? 'Export raw backup' : 'Export private backup'}
    </button>
    <button disabled={busy} onClick={() => send({})}>Restore backup</button>
    <p role="status">{message}</p>
    {rows && <>
      <button onClick={() => {
        if (commit(rows)) { report('Backup merged locally'); setRows(null); }
      }}>Merge {rows.length} records</button>
      <button onClick={() => { setRows(null); report('Cancelled'); }}>Cancel</button>
    </>}
  </section>;
}
