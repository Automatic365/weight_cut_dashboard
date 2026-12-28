import { useState, useEffect } from 'react';
import { preview } from './health.mjs';
import { read } from './ledger.mjs';
import { local } from './engine.mjs';
import { config } from './config.mjs';

export default function Health({ commit }) {
  const [result, show] = useState(null);
  const [status, tell] = useState('');
  const bridge = window.RoadHealth;
  function check(snapshot) {
    return preview(read(), snapshot, local(new Date().toISOString(), config.zone).date);
  }
  useEffect(() => {
    if (!bridge) return;
    bridge.onmessage = ({data}) => {
      try {
        const snapshot = JSON.parse(data);
        if (snapshot.error) throw Error(snapshot.error);
        const next = check(snapshot);
        show({...next, snapshot});
        tell(next.data.kcal == null ? 'No complete food totals. Existing nutrition stays unchanged.'
          : snapshot.count + ' food entries through now');
      } catch (e) { tell(e.message); }
    };
    return () => { bridge.onmessage = null; };
  }, [bridge]);
  function apply() {
    try {
      const fresh = check(result.snapshot);
      if (JSON.stringify(fresh.before) !== JSON.stringify(result.before))
        throw Error('Journal changed. Refresh MacroFactor before saving.');
      if (commit(fresh.batch)) { show(null); tell('Imported on this device.'); }
    } catch (e) { show(null); tell(e.message); }
  }
  return <section>
    <button disabled={!bridge} onClick={() => {
      show(null);
      tell('Reading Health Connect…');
      bridge.postMessage('preview');
    }}>Preview MacroFactor</button>
    <div role="status">{bridge ? status : 'Update Android System WebView to import.'}</div>
    {result && <aside>
      <b>{result.snapshot.date} · Today’s totals</b>
      {Object.entries(result.data).map(([key,value]) =>
        <p key={key}>{{kcal:'Calories', protein:'Protein (g)', weight:'Weight (lb)'}[key]} {result.before[key] ?? '—'} → {value}</p>)}
      {result.batch.length ? <button className="gold" onClick={apply}>Use these values</button> : 'No changes'}
      <button onClick={() => { show(null); tell(''); }}>Cancel</button>
    </aside>}
  </section>;
}
