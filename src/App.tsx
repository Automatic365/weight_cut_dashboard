import { useCallback, useEffect, useMemo, useState } from 'react';
import CutProgressDashboard from './CutProgressDashboard';
import {
  cacheKey,
  editKey,
  fetchLog,
  loadJournal,
  mergeRows,
  readJournal,
  type Journal,
} from './utils/runtimeData';
import type { DayEntry } from './types';
import { iso } from './campaign';

function initial() {
  try {
    return { journal: loadJournal(), error: '' };
  } catch {
    return { journal: {}, error: 'Local records unavailable. Editing paused to protect saved data.' };
  }
}
function cached(): DayEntry[] {
  try {
    const data = JSON.parse(localStorage.getItem(cacheKey) ?? '[]');
    return Array.isArray(data) && data.every((d) => d?.isoDate && d.date) ? data : [];
  } catch {
    return [];
  }
}
export default function App() {
  const [remote, setRemote] = useState(cached);
  const [{ journal, error }, setLocal] = useState(initial);
  const [status, setStatus] = useState('Checking log…');
  const [request, refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let stopped = false;
    setStatus('Checking log…');
    fetchLog(controller.signal)
      .then((rows) => {
        if (controller.signal.aborted) return;
        const merged = mergeRows(rows, {}, cached());
        setRemote(merged);
        const latest = mergeRows(rows, {}, []).slice(-1)[0];
        const label = 'Source through ' + iso(latest);
        try {
          localStorage.setItem(cacheKey, JSON.stringify(merged));
          setStatus(label);
        } catch {
          setStatus(label + ' · offline cache unavailable');
        }
      })
      .catch(() => {
        if (!stopped) setStatus('Source unavailable · showing saved records');
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      stopped = true;
      controller.abort();
      clearTimeout(timeout);
    };
  }, [request]);
  useEffect(() => {
    const reload = () => refresh((n) => n + 1);
    const onStorage = (e: StorageEvent) => {
      if (e.key === editKey) setLocal(initial());
    };
    window.addEventListener('online', reload);
    window.addEventListener('focus', reload);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('online', reload);
      window.removeEventListener('focus', reload);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  const save = useCallback(
    (next: Journal) => {
      if (error) throw Error(error);
      const text = JSON.stringify(next);
      readJournal(text);
      if (JSON.stringify(loadJournal()) !== JSON.stringify(journal))
        throw Error('Records changed in another tab. Reload before editing.');
      localStorage.setItem(editKey, text);
      setLocal({ journal: next, error: '' });
    },
    [journal, error],
  );
  const rawData = useMemo(() => mergeRows(remote, journal), [remote, journal]);
  const originals = useMemo(() => mergeRows(remote, {}), [remote]);
  return (
    <CutProgressDashboard
      rawData={rawData}
      originals={originals}
      status={error || status}
      journal={journal}
      save={save}
      refresh={() => refresh((n) => n + 1)}
    />
  );
}
