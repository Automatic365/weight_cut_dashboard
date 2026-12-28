import { useMemo } from 'react';
import { weekXp, addDays } from './engine.mjs';
import { config } from './config.mjs';
export function Profile({ live, today }) {
  const xp = useMemo(() => {
    let total = 0;
    const rows = live.filter((e) => e.date >= config.start || e.type === 'schedule');
    for (let d = config.start; d <= today && d <= config.end; d = addDays(d, 7))
      total += weekXp(rows, d, today, config).total;
    return total;
  }, [live, today]);
  return (
    <section className="box hero">
      <img src={import.meta.env.BASE_URL + 'avatar.jpg'} alt="Apex" />
      <div className="grow">
        <span className="tag">APEX · Level {1 + Math.floor(xp / 200)}</span>
        <h2>{xp} XP</h2>
        <progress max="200" value={xp % 200} />
        <p>{200 - (xp % 200)} XP to level up</p>
      </div>
    </section>
  );
}
const decisions = {
  LOW_COVERAGE: 'Close five days this week. Start with today.',
  MAINTAIN: 'Review your maintenance plan.',
  KEEP: 'Keep your current routine.',
  CHECK_LOGGING: 'Check portions and missing entries.',
  OFFER_ONE_CHANGE: 'Choose one habit to make easier this week.',
  UNCLEAR_KEEP: 'The trend is unclear. Keep your current plan.',
  TOO_FAST: 'Review your pace this week. Stay at the upper end of your planned range.',
};
export function History({ s, live, open }) {
  const metrics = [
    ['weight', 'Weight', 'lb'],
    ['waist', 'Abdomen (navel)', 'inches'],
    ['above', 'Waist (+2″)', 'inches'],
    ['below', 'Below (−2″)', 'inches'],
    ['sleep', 'Sleep', 'hours'],
  ];
  return (
    <section className="box">
      <span className="tag">Weekly focus</span>
      <p>{decisions[s.review] ?? 'Track a few more days to establish your trend.'}</p>
      <span className="tag">Latest vs previous</span>
      {metrics.map(([type, label, unit]) => {
        const rows = [
          ...new Map(
            live.filter((e) => e.type === type && e.date <= s.date).map((e) => [e.date, e]),
          ).values(),
        ].sort((a, b) => a.date.localeCompare(b.date));
        const last = rows.at(-1)?.[unit],
          prev = rows.at(-2)?.[unit],
          delta = last - prev;
        return (
          <div key={type}>
            <div className="row">
              <span>{label}</span>
              <b>
                {last == null ? '—' : last + ' ' + unit}{' '}
                {prev != null && (
                  <em>
                    {delta > 0 ? '+' : ''}
                    {+delta.toFixed(2)}
                  </em>
                )}
              </b>
            </div>
            {rows.length > 1 && (
              <details>
                <summary>History</summary>
                {rows
                  .slice()
                  .reverse()
                  .map((e) => (
                    <p key={e.id}>
                      {e.date} · {e[unit]} {unit}
                    </p>
                  ))}
              </details>
            )}
          </div>
        );
      })}
      <details>
        <summary>Journal history</summary>
        {[...new Set(live.map((e) => e.date))]
          .sort()
          .reverse()
          .map((d) => (
            <button key={d} onClick={() => open(d)}>
              {d} ·{' '}
              {live.filter((e) => e.date === d && e.type === 'notes').at(-1)?.text || 'Open log'}
            </button>
          ))}
      </details>
    </section>
  );
}
