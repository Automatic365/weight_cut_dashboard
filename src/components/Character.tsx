import { ShieldCheck, Trophy, Swords } from 'lucide-react';
import { plan, type summary } from '../campaign';
const sources: Record<string, string> = {
  Discipline: 'Calories and protein',
  Strength: 'Lifting',
  Conditioning: 'Cardio or Muay Thai',
  Recovery: 'Sleep',
  Consistency: 'Complete nutrition logs',
};
export default function Character({ state: s }: { state: ReturnType<typeof summary> }) {
  const level = 1 + Math.floor(s.xp / plan.level);
  const largest = Math.max(plan.level, ...Object.values(s.totals));
  return (
    <div className="grid gap-4 md:grid-cols-5">
      <section className="panel md:col-span-3">
        <div className="eyebrow">Fighter profile · Road to 40</div>
        <div className="flex items-center gap-4 my-6">
          <img
            className="badge object-cover"
            alt="Fighter portrait"
            src={import.meta.env.BASE_URL + 'avatar.jpg'}
          />
          <div>
            <h2>Jason Hanna</h2>
            <span className="text-orange-300">
              Level {level} · {s.xp} XP
            </span>
          </div>
        </div>
        <progress max={plan.level} value={s.xp % plan.level} aria-label="Level progress" />
        <p>
          {plan.level - (s.xp % plan.level)} XP to level {level + 1}
        </p>
        {Object.entries(s.totals).map(([stat, xp]) => (
          <div className="mt-5" key={stat}>
            <div className="flex justify-between">
              <b>{stat}</b>
              <span>{xp} XP</span>
            </div>
            <progress aria-label={stat} max={largest} value={xp} />
            <small>{sources[stat]}</small>
          </div>
        ))}
        <p className="mt-5 text-sm">
          Each completed objective earns {plan.xp} XP. A missed day costs no XP.
        </p>
      </section>
      <aside className="space-y-4 md:col-span-2">
        <section className="panel">
          <div className="eyebrow">Logging streak</div>
          <h2>{s.streak} days</h2>
          <small>Personal best · {s.longest} days</small>
        </section>
        <section className="panel">
          <div className="eyebrow">Achievements</div>
          {s.achievements.map(([won, title]) => (
            <div key={title} className={'task ' + (won ? 'text-amber-300' : 'text-slate-400')}>
              {won ? <Trophy size={18} /> : <ShieldCheck size={18} />}
              {title}
              <small className="ml-auto">{won ? 'Earned' : 'Locked'}</small>
            </div>
          ))}
        </section>
        <section className="panel">
          <div className="eyebrow flex gap-2">
            <Swords size={16} />
            Boss encounters
          </div>
          <h2>{s.upcoming || 'No upcoming event'}</h2>
          {s.wins.map((name, i) => (
            <p key={i}>✓ {name}</p>
          ))}
          <small>Wins require an explicit passing outcome in the daily log.</small>
        </section>
      </aside>
    </div>
  );
}
