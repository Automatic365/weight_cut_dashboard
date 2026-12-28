import type { DayEntry } from './types';
import { DATA_YEAR } from './config';

export const plan = {
  zone: 'America/Chicago',
  start: '2027-01-05',
  calories: 2000,
  tolerance: 100,
  protein: 170,
  sleep: 7,
  goal: 155,
  minimumSamples: 4,
  adherence: 0.8,
  training: [2, 4, 6],
  xp: 10,
  level: 200,
  milestones: [
    { name: 'Great Wolf Lodge', date: '2027-03-01', type: 'Checkpoint · Tentative' },
    { name: 'April getaway', date: '2027-04-18', type: 'Primary objective' },
    { name: '40th birthday', date: '2027-06-22', type: 'Final objective' },
  ],
};
export const finish = plan.milestones[plan.milestones.length - 1].date;
const day = 86400000;
const local = new Intl.DateTimeFormat('sv-SE', {
  timeZone: plan.zone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
export const todayInDallas = (now: number) => local.format(now);
export function midnight(date: string) {
  // Resolve the offset at local midnight, including on DST change days.
  let instant = Date.parse(date);
  const clock = new Intl.DateTimeFormat('en-US', {
    timeZone: plan.zone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hourCycle: 'h23',
    hour: 'numeric',
    minute: 'numeric',
  });
  for (let i = 0; i < 2; i++) {
    const parts = Object.fromEntries(clock.formatToParts(instant).map((p) => [p.type, Number(p.value)]));
    instant +=
      Date.parse(date) - Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  }
  return instant;
}
export const deadlines = plan.milestones.map((m) => ({ ...m, end: midnight(m.date) }));
export function remaining(end: number, now: number) {
  const s = Math.max(0, Math.ceil((end - now) / 1000));
  return [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60].map((n) =>
    String(n).padStart(2, '0'),
  );
}
export const iso = (d: DayEntry) => d.isoDate ?? DATA_YEAR + '-' + d.date.replace('/', '-');
export type Checks = Record<string, { lift?: boolean; activity?: boolean }>;
export function objectives(date: string, checks: Checks, row?: DayEntry) {
  const training = plan.training.includes(new Date(date).getUTCDay());
  const nutrition = !!row?.calories && caloriesOnTarget(row.calories);
  return [
    {
      label: 'Calories',
      target: plan.calories + ' ± ' + plan.tolerance,
      value: row?.calories || null,
      done: nutrition,
      stat: 'Discipline',
    },
    {
      label: 'Protein',
      target: plan.protein + ' g',
      value: row?.protein,
      done: (row?.protein ?? 0) >= plan.protein,
      stat: 'Discipline',
    },
    {
      label: 'Sleep',
      target: plan.sleep + ' h',
      value: row?.sleep,
      done: (row?.sleep ?? 0) >= plan.sleep,
      stat: 'Recovery',
    },
    {
      label: 'Nutrition log',
      target: 'Calories + protein',
      done: !!row?.calories && row.protein != null,
      stat: 'Consistency',
    },
    {
      label: training ? 'Muay Thai' : 'Walk or cardio',
      target: 'Check off',
      key: 'activity' as const,
      done: checks[date]?.activity ?? !!row?.activity,
      stat: 'Conditioning',
    },
    {
      label: 'Strength session',
      target: 'On lifting days',
      key: 'lift' as const,
      done: checks[date]?.lift ?? !!row?.lift,
      stat: 'Strength',
    },
  ];
}
const caloriesOnTarget = (n: number) => Math.abs(n - plan.calories) <= plan.tolerance;
export function nutritionStatus(row: DayEntry): DayEntry['status'] {
  if (!row.calories || row.protein == null) return 'Pending';
  return caloriesOnTarget(row.calories) && row.protein >= plan.protein ? 'Pass' : 'Fail';
}

export function summary(rows: DayEntry[], today: string, checks: Checks) {
  const logs = new Map(
    rows
      .filter((r) => iso(r) >= plan.start && iso(r) < finish && iso(r) <= today)
      .map((r) => [iso(r), r]),
  );
  const totals: Record<string, number> = {
    Discipline: 0,
    Strength: 0,
    Conditioning: 0,
    Recovery: 0,
    Consistency: 0,
  };
  const asOf = Math.min(Date.parse(today), Date.parse(finish) - day);
  const weekly = [0, 0, 0],
    count = [0, 0, 0];
  const wins: string[] = [];
  let upcoming = '',
    streak = 0,
    longest = 0,
    totalLogged = 0,
    lifts = 0,
    cardio = 0,
    priorNavel: number | null = null;
  let weekLifts = 0,
    weekCardio = 0,
    weekSleep = 0,
    nights = 0;
  let logged = 0,
    hits = 0,
    abdomen: number | null = null,
    abdomenDate = '';
  for (let time = Date.parse(plan.start); time <= asOf; time += day) {
    const date = new Date(time).toISOString().slice(0, 10);
    const row = logs.get(date);
    const tasks = objectives(date, checks, row);
    for (const task of tasks) if (task.done) totals[task.stat] += plan.xp;

    const week = Math.floor((asOf - time) / (7 * day));
    if (row?.waistNavel) {
      abdomen = row.waistNavel;
      abdomenDate = date;
      if (week > 0 && week < 3) priorNavel = abdomen;
    }
    if (row?.upcomingBossName) upcoming = row.upcomingBossName;
    if (row?.isBossFight) {
      if (row.bossOutcome === 'pass' && (row.bossName || upcoming)) wins.push(row.bossName || upcoming);
      upcoming = '';
    }
    if (tasks[3].done) {
      totalLogged++;
      streak++;
      longest = Math.max(longest, streak);
    } else if (date !== today) streak = 0;
    if (tasks[4].done) {
      cardio++;
      if (!week) weekCardio++;
    }
    if (tasks[5].done) {
      lifts++;
      if (!week) weekLifts++;
    }
    if (!week && row?.sleep != null) {
      weekSleep += row.sleep;
      nights++;
    }
    if (week < 3 && row?.weight) {
      weekly[week] += row.weight;
      count[week]++;
    }
    if (!week && row && tasks[3].done) {
      logged++;
      if (nutritionStatus(row) === 'Pass') hits++;
    }
  }
  const avg = count[0] ? weekly[0] / count[0] : null;
  const delta =
    avg != null && Math.min(count[0], count[1]) >= plan.minimumSamples
      ? avg - weekly[1] / count[1]
      : null;
  const next = deadlines.find((m) => m.date > today);
  const projection =
    next && delta != null && avg != null
      ? avg + (delta * (Date.parse(next.date) - asOf)) / (7 * day)
      : null;
  const plateau =
    delta != null &&
    count[2] >= plan.minimumSamples &&
    Math.abs(delta) < 0.2 &&
    Math.abs(weekly[1] / count[1] - weekly[2] / count[2]) < 0.2;
  const shrinking = abdomen != null && priorNavel != null && abdomen < priorNavel;
  const readiness =
    projection == null
      ? 'Awaiting trend'
      : projection <= plan.goal
        ? 'On pace for ' + plan.goal + ' lb'
        : 'Above ' + plan.goal + ' lb reference';
  const achievements = [
    [totalLogged >= 1, 'First check-in'],
    [longest >= 7, 'Seven straight logs'],
    [lifts >= 5, 'Five lifts'],
    [cardio >= 10, 'Ten conditioning sessions'],
    [totalLogged >= 30, 'Thirty logs'],
  ] as const;
  const directive =
    today < plan.start
      ? 'Prep your first week and set aside your 4 PM snack. Tracking begins January 5.'
      : !next
        ? 'Campaign complete. Review your results in Intelligence.'
        : upcoming
          ? 'Plan meals around ' + upcoming + ' and confirm the outcome in your handoff.'
          : !logs.has(today)
            ? 'Open Daily log to record today’s check-in.'
            : logs.get(today)?.adjustedCalories != null && !logs.get(today)?.calories
              ? 'Only adjusted calories arrived. Add the raw total in Daily log.'
              : logged < 4
                ? 'Log calories and protein for at least four days this week to assess execution.'
                : hits / logged < plan.adherence
                  ? 'Review the days outside your targets and plan tomorrow’s meals.'
                  : delta == null
                    ? 'Build two weeks of weigh-ins before judging the trend.'
                    : nights >= 4 && weekSleep / nights < plan.sleep
                      ? 'Sleep averaged ' +
                        (weekSleep / nights).toFixed(1) +
                        ' h. Protect tonight’s recovery window.'
                      : delta >= -0.2 && shrinking
                        ? 'Abdomen is down while scale progress is slow. Keep the routine and recheck next week.'
                        : plateau
                          ? 'Three weekly averages are nearly flat. Review portions, training and measurements before changing targets.'
                          : delta < 0
                            ? 'Your weekly average is falling. Keep the current routine.'
                            : 'Compare your abdomen measurements and training notes before changing the plan.';
  return {
    achievements,
    weekLifts,
    weekCardio,
    nights,
    weekSleep,
    readiness,
    plateau,
    wins,
    upcoming,
    streak,
    longest,
    lifts,
    cardio,
    totalLogged,
    totals,
    xp: Object.values(totals).reduce((a, b) => a + b, 0),
    avg,
    delta,
    abdomen,
    abdomenDate,
    logged,
    hits,
    projection,
    next,
    directive,
    tasks: objectives(today, checks, logs.get(today)),
  };
}
