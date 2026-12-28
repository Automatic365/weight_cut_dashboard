import { useState, useEffect, useRef } from 'react';
import { authorize, drive, heads, commonBase } from '../utils/drive';
import { reconcile } from '../utils/journalSync';
import { loadJournal, type Journal } from '../utils/runtimeData';
import MergeReview from './MergeReview';

const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const accountKey = 'road40:drive:account';
const revisionKey = 'road40:drive:revision';
type Session = { api: ReturnType<typeof drive>; expires: number };
type Pending = { local: Journal; incoming: Journal; base: Journal; parents: string[]; result?: Journal };
const same = (a: Journal, b: Journal) => JSON.stringify(a) === JSON.stringify(b);
export default function DriveSync({
  journal,
  save,
  paused,
}: {
  journal: Journal;
  save: (next: Journal) => void;
  paused: boolean;
}) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session>();
  const [message, setMessage] = useState('Sign in to sync local edits across devices.');
  const [pending, setPending] = useState<Pending>();
  const [refresh, setRefresh] = useState(0);
  const busy = useRef(false);
  const current = useRef(session);
  current.current = session;
  useEffect(() => {
    if (!clientId) return;
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => setReady(true);
    script.onerror = () => setMessage('Google sign-in unavailable. Local logging still works.');
    document.head.append(script);
    return () => script.remove();
  }, []);
  const fail = (e: unknown) => setMessage(e instanceof Error ? e.message : 'Drive sync unavailable.');
  async function connect() {
    try {
      const token = await authorize(clientId);
      const api = drive(token.access_token);
      const account = await api.account();
      const bound = localStorage.getItem(accountKey);
      if (bound && bound !== account) throw Error('Use the original Drive account for this journal.');
      localStorage.setItem(accountKey, account);
      setSession({ api, expires: Date.now() + token.expires_in * 1000 });
    } catch (e) {
      fail(e);
    }
  }
  useEffect(() => {
    if (!session) return;
    const wake = () => setRefresh((n) => n + 1);
    const timer = setInterval(wake, 90000);
    window.addEventListener('focus', wake);
    window.addEventListener('online', wake);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', wake);
      window.removeEventListener('online', wake);
    };
  }, [session]);
  useEffect(() => {
    if (!session || paused || (pending && !pending.result && same(pending.local, journal))) return;
    const { api, expires } = session;
    const timer = setTimeout(async () => {
      if (busy.current) {
        setRefresh((n) => n + 1);
        return;
      }
      if (Date.now() >= expires) {
        setSession(undefined);
        setMessage('Reconnect to sync. Edits are saved locally.');
        return;
      }
      busy.current = true;
      try {
        const files = await api.list();
        const ids = heads(files);
        const last = localStorage.getItem(revisionKey);
        if (last && !files.some((f) => f.id === last))
          throw Error('Last Drive version unavailable. Sync paused.');
        const next = ids.find((id) => id !== last) ?? ids[0];
        const ancestor = last && next ? commonBase(files, last, next) : undefined;
        const incoming = next ? await api.read(next) : {};
        const base = ancestor === next ? incoming : ancestor ? await api.read(ancestor) : {};
        const parents = Array.from(new Set([last, next].filter((id): id is string => !!id)));
        if (session !== current.current || !same(loadJournal(), journal)) return;
        const resolved =
          pending?.result && same(pending.local, journal) && pending.parents.join() === parents.join();
        const result = reconcile(base, journal, incoming);
        if (!result.journal && !resolved) {
          setMessage('Review conflicting edits before syncing.');
          setPending({ local: journal, base, incoming, parents });
          return;
        }
        const merged = resolved ? pending!.result! : result.journal!;
        const write = !same(merged, incoming) || (last && ancestor !== last && last !== next);
        const revision = write ? await api.append(parents, merged) : next;
        if (session !== current.current || !same(loadJournal(), journal)) return;
        if (!same(merged, journal)) save(merged);
        if (revision) localStorage.setItem(revisionKey, revision);
        setPending(undefined);
        if (ids.length > 1) setRefresh((n) => n + 1);
        setMessage(
          'Drive synced · ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
        );
      } catch (e) {
        fail(e);
      } finally {
        busy.current = false;
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [session, paused, journal, refresh, save, pending]);
  if (!clientId) return null;
  return (
    <section className="text-sm text-slate-300">
      <div className="flex flex-wrap gap-3 items-center">
        <span role="status">{message}</span>
        {session ? (
          <>
            <button onClick={() => setRefresh((n) => n + 1)}>Sync now</button>
            <button
              onClick={() => {
                setSession(undefined);
                setPending(undefined);
                setMessage('Drive disconnected. Edits stay local.');
              }}
            >
              Disconnect
            </button>
          </>
        ) : (
          <button className="text-orange-300" disabled={!ready} onClick={connect}>
            Sign in with Google to sync
          </button>
        )}
      </div>
      {session && pending && !pending.result && (
        <MergeReview
          base={pending.base}
          local={pending.local}
          incoming={pending.incoming}
          apply={(result) => setPending({ ...pending, result })}
        />
      )}
    </section>
  );
}
