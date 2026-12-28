// Adapted from Road to 40 coaching package 1.1. Keep comparisons independent of delivery order.
import { config as defaults } from './config.mjs';

const DAY = 86400000;
const ms = (d) => Date.parse(d);
export const addDays = (d, n) => new Date(ms(d) + n * DAY).toISOString().slice(0, 10);
const diff = (a, b) => Math.round((ms(a) - ms(b)) / DAY);
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const median = (a) => {
  const s = [...a].sort((x, y) => x - y),
    m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const round = (n, p = 2) => (n == null ? null : Math.round(n * 10 ** p) / 10 ** p + 0);

export function local(now, zone, rollover = 4) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
    })
      .formatToParts(new Date(now))
      .map((x) => [x.type, x.value]),
  );
  const date = `${p.year}-${p.month}-${p.day}`,
    hour = Number(p.hour);
  // The log day rolls over at 4 AM, so closing out at 12:30 AM still belongs to the evening before.
  return { date: hour < rollover ? addDays(date, -1) : date, hour };
}

// Same events in any order, any number of times, must give the same result.
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export const canonical = (value) =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );
export const identity = (e) => {
  if (e.source !== 'link') return canonical(e);
  const { at, replaces, ...payload } = e;
  return canonical(payload);
};
export function fold(events) {
  const byId = new Map(),
    conflicts = new Set();
  const newer = (a, b) =>
    ms(a.at) - ms(b.at) || compare(a.id, b.id) || compare(canonical(a), canonical(b));
  for (const e of [...events].sort(newer)) {
    const seen = byId.get(e.id);
    if (seen && identity(seen) === identity(e)) continue;
    if (seen && canonical(seen) !== canonical(e)) {
      conflicts.add(e.id);
      if (newer(e, seen) > 0) byId.set(e.id, e);
    } else byId.set(e.id, e);
  }
  const rivals = new Map();
  for (const e of byId.values())
    if (e.replaces && e.confirmed !== false)
      rivals.set(e.replaces, [...(rivals.get(e.replaces) ?? []), e]);
  const dead = new Set(rivals.keys());
  for (const id of dead) conflicts.delete(id);
  for (const [target, list] of rivals)
    if (list.length > 1) {
      if (!rivals.has(list.sort(newer).at(-1).id)) conflicts.add(target);
      list
        .sort(newer)
        .slice(0, -1)
        .forEach((e) => dead.add(e.id));
    }
  const live = [...byId.values()]
    .filter((e) => !dead.has(e.id) && e.type !== 'void' && e.confirmed !== false)
    .sort(newer);
  return {
    live,
    conflicts: [...conflicts].sort(),
    unconfirmed: [...byId.values()]
      .filter((e) => e.confirmed === false && !dead.has(e.id))
      .map((e) => e.id)
      .sort(),
  };
}

const last = (list) => list[list.length - 1];
export function dayView(live, date, today) {
  const on = live.filter((e) => e.date === date),
    of = (t) => on.filter((e) => e.type === t);
  const total = last(of('total')),
    closed = of('close').length > 0;
  const state = closed ? 'closed' : date === today ? 'open' : total ? 'open' : 'missing';
  return {
    date,
    state,
    kcal: total?.kcal ?? null,
    protein: total?.protein ?? null,
    plan: last(of('plan')) ?? null,
    call: last(of('call')) ?? null,
    checkedIn: on.length > 0,
    // A pause lasts until he says he feels better.
    unwell:
      last(live.filter((e) => e.date <= date && ['unwell', 'resume'].includes(e.type)))?.type ===
      'unwell',
  };
}

export function estimateTrend(live, today, c) {
  const t = c.trend,
    day = diff(today, c.start) + 1;
  const byDate = new Map(
    live
      .filter(
        (e) =>
          e.type === 'weight' && diff(today, e.date) >= 0 && diff(today, e.date) < t.windowDays,
      )
      .map((e) => [e.date, e.lb]),
  );
  const pts = [...byDate].map(([d, y]) => [diff(d, today), y]).sort((a, b) => a[0] - b[0]);
  const base = { status: 'learning', rate: null, low: null, high: null, weighIns: pts.length };
  if (day < t.minDay || pts.length < t.minWeighIns || last(pts)[0] - pts[0][0] < t.minSpanDays)
    return base;
  const mx = mean(pts.map((p) => p[0])),
    my = mean(pts.map((p) => p[1]));
  const sxx = pts.reduce((s, [x]) => s + (x - mx) ** 2, 0),
    b = pts.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0) / sxx;
  const sd = Math.max(
    t.minResidualLb,
    Math.sqrt(pts.reduce((s, [x, y]) => s + (y - my - b * (x - mx)) ** 2, 0) / (pts.length - 2)),
  );
  const se = (sd / Math.sqrt(sxx)) * Math.sqrt((1 + t.autocorrelation) / (1 - t.autocorrelation));
  const rate = b * 7,
    half = t.z * se * 7;
  return {
    ...base,
    rate: round(rate),
    low: round(rate - half),
    high: round(rate + half),
    status: rate + half < 0 ? 'falling' : rate - half > 0 ? 'rising' : 'unclear',
  };
}

const avg = (live, today, from, to, min) => {
  const m = new Map(
    live
      .filter((e) => e.type === 'weight' && diff(today, e.date) >= from && diff(today, e.date) < to)
      .map((e) => [e.date, e.lb]),
  );
  return m.size >= min ? mean([...m.values()]) : null;
};

// One noisy month can look too fast, so the pace must be over the limit now and a week ago.
export function overPace(live, d, c) {
  const t = estimateTrend(live, d, c),
    a = avg(live, d, 0, 7, c.loss.minSamplesPerWeek);
  return t.rate != null && a != null && t.rate < (-c.loss.sustainedWeekPct / 100) * a;
}
const tooFast = (live, today, c) => [0, -7].every((k) => overPace(live, addDays(today, k), c));

function reviewAt(live, today, c, step = 1) {
  const day = diff(today, c.start) + 1,
    trend = estimateTrend(live, today, c);
  if (day <= 21) return 'LEARNING';
  const span = Math.min(28, day - 1);
  const closed = Array.from({ length: span }, (_, i) =>
    dayView(live, addDays(today, -i - 1), today),
  ).filter((d) => d.state === 'closed').length;
  if (closed / span < c.review.minCoverage) return 'LOW_COVERAGE';
  const a = avg(live, today, 0, 7, c.loss.minSamplesPerWeek);
  if (tooFast(live, today, c)) return 'TOO_FAST';
  if (a != null && a <= c.goalWeight) return 'MAINTAIN';
  const w = (f, t) =>
    live
      .filter((e) => e.type === 'waist' && diff(today, e.date) >= f && diff(today, e.date) < t)
      .map((e) => e.inches);
  const recent = w(0, 14),
    before = w(14, 28);
  const waist = recent.length >= 2 && before.length >= 2 ? median(recent) - median(before) : null;
  if (trend.status === 'falling' || (waist != null && waist <= c.review.waistImproved))
    return 'KEEP';
  if (
    day >= 29 &&
    trend.weighIns >= c.review.minStallWeighIns &&
    trend.rate > c.review.stallRate &&
    waist != null
  ) {
    if (
      step === 1 &&
      ['CHECK_LOGGING', 'OFFER_ONE_CHANGE'].includes(reviewAt(live, addDays(today, -7), c, 2))
    )
      return 'OFFER_ONE_CHANGE';
    return 'CHECK_LOGGING';
  }
  return 'UNCLEAR_KEEP';
}

// The weekly training plan. Only a plan made before a day began counts for that day,
// so a missed session can't be relabeled as rest afterward.
function planFor(live, date, c) {
  const s = last(
    live.filter(
      (e) =>
        e.type === 'schedule' && e.days[date] && local(e.at, c.zone, c.phases.morning).date < date,
    ),
  );
  return s ? s.days[date] : null;
}
export function trainingWeek(live, weekStart, today, c) {
  const dates = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    cap = { ...c.xp.weeklyCaps };
  const latest = last(live.filter((e) => e.type === 'schedule' && dates.some((d) => e.days[d])));
  if (latest)
    for (const k of ['lift', 'muaythai'])
      cap[k] = Math.min(
        cap[k],
        dates.filter(
          (d) => latest.days[d]?.includes(k) || (k === 'lift' && latest.days[d]?.length === 0),
        ).length,
      );
  const out = { credited: 0, extra: 0, restCredited: 0, notDone: 0 },
    used = { lift: 0, muaythai: 0 };
  for (const date of dates) {
    if (diff(today, date) < 0) break;
    const plan = planFor(live, date, c),
      day = dayView(live, date, today);
    const kinds = new Set(
      live.filter((e) => e.date === date && e.type === 'session').map((e) => e.kind),
    );
    for (const k of kinds)
      if (used[k] < cap[k]) {
        used[k]++;
        out.credited++;
      } else out.extra++;
    if (
      plan?.includes('rest') &&
      !kinds.size &&
      day.state === 'closed' &&
      out.restCredited < cap.rest
    )
      out.restCredited++;
    // For data only. Never shown to Jason, never moved to another day, never changes a target.
    if (plan && date !== today && !day.unwell)
      out.notDone += plan.filter((k) => k !== 'rest' && !kinds.has(k)).length;
  }
  return out;
}

export function weekXp(live, weekStart, today, c) {
  const x = c.xp,
    out = { close: 0, call: 0, protein: 0, calories: 0, sessions: 0, rest: 0, returned: 0 };
  const training = trainingWeek(live, weekStart, today, c);
  out.sessions = training.credited * x.session;
  out.rest = training.restCredited * x.rest;
  for (let i = 0; i < 7; i++) {
    const date = addDays(weekStart, i);
    if (diff(today, date) < 0) break;
    const d = dayView(live, date, today);
    if (d.call) out.call += x.call;
    if (d.state === 'closed') {
      out.close += x.close;
      if (d.protein != null)
        out.protein += Math.round(
          x.protein *
            Math.min(
              1,
              Math.max(
                0,
                (d.protein - c.protein.creditStartsAt) /
                  (c.protein.target - c.protein.creditStartsAt),
              ),
            ),
        );
      if (d.kcal != null && d.kcal >= c.kcal.min)
        out.calories += Math.round(
          x.calories *
            Math.min(
              1,
              Math.max(0, (c.kcal.creditEndsAt - d.kcal) / (c.kcal.creditEndsAt - c.kcal.max)),
            ),
        );
    }
    if (d.checkedIn && isReturn(live, date, c)) {
      const earlier = Array.from({ length: x.returnCooldownDays }, (_, k) =>
        addDays(date, -k - 1),
      ).some((p) => live.some((e) => e.date === p) && isReturn(live, p, c));
      if (!earlier) out.returned += x.returned;
    }
  }
  return { ...out, total: Object.values(out).reduce((a, b) => a + b, 0) };
}
function gapBefore(live, date, c) {
  const dates = new Set(live.map((e) => e.date));
  if (!live.some((e) => e.date < date && e.date >= c.start && e.type !== 'schedule')) return 0;
  let gap = 0;
  for (let d = addDays(date, -1); ms(d) >= ms(c.start) && !dates.has(d); d = addDays(d, -1)) gap++;
  return gap;
}
const isReturn = (live, date, c) => gapBefore(live, date, c) >= c.gapDays;

const TEXT = {
  PREP: [
    'Get ready for day one',
    'Choose your first snack and dinner. The campaign starts January 5.',
  ],
  PLAN: ['Settle this afternoon now', 'Pick today’s snack and dinner while it’s easy.'],
  PLAN_SET: ['Today is planned', 'Snack and dinner are set. Next stop is the afternoon.'],
  CALL: ['Incoming call', 'How is this afternoon going?'],
  CALL_DONE: ['Call answered', 'Dinner is next, as planned.'],
  CLOSE: ['Close out the day', 'Rough numbers are fine. An honest day counts, whatever the total.'],
  CLOSED: ['Day closed', 'Nothing else to do tonight.'],
  RETURN: ['Good to see you', 'Start with your next meal. No need to fill in the days you missed.'],
  PAUSED: [
    'Targets are paused',
    'Eat and drink normally and rest. If you fainted, have chest pain or feel worse, get medical care now.',
  ],
  LOSS_RAPID: [
    'Weight is dropping faster than planned',
    'Some of this may be water. Eat your full target today.',
  ],
  LOSS_SUSTAINED: [
    'The pace looks faster than planned',
    'It may be scale noise. Eat at the top of your range this week, then check again.',
  ],
  LOW_INTAKE: ['You’ve been eating under your range', 'Today’s job is to reach the full target.'],
  MAINTAIN: [
    'You’ve reached goal weight',
    'The job now is holding steady. Review your target with a dietitian.',
  ],
  CHECK_INCLUDED: ['What’s in your MacroFactor total?', 'Include prelogged meals. This won’t mark anything eaten.'],
  SNACK_INCLUDED: ['Snack already logged', 'If you prelogged it, follow your plan. If you already ate it, check it off below.'],
  CHECK_DINNER: ['Have you had dinner?', 'If dinner is still ahead, follow your dinner plan. If you already ate, mark dinner as eaten.'],
  AFTER_DINNER: [
    'Check in with your hunger',
    'If you’re still hungry, have something small. Tomorrow stays the same.',
  ],
  AFTER_SNACK: ['Snack checked in', 'If you’re still hungry, consider having dinner earlier.'],
  R_HUNGRY_FITS: ['Eat the snack now', 'Your planned dinner still fits.'],
  R_HUNGRY_OVER: ['Eat the snack now', 'Keep dinner as planned. Finishing a little over is fine.'],
  R_HUNGRY_NOPLAN: ['Eat something with protein now', 'Then have dinner at your usual time.'],
  R_SCALE_EARLY: [
    'One reading can’t tell you much',
    'It is too early to read a trend. Today’s plan stays the same.',
  ],
  R_SCALE_FALLING: [
    'The longer trend is still down',
    'One reading doesn’t change it. Today’s plan stays the same.',
  ],
  R_SCALE_UNCLEAR: [
    'The longer trend isn’t clear yet',
    'That is common in a normal month. Today’s plan stays the same.',
  ],
  R_SCALE_RISING: [
    'The longer trend is up',
    'That is for the weekly review, not this afternoon. Today’s plan stays the same.',
  ],
  R_OFFPLAN: [
    'Log it roughly and move on',
    'Eat your planned dinner. Tomorrow’s target stays the same.',
  ],
};
const say = (id, note) => ({
  id,
  headline: TEXT[id][0],
  body: TEXT[id][1],
  ...(note ? { note } : {}),
});
export const allText = TEXT;

export function evaluate({ now, events, choice = null, included = null, config: patch = {} }) {
  const c = { ...defaults, ...patch },
    { date: today, hour } = local(now, c.zone, c.phases.morning);
  const { live: all, conflicts, unconfirmed } = fold(events);
  const live = all.filter((e) => diff(today, e.date) >= 0);
  const campaign = live.filter((e) => e.date >= c.start || e.type === 'schedule');
  const d = dayView(live, today, today);
  const phase =
    today < c.start
      ? 'prep'
      : hour >= c.phases.evening || hour < c.phases.morning
        ? 'evening'
        : hour >= c.phases.call
          ? 'call'
          : 'morning';
  const past = Array.from({ length: 7 }, (_, i) => addDays(today, -i - 1))
    .filter((x) => x >= c.start)
    .map((x) => dayView(campaign, x, today))
    .filter((x) => !x.unwell);
  const closed = past.filter((x) => x.state === 'closed');
  const inRange = (x) =>
    x.kcal != null && x.kcal >= c.kcal.min && x.kcal <= c.kcal.max && x.protein >= c.protein.target;
  const coverage = {
    days: past.length,
    closed: closed.length,
    onTarget: closed.filter(inRange).length,
    missing: past.filter((x) => x.state === 'missing').length,
  };
  const trend =
    today < c.start
      ? { status: 'learning', rate: null, low: null, high: null, weighIns: 0 }
      : estimateTrend(campaign, today, c);
  const n = c.loss.minSamplesPerWeek,
    a0 = avg(campaign, today, 0, 7, n),
    a1 = avg(campaign, today, 7, 14, n);
  const gapDays = today < c.start || !campaign.length ? 0 : gapBefore(campaign, today, c);
  const remaining =
    d.kcal == null
      ? null
      : {
          kcalMin: Math.max(0, c.kcal.min - d.kcal),
          kcalMax: Math.max(0, c.kcal.max - d.kcal),
          protein: Math.max(0, c.protein.target - (d.protein ?? 0)),
        };

  let banner = null;
  if (phase !== 'prep') {
    if (closed.filter((x) => x.kcal != null && x.kcal < c.kcal.min).length >= c.lowIntakeDays)
      banner = 'LOW_INTAKE';
    else if (a0 && a1 && ((a1 - a0) / a1) * 100 > c.loss.rapidWeekPct) banner = 'LOSS_RAPID';
    else if (a0 && a0 <= c.goalWeight) banner = 'MAINTAIN';
    else if (tooFast(campaign, today, c)) banner = 'LOSS_SUSTAINED';
  }
  const yesterday = past.find((x) => x.date === addDays(today, -1));
  let primary;
  if (d.unwell) primary = 'PAUSED';
  else if (choice === 'hungry') {
    const meals = live.filter((e) => e.date === today && e.type === 'eaten').map((e) => e.kind);
    const total = last(live.filter(e=>e.date===today && e.type==='total'));
    const imported = total?.source === 'macrofactor';
    const logged = imported && included?.id === total.id ? included.meals : null;
    if (imported && !logged) primary = 'CHECK_INCLUDED';
    else if (meals.includes('dinner')) primary = 'AFTER_DINNER';
    else if (phase === 'evening') primary = 'CHECK_DINNER';
    else if (meals.includes('snack')) primary = 'AFTER_SNACK';
    else if (logged?.includes('snack')) primary = 'SNACK_INCLUDED';
    else if (!d.plan) primary = 'R_HUNGRY_NOPLAN';
    else
      primary =
        d.kcal != null && d.kcal + d.plan.snack.kcal + (logged?.includes("dinner") ? 0 : d.plan.dinner.kcal) > c.kcal.max
          ? 'R_HUNGRY_OVER'
          : 'R_HUNGRY_FITS';
  } else if (choice === 'scale')
    primary = {
      learning: 'R_SCALE_EARLY',
      falling: 'R_SCALE_FALLING',
      unclear: 'R_SCALE_UNCLEAR',
      rising: 'R_SCALE_RISING',
    }[trend.status];
  else if (choice === 'offplan') primary = 'R_OFFPLAN';
  else if (phase === 'prep') primary = 'PREP';
  else if (gapDays >= c.gapDays && !d.checkedIn) primary = 'RETURN';
  else if (d.state === 'closed') primary = 'CLOSED';
  else if (phase === 'morning') primary = d.plan ? 'PLAN_SET' : 'PLAN';
  else if (phase === 'call') primary = d.call ? 'CALL_DONE' : 'CALL';
  else primary = 'CLOSE';
  let note = null;
  if (phase === 'morning' && ['PLAN', 'PLAN_SET'].includes(primary)) {
    if (yesterday?.state === 'closed' && !inRange(yesterday))
      note = 'Yesterday is logged. Same plan today.';
    if (yesterday?.state === 'open') note = 'Yesterday is still open. Close it as it stands?';
  }
  const offPlan = campaign.filter(
    (e) => e.type === 'call' && e.choice === 'offplan' && diff(today, e.date) < 7,
  );
  if (
    primary === 'R_OFFPLAN' &&
    new Set([...offPlan.map((e) => e.date), today]).size >= c.offPlanSupport
  )
    note =
      'This has come up a few times this week. A dietitian can help adjust the plan. If eating often feels out of control, talk to a doctor.';
  if (primary === 'PAUSED') banner = null;
  const showsCall = phase === 'call' && ['CALL', 'RETURN'].includes(primary);
  const week = addDays(c.start, Math.floor(Math.max(0, diff(today, c.start)) / 7) * 7);
  return {
    date: today,
    phase,
    dayState: d.state,
    intake: { kcal: d.kcal, protein: d.protein },
    remaining,
    target: d.unwell ? null : { kcal: c.kcal.target, protein: c.protein.target }, // never depends on yesterday
    coverage,
    gapDays,
    trend,
    forecast: null, // null until a candidate passes gate.mjs
    banner: banner ? say(banner) : null,
    primary:
      primary === 'R_HUNGRY_FITS' && d.kcal == null
        ? { ...say(primary), body: 'Have dinner at your usual time.' }
        : say(primary, note),
    callButtons: showsCall ? ['hungry', 'scale', 'offplan'] : [],
    review: today < c.start ? null : reviewAt(campaign, today, c),
    weekXp: today < c.start ? null : weekXp(campaign, week, today, c),
    training: today < c.start ? null : trainingWeek(campaign, week, today, c),
    conflicts,
    unconfirmed,
  };
}
