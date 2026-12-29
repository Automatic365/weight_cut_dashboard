import Intake, { when } from './Intake';
import { useState, useEffect, useRef } from 'react';
import { reconcileHealth } from './health.mjs';
import { read } from './ledger.mjs';
import { fold, local, addDays } from './engine.mjs';
import { config } from './config.mjs';

const today = () => local(new Date().toISOString(), config.zone).date;
const stamp = 'road40:lastRead';
export default function Health({ commit, checked, visible, live, date, target, reviewDay }) {
  const [items, show] = useState([]);
  const [status, tell] = useState('');
  const [busy, working] = useState(false);
  const [last, mark] = useState(() => localStorage.getItem(stamp));
  const [auto, enable] = useState(() => localStorage.getItem('road40:auto') === 'yes');
  const bridge = window.RoadHealth;
  const current = useRef();
  current.current = {commit, auto};
  const waiting = useRef(false);
  function refresh(prompt) {
    if (!bridge || waiting.current) return;
    waiting.current = true;
    checked(null);
    working(true);
    show([]);
    tell('Reading Health Connect…');
    bridge.postMessage(prompt ? 'preview' : 'refresh');
  }
  useEffect(() => {
    if (!bridge) return;
    bridge.onmessage = ({data}) => {
      waiting.current = false;
      working(false);
      try {
        const response = JSON.parse(data);
        if (response.error) throw Error(response.error);
        const date = today();
        const events = read();
        if (events.bad.length) throw Error('Damaged records. Export a backup first.');
        const {apply, review, notes} = reconcileHealth(events,response.days,date,current.current.auto);
        if (apply.length && !current.current.commit(apply)) throw Error('Update failed. Try again.');
        const yesterday = addDays(date,-1);
        if (response.days.some(d=>d.date===yesterday && d.count && Number.isFinite(d.kcal)) &&
            !review.some(x=>x.entry.date===yesterday && x.entry.type==='total')) checked(yesterday);
        show(review);
        if (!response.weightAllowed) notes.push('Weight access off.');
        const relevant = notes.filter(note => !note.startsWith(yesterday))
          .map(note => note.replace(date+' · No usable food entries. Saved totals kept.', 'No food totals received today. Saved values kept.'));
        tell([review.length ? 'Review changes below.' : '', ...relevant].filter(Boolean).join(' '));
        const time = new Date().toISOString();
        localStorage.setItem(stamp,time);
        mark(time);
      } catch (e) { tell(e.message); }
    };
    const resume = () => {
      checked(null);
      show([]);
      if (current.current.auto) refresh(false);
    };
    window.addEventListener('roadResume',resume);
    resume();
    return () => { bridge.onmessage = null; window.removeEventListener('roadResume',resume); };
  }, [bridge]);
  function decide(item, accept) {
    const {entry, previous} = item;
    const live = fold(read()).live.filter(e=>e.date===entry.date);
    if (![today(),addDays(today(),-1)].includes(entry.date) || live.some(e=>e.type==='close') ||
        live.filter(e=>e.type===entry.type).at(-1)?.id !== previous) {
      show([]); tell('Journal changed. Refresh before saving.'); return;
    }
    if (accept && !commit([{...entry,at:new Date().toISOString()}])) return;
    if (entry.type==='total' && entry.date!==today()) checked(entry.date);
    show(list=>list.filter(x=>x!==item));
    tell(accept ? 'Imported on this device.' : 'Saved value kept.');
  }
  const native = !!bridge || window.location.hostname === 'appassets.androidplatform.net';
  if (!visible && !items.length) return null;
  return <section className="box intake">
    {visible && <Intake live={live} date={date} target={target}/>}
    {visible && <div className={native ? 'pair' : ''}>
      {native && <button disabled={!bridge || busy} onClick={()=>refresh(true)}>{busy ? 'Checking…' : 'Refresh now'}</button>}
      <button className="gold" onClick={reviewDay}>Review intake</button>
    </div>}
    {native && visible && <>
    <small>{last ? 'Last checked ' + when(last) : 'No successful check yet'} · {auto ? 'Auto on' : 'Auto off'}</small>
    <details>
    <summary>MacroFactor · sync settings</summary>
    <p>MacroFactor → Health Connect → Journal. Food logged for later appears after its scheduled time and the next refresh. Food days start at 4 AM Central. Weight uses the calendar date.</p>
    <label><input type="checkbox" checked={auto} disabled={busy || !bridge} onChange={e=>{
      const on=e.target.checked;
      localStorage.setItem('road40:auto',on?'yes':'no');
      enable(on);
      current.current.auto=on;
      if(on) refresh(false);
    }}/> Refresh on open</label>
    <p>Manual changes always need your approval before replacement. With auto off, review each import.</p>
    </details>
    </>}
    {native && (status || !bridge) && <div role="status">{bridge ? status : 'Update Android System WebView to import.'}</div>}

    {items.map(item=>{
      const {entry:e,before:b}=item;
      return <aside key={e.id}><b>{e.date}</b>
        {e.type==='weight' ? <p>Weight {b.weight??'—'} → {e.lb} lb</p> :
          <p>Calories {b.kcal??'—'} → {e.kcal} · Protein {b.protein??'—'} → {e.protein??'unknown'} g</p>}
        <button onClick={()=>decide(item,true)}>Use MacroFactor</button>
        <button onClick={()=>decide(item,false)}>Keep journal</button>
      </aside>;
    })}
  </section>;
}
