// Every threshold in one place. Change a number here only with a scenario that justifies it.
export const config = {
  zone: 'America/Chicago',
  start: '2027-01-05',
  end: '2027-06-22',
  goalWeight: 155,
  kcal: { target: 2000, min: 1900, max: 2100, creditEndsAt: 2500 },
  protein: { target: 170, creditStartsAt: 140 },
  intakeFloor: null, // Jason sets this with a dietitian or physician. While null, no calorie cut may be suggested.
  phases: { morning: 4, call: 14, evening: 20 }, // local hours. The log day also rolls over at `morning`.
  trend: {
    windowDays: 28,
    minDay: 21,
    minWeighIns: 12,
    minSpanDays: 18,
    minResidualLb: 0.8, // never claim tighter daily noise than this
    autocorrelation: 0.37, // measured on 2026 daily weights
    z: 1.64, // about a 90% range
  },
  loss: { rapidWeekPct: 1.5, sustainedWeekPct: 0.7, minSamplesPerWeek: 4 },
  lowIntakeDays: 3, // closed days below kcal.min within the last 7
  offPlanSupport: 3, // off-plan calls within 7 days before the app suggests human help
  gapDays: 2, // full days with no check-in before the return flow starts
  review: { minCoverage: 0.8, stallRate: -0.2, waistImproved: -0.25, minStallWeighIns: 16 },
  xp: {
    close: 10,
    call: 10,
    protein: 10,
    calories: 10,
    session: 10,
    rest: 10,
    returned: 10,
    weeklyCaps: { lift: 2, muaythai: 3, rest: 2 },
    returnCooldownDays: 14,
  },
};
