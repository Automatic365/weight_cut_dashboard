import DriveSync from './components/DriveSync';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Crosshair } from 'lucide-react';
import type { DayEntry } from './types';
import { finish, iso, plan, summary, todayInDallas } from './campaign';
import CommandCenter from './components/CommandCenter';
import Countdowns from './components/Countdowns';
const Intelligence = lazy(() => import('./components/Intelligence'));
import { applyWaistSwapFix } from './utils/dataProcessing';

import LogEditor, { type LogProps } from './components/LogEditor';
import Character from './components/Character';
interface Props extends LogProps {
  rawData: DayEntry[];
  status: string;
  refresh: () => void;
}
export default function CutProgressDashboard({
  rawData,
  originals,
  journal,
  save,
  status,
  refresh,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [page, setPage] = useState('Command Center');
  const [now, setNow] = useState(Date.now);

  const [warning, setWarning] = useState(false);
  const [fix, setFix] = useState(false);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  const today = todayInDallas(now);
  const rows = useMemo(() => applyWaistSwapFix(rawData, fix), [rawData, fix]);
  const s = useMemo(() => summary(rows, today, journal), [rows, today, journal]);
  const active = today >= plan.start && today < finish;
  const last = rows.length ? iso(rows[rows.length - 1]) : null;
  function toggle(field: 'lift' | 'activity') {
    try {
      save({
        ...journal,
        [today]: { ...journal[today], [field]: !s.tasks.find((t) => t.key === field)?.done },
      });
      setWarning(false);
    } catch {
      setWarning(true);
    }
  }
  return (
    <main className="hq">
      <header>
        <div className="flex items-center gap-3">
          <Crosshair color="#ffad54" size={30} />
          <h1>ROAD TO 40</h1>
        </div>
        <nav>
          {['Command Center', 'Character', 'Intelligence'].map((p) => (
            <button key={p} aria-pressed={page === p} onClick={() => setPage(p)}>
              {p}
            </button>
          ))}
        </nav>
        <button className="accent" onClick={() => setEditing(true)}>
          + Daily log
        </button>
      </header>
      {editing && (
        <LogEditor
          originals={originals}
          journal={journal}
          today={today}
          save={save}
          close={() => setEditing(false)}
        />
      )}
      <div className="source">
        <span role="status">
          {status}
          {last && !status.includes(last) && <span> · Latest {last}</span>}
          {last && last < today && <span className="text-amber-300"> · No entry today</span>}
        </span>
        <button onClick={refresh}>Refresh</button>
      </div>
      <DriveSync journal={journal} save={save} paused={editing}/>
      {page === 'Command Center' && (
        <>
          <Countdowns now={now} />
          <CommandCenter
            state={s}
            active={active}
            today={today}
            warning={warning}
            toggle={toggle}
            onCharacter={() => setPage('Character')}
          />
        </>
      )}
      {page === 'Character' && <Character state={s} />}
      {page === 'Intelligence' && (
        <Suspense fallback={<p>Loading charts…</p>}>
          <Intelligence state={s} rows={rows} fix={fix} setFix={setFix} today={today} />
        </Suspense>
      )}
    </main>
  );
}
