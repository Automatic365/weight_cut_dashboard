import { deadlines, midnight, plan, remaining } from '../campaign';
import { Flag } from 'lucide-react';

const start = midnight(plan.start);
export default function Countdowns({ now }: { now: number }) {
  const next = deadlines.find((m) => m.end > now);
  return (
    <section className="clocks" aria-label="Campaign countdowns">
      {deadlines.map((m) => {
        const active = next === m;
        const elapsed = Math.min(100, Math.max(0, (100 * (now - start)) / (m.end - start)));
        return (
          <article key={m.date} className={active ? 'focus-clock' : ''}>
            <div className="eyebrow flex items-center gap-2">
              <Flag size={14} />
              {m.type}
            </div>
            <h2>{m.name}</h2>
            <time dateTime={m.date}>
              {new Date(m.date).toLocaleDateString('en-US', {
                timeZone: 'UTC',
                month: 'long',
                day: 'numeric',
                year: 'numeric',
              })}
            </time>
            {now >= m.end ? (
              <strong className="block mt-4">Milestone reached</strong>
            ) : (
              <div role="timer" className="digits">
                {remaining(m.end, now).map((n, i) => (
                  <div key={i}>
                    <b>{n}</b>
                    <small>{['Days', 'Hours', 'Min', 'Sec'][i]}</small>
                  </div>
                ))}
              </div>
            )}
            <progress aria-label={m.name + ' elapsed time'} max={100} value={elapsed} />
            {active && (
              <small>
                {now < start ? 'Campaign begins Jan 5' : elapsed.toFixed(1) + '% of campaign time used'}{' '}
                · Central time
              </small>
            )}
          </article>
        );
      })}
    </section>
  );
}
