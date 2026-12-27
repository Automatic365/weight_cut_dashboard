import { CheckCircle2, Circle, Radio } from 'lucide-react';
import { plan, type summary } from '../campaign';
interface Props {
  state: ReturnType<typeof summary>;
  active: boolean;
  today: string;
  warning: boolean;
  toggle: (field: 'lift' | 'activity') => void;
  onCharacter: () => void;
}
export default function CommandCenter({ state: s, active, today, warning, toggle, onCharacter }: Props) {
  const stats = [
    [
      '7-day average',
      s.avg == null ? '—' : s.avg.toFixed(1) + ' lb',
      s.delta == null ? 'Weekly trend pending' : s.delta.toFixed(1) + ' lb vs prior week',
    ],
    [
      'Abdomen (navel)',
      s.abdomen == null ? '—' : s.abdomen.toFixed(2) + '″',
      s.abdomenDate || 'Awaiting measurement',
    ],
    [
      '7-day adherence',
      s.logged ? Math.round((s.hits / s.logged) * 100) + '%' : '—',
      s.hits + ' of ' + s.logged + ' logged days on target',
    ],
    [
      'Projected weight',
      s.projection == null ? '—' : s.projection.toFixed(1) + ' lb',
      s.projection == null ? 'Needs 4 weigh-ins each week' : 'At ' + s.next?.name + ' · linear estimate',
    ],
  ];
  return (
    <>
      {' '}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {stats.map(([title, value, detail]) => (
          <article className="panel" key={title}>
            <small>{title}</small>
            <h2>{value}</h2>
            <small>{detail}</small>
          </article>
        ))}
      </div>
      <div className="grid md:grid-cols-5 gap-4">
        <section className="panel md:col-span-3">
          <h2>
            {active ? 'Today’s mission' : today < plan.start ? 'Mission preview' : 'Campaign closed'}
          </h2>
          {s.tasks.map((task) => (
            <div key={task.label} className="task">
              {task.key ? (
                <input
                  type="checkbox"
                  disabled={!active}
                  aria-label={task.label}
                  checked={task.done}
                  onChange={() => toggle(task.key!)}
                />
              ) : task.done ? (
                <CheckCircle2 size={18} color="#63e6be" aria-label="Complete" />
              ) : (
                <Circle size={18} color="#71869c" aria-label="Pending" />
              )}
              {task.label}
              <small className="ml-auto">
                {task.value != null ? task.value + ' / ' : ''}
                {task.target}
              </small>
            </div>
          ))}
          <small>
            {warning
              ? 'Unable to save. Refresh and try again.'
              : 'Use Daily log to add measurements or correct an entry.'}
          </small>
        </section>
        <section className="panel md:col-span-2">
          <div className="eyebrow flex gap-2">
            <Radio size={16} />
            Coach’s directive
          </div>
          {s.next && (
            <p className="mt-4 text-sm text-slate-300">
              {s.next.name} · {s.readiness}
            </p>
          )}
          <p className="text-xl my-5">{s.directive}</p>
          <button className="flex items-center gap-3 w-full text-left border-t border-slate-700 pt-4" onClick={onCharacter}>
            <img className="rounded-xl object-cover w-16 h-16" alt="" src={import.meta.env.BASE_URL + 'avatar.jpg'} />
            <span className="flex-1">
              <span className="text-orange-300">Level {1 + Math.floor(s.xp / plan.level)} · {s.xp} XP →</span>
              <progress aria-label="Level progress" value={s.xp % plan.level} max={plan.level} />
              <small>{plan.level - s.xp % plan.level} XP to next level</small>
            </span>
          </button>
        </section>
      </div>
    </>
  );
}
