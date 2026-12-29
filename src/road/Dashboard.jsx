import FinishDay, { evening } from './FinishDay';
import Health from './Health.jsx';
import { Profile, History } from './Progress';
import { useEffect, useState, useMemo } from 'react';
import { Radio, NotebookPen, Activity, ShieldCheck } from 'lucide-react';
import { addDays, dayView, fold, evaluate, local } from './engine.mjs';
import { config } from './config.mjs';
import { read, save } from './ledger.mjs';
import { ingest } from './ingest.mjs';
import { deadlines, todayInDallas } from '../campaign';
import Countdowns from '../components/Countdowns';
import Journal from './Journal';
import Connection, { enabled } from './Connection';
import './road.css';

const time = () => new Date().toISOString();
const today = () => local(time(), config.zone).date;
const stamp = (d) =>
  new Date(d).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
const labels = { hungry: 'I’m hungry', scale: 'Scale went up', offplan: 'Off plan' };
function Plan({ date, live, add, done }) {
  const last = live.filter((e) => e.type === 'plan' && e.date <= date).at(-1);
  function submit(e) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const meal = (k) => ({
      name: data.get(k),
      kcal: +data.get(k + 'kcal'),
      protein: +data.get(k + 'protein'),
    });
    if (add('plan', { snack: meal('snack'), dinner: meal('dinner') }, date)) done();
  }
  return (
    <form className="box" onSubmit={submit}>
      <div className="row">
        <h2>{stamp(date)}</h2>
        <button type="button" onClick={done}>
          Cancel
        </button>
      </div>
      {['snack', 'dinner'].map((k) => (
        <fieldset key={k}>
          <label>
            {k === 'snack' ? '4 PM snack' : 'Dinner'}
            <input
              name={k}
              required
              defaultValue={last?.[k].name}
              placeholder={k === 'snack' ? 'Popcorn and tuna' : 'Chicken and rice'}
            />
          </label>
          <div className="pair">
            {['kcal', 'protein'].map((unit) => (
              <label key={unit}>
                {unit === 'kcal' ? 'Calories' : 'Protein · g'}
                <input
                  name={k + unit}
                  type="number"
                  required
                  min="0"
                  defaultValue={last?.[k][unit]}
                />
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <button className="gold">Save food plan</button>
    </form>
  );
}
function Schedule({ date, live, add }) {
  const start = date < config.start ? config.start : addDays(date, 1);
  const previous = Object.assign(
    {},
    ...live.filter((e) => e.type === 'schedule').map((e) => e.days),
  );
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <details className="box">
      <summary>Plan the next seven days</summary>
      <p>
        Up to two lifts, three Muay Thai sessions and two planned rest days earn credit each week.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const map = { ...previous };
          for (const d of days) map[d] = data.get(d) ? [data.get(d)] : [];
          if (add('schedule', { days: map })) e.currentTarget.closest('details').open = false;
        }}
      >
        {days.map((d) => (
          <label className="pair" key={d}>
            {stamp(d)}
            <select
              name={d}
              defaultValue={
                previous[d]?.[0] ?? ([2, 4, 6].includes(new Date(d).getUTCDay()) ? 'muaythai' : '')
              }
            >
              <option value="">Flexible</option>
              <option value="muaythai">Muay Thai</option>
              <option value="lift">Lift</option>
              <option value="rest">Rest</option>
            </select>
          </label>
        ))}
        <button>Save schedule</button>
      </form>
    </details>
  );
}
function Report({ s, live, open }) {
  const c = s.coverage,
    t = s.trend;
  return (
    <>
      <section className="box">
        <span className="tag">Last seven days</span>
        <h2>
          {c.days
            ? c.closed + ' of ' + c.days + ' closed · ' + c.onTarget + ' on target'
            : 'Coverage starts January 5'}
        </h2>
        <div className="week">
          {Array.from({ length: 7 }, (_, i) => {
            const d = addDays(s.date, i - 7),
              v = dayView(live, d, s.date);
            const mark =
              d < config.start || v.unwell
                ? '–'
                : v.state === 'missing'
                  ? '·'
                  : v.state === 'open'
                    ? '○'
                    : v.kcal >= 1900 && v.kcal <= 2100 && v.protein >= 170
                      ? '✓'
                      : '●';
            return (
              <button
                key={d}
                aria-label={stamp(d) + ' ' + v.state}
                className={mark === '✓' ? 'hit' : mark === '·' ? 'missing' : ''}
                onClick={() => open(d)}
              >
                {stamp(d).slice(0, 2)}
                <b>{mark}</b>
              </button>
            );
          })}
        </div>
        <p>✓ On target　● Closed　○ Open　· Missing</p>
        <p>
          {c.closed >= 5
            ? 'Weekly goal reached. Keep the same plan.'
            : c.missing
              ? 'Start with your next meal. No backfill needed.'
              : 'Focus on closing today with actual totals.'}
        </p>
      </section>
      <section className="box">
        <span className="tag">Weight trend · 28 days</span>
        <h2>{t.rate == null ? 'Learning your pattern' : t.rate + ' lb / week'}</h2>
        <p>
          {t.rate == null
            ? 'More weigh-ins are needed.'
            : t.low + ' to ' + t.high + ' lb / week · ' + t.status}{' '}
          · {t.weighIns} readings
        </p>
      </section>
      <History s={s} live={live} open={open} />
      <section className="box">
        <span className="tag">Fighter progress</span>
        <h2>{s.weekXp?.total ?? 0} XP this campaign week</h2>
        <p>
          {s.training?.credited ?? 0} training credits · {s.training?.restCredited ?? 0} planned
          recovery credits
        </p>
      </section>
    </>
  );
}
function Clocks() {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => set(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return <Countdowns now={now} />;
}
export default function Dashboard() {
  const [now, tick] = useState(time);
  const [events, replace] = useState(() => {
    try {
      return read();
    } catch {
      return null;
    }
  });
  const [error, fail] = useState('');
  const [notice, tell] = useState('');
  const [tab, go] = useState(location.hash.startsWith('#log=') ? 1 : 0);
  const [initial, init] = useState(() =>
    location.hash.startsWith('#log=') ? ingest(location.hash, { today: today() }) : null,
  );
  const [choice, choose] = useState(null);
  const [included, setIncluded] = useState(null);
  const [checked, setChecked] = useState(null);
  const [planning, plan] = useState(false);
  const s = useMemo(() => evaluate({ now, events: events ?? [], choice, included }), [events, now, choice, included]);
  const live = useMemo(() => fold(events ?? []).live, [events]);
  const d = dayView(live, s.date, s.date);
  const next = deadlines.find((m) => m.end > Date.now());
  const days = next
    ? Math.round((Date.parse(next.date) - Date.parse(todayInDallas(Date.now()))) / 86400000)
    : 0;
  const prep = s.phase === 'prep',
    paused = !s.target;
  const planDate = prep ? config.start : s.date;
  const training = live
    .filter(
      (e) => e.type === 'schedule' && e.days[planDate] && local(e.at, config.zone).date < planDate,
    )
    .at(-1)?.days[planDate]?.[0];
  const food = dayView(live, planDate, s.date).plan;
  function nav(n) {
    go(n);
    plan(false);
    choose(null);
    init(null);
    tell('');
    if (location.hash.startsWith('#log='))
      history.replaceState(null, '', location.pathname + location.search);
    window.scrollTo(0, 0);
  }
  function open(date) {
    nav(1);
    if (date) init({ date, rejected: [], needsConfirmation: {} });
  }
  function commit(batch) {
    try {
      if (!batch.length) return false;
      if (!events) throw Error('Storage unavailable');
      replace(save(batch));
      tick(time());
      fail('');
      tell('Saved on this device');
      return true;
    } catch (e) {
      fail(e.message);
      return false;
    }
  }
  function add(type, values = {}, date = s.date) {
    return commit([
      {
        id: crypto.randomUUID(),
        type,
        date,
        at: time(),
        source: 'dashboard',
        confirmed: true,
        ...values,
      },
    ]);
  }
  useEffect(() => {
    const onResume = () => tick(time());
    window.addEventListener('roadResume', onResume);
    const id = setInterval(onResume, 15000);
    const refresh = () => {
      try {
        replace(read());
      } catch {
        fail('Unable to read saved records.');
      }
    };
    const link = () => {
      if (location.hash.startsWith('#log=')) {
        init(ingest(location.hash, { today: today() }));
        go(1);
      }
    };
    window.addEventListener('storage', refresh);
    window.addEventListener('hashchange', link);
    return () => {
      window.removeEventListener('roadResume', onResume);
      clearInterval(id);
      window.removeEventListener('storage', refresh);
      window.removeEventListener('hashchange', link);
    };
  }, []);
  useEffect(() => {
    choose(null);
  }, [s.date]);
  const banner = s.banner?.id === 'LOSS_SUSTAINED' ? null : s.banner;
  const answer = (k) => {
    setIncluded(null);
    if (add('call', { choice: k })) choose(k);
  };
  const actions = (
    <div className="answers">
      {Object.entries(labels).map(([k, v]) => (
        <button key={k} onClick={() => answer(k)}>
          {v}
        </button>
      ))}
    </div>
  );
  const main = s.primary;
  const eaten = live.filter((e) => e.date === s.date && e.type === 'eaten').map((e) => e.kind);
  const yesterday = addDays(s.date, -1);
  const holdPrior = window.RoadHealth && checked !== yesterday;
  const prior = dayView(live, yesterday, s.date);
  const isCall = s.callButtons.length > 0;
  return (
    <main className="road">
      <header className="row">
        <div>
          <span className="tag">Road to 40　/　{stamp(s.date)}</span>
          <div>{next ? next.name + ' · ' + days + ' days' : 'Campaign complete'}</div>
        </div>
        <span className="tag">{enabled ? 'Check sync in Intel' : 'Saved locally'}</span>
      </header>

      {!!events?.bad?.length && (
        <aside>Skipped {events.bad.length} damaged records. Export raw backup in Intel.</aside>
      )}
      {(!events || error) && (
        <p role="alert">{error || 'Unable to read local records. Editing paused.'}</p>
      )}
      {!!s.conflicts.length && (
        <p role="alert">
          {s.conflicts.length} conflicting edits. Check the latest totals before closing.
        </p>
      )}
      {tab === 0 && !planning && banner && <aside><b>{banner.headline}</b> {banner.body}</aside>}
      <Health checked={setChecked} commit={commit} live={live} date={s.date}
        target={s.target} visible={tab === 0 && !planning && !paused}
        reviewDay={() => open()} />
      {tab === 0 && !planning && (
        <>

          <section className="box lead">
            <div className="hero">
              <img src={import.meta.env.BASE_URL + 'avatar.jpg'} alt="Fighter avatar" />
              <div>
                <span className="tag">
                  {paused
                    ? 'Recovery'
                    : choice
                      ? 'Corner advice'
                      : prep
                        ? 'Preseason'
                        : s.phase === 'call'
                          ? 'Afternoon check-in'
                          : s.phase}
                </span>
                <h1>{main.headline}</h1>
              </div>
            </div>
            <p>
              {eaten.includes('dinner') && main.id === 'CALL_DONE'
                ? 'Dinner checked in. Close your day when ready.'
                : main.id === 'R_OFFPLAN' && evening(now)
                  ? 'Log it roughly in MacroFactor and move on. Tomorrow’s target stays the same.'
                  : main.body}
            </p>
            {main.id === 'CHECK_INCLUDED' && <div className="pair">
              {[[],['snack'],['dinner'],['snack','dinner']].map(meals=>
                <button key={meals.join()} onClick={()=>setIncluded({
                  id:live.filter(e=>e.date===s.date && e.type==='total').at(-1)?.id, meals
                })}>{meals.join(' + ') || 'Neither'}</button>)}
            </div>}
            {!paused && main.id !== 'CHECK_INCLUDED' && choice === 'hungry' && food && (
              <div className="pair">
                {['snack', 'dinner'].map((k) => (
                  <button
                    key={k}
                    disabled={prep || eaten.includes(k)}
                    onClick={() => {
                      if (add('eaten', { kind: k })) {
                        choose(null);
                        tell('Meal checked off. Update your running totals separately.');
                      }
                    }}
                  >
                    {food[k].name} · {food[k].kcal} kcal
                    <br />
                    {eaten.includes(k) ? '✓ Eaten' : 'Mark eaten'}
                  </button>
                ))}
              </div>
            )}
            {!paused && choice === 'offplan' && !evening(now) && (
              <p>Log it roughly in MacroFactor.</p>
            )}
            {main.note && <p>{holdPrior && prior.state==='open' ? 'Refresh MacroFactor before closing yesterday, or verify totals in Daily log.' : main.note}</p>}
            {!paused && !holdPrior && main.note && prior.state === 'open' && prior.kcal != null && (
              <FinishDay previous now={now} kcal={prior.kcal} protein={prior.protein}
                onClick={() => {
                  const latest = dayView(fold(read()).live, yesterday, s.date);
                  if (today() !== s.date || latest.state !== 'open' ||
                    latest.kcal !== prior.kcal || latest.protein !== prior.protein) {
                    replace(read());
                    tick(time());
                    return;
                  }
                  add('close', {}, yesterday);
                }} />
            )}
            {paused ? (
              <button className="gold" onClick={() => add('resume')}>
                I feel better
              </button>
            ) : choice ? (
              <>
                {choice === 'scale' && s.trend.rate != null && (
                  <p>
                    {s.trend.low} to {s.trend.high} lb / week
                  </p>
                )}
                <button className="gold" onClick={() => choose(null)}>
                  Got it
                </button>
              </>
            ) : (
              d.state !== 'closed' && (
                <>
                  {food && (
                    <div className="meals">
                      <b>{food.snack.name}</b> · {food.snack.kcal} kcal
                      <br />
                      {food.dinner.name} · {food.dinner.kcal} kcal
                    </div>
                  )}
                  {isCall ? (
                    actions
                  ) : prep || s.phase === 'morning' ? (
                    <button className="gold" onClick={() => plan(true)}>
                      {food ? 'Edit' : 'Plan'} {prep ? 'Jan 5' : 'today'} · snack & dinner
                    </button>
                  ) : (
                    <button className="gold" onClick={() => open()}>
                      Review daily log
                    </button>
                  )}
                  {!isCall && (
                    <details>
                      <summary>Need help right now?</summary>
                      {actions}
                    </details>
                  )}
                  <button className="quiet" onClick={() => add('unwell')}>
                    I feel unwell
                  </button>
                </>
              )
            )}
          </section>
          {!paused && (
            <>
              <div>
                <button onClick={() => plan(true)}>{food ? 'Edit meal plan' : 'Meal plan'}</button>
              </div>
              {training && (
                <p>
                  Planned {prep ? 'for Jan 5' : 'today'} ·{' '}
                  {{ lift: 'Strength', muaythai: 'Muay Thai', rest: 'Recovery' }[training]}
                </p>
              )}
              <Schedule date={s.date} live={live} add={add} />
            </>
          )}
          <Profile live={live} today={s.date} />
          <Clocks />
        </>
      )}
      {tab === 0 && planning && (
        <Plan date={planDate} live={live} add={add} done={() => plan(false)} />
      )}
      {tab === 1 && (
        <Journal now={now}
          checked={checked}
          key={(initial?.id || '') + (initial?.date || s.date)}
          refresh={replace}
          initial={initial}
          events={events ?? []}
          live={live}
          today={s.date}
          exit={(saved) => {
            nav(0);
            if (saved) tell('Saved on this device');
          }}
          commit={commit}
        />
      )}
      {tab === 2 && !paused && <Report s={s} live={live} open={open} />}
      <div hidden={tab !== 2}>
        <Connection events={events ?? []} replace={replace} commit={commit} />
      </div>
      {notice && <p role="status">{notice}</p>}
      <nav>
        {[Radio, NotebookPen, Activity].map((Icon, i) => (
          <button key={i} aria-current={tab === i ? 'page' : undefined} onClick={() => nav(i)}>
            <Icon size={18} />
            {['Today', 'Daily log', 'Intel'][i]}
          </button>
        ))}
      </nav>
    </main>
  );
}
