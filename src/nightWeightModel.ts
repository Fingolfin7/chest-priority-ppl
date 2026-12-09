import type { WeighIn } from "./bodyProgressModel.ts";
import { shiftDay } from "./nutritionModel.ts";

// Bedtime weight as a rough intake proxy. The daily gap (bedtime minus that
// morning) is mostly the mass of food and drink taken in, not calories, so it is
// only read against the person's own usual gap. Every view stays hidden until
// there is enough data for it to mean something.
export const GAP_UNLOCK_DAYS = 7;
export const BASELINE_DAYS = 28;
export const BASELINE_MIN = 5;
export const ABOVE_USUAL_KG = 0.3;
export const OUTLOOK_UNLOCK_SAMPLES = 28;
export const OUTLOOK_HORIZON_DAYS = 14;
export const OUTLOOK_MIN_R = 0.3;

type Reading = { date: string; value: number };
export type NightGap = { date: string; morning: number; night: number; gap: number; overnight: number | null };

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

// The latest saved bedtime reading for each calendar day.
export function nightByDay(nights: readonly WeighIn[]): Map<string, WeighIn> {
  const byDay = new Map<string, WeighIn>();
  for (const item of [...nights].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt) || a.id.localeCompare(b.id))) byDay.set(item.date, item);
  return byDay;
}

// One gap per day with both a morning reading and a bedtime reading. The
// overnight drop needs the next morning too.
export function nightGaps(readings: readonly Reading[], nights: readonly WeighIn[]): NightGap[] {
  const morning = new Map(readings.map((reading) => [reading.date, reading.value]));
  return [...nightByDay(nights).values()].flatMap((item) => {
    const start = morning.get(item.date);
    if (start === undefined) return [];
    const next = morning.get(shiftDay(item.date, 1));
    return [{ date: item.date, morning: start, night: item.kg, gap: item.kg - start, overnight: next === undefined ? null : item.kg - next }];
  }).sort((a, b) => a.date.localeCompare(b.date));
}

// The usual gap before a day: the median of the previous four weeks' gaps.
export function usualGap(gaps: readonly NightGap[], date: string): number | null {
  const from = shiftDay(date, -BASELINE_DAYS);
  const values = gaps.filter((item) => item.date >= from && item.date < date).map((item) => item.gap);
  return values.length >= BASELINE_MIN ? median(values) : null;
}

export type DayGap = { gap: NightGap | undefined; usual: number | null; difference: number | null; streak: number };
// Streak: consecutive calendar days, ending on this one, with a gap clearly above
// usual. A day without a gap ends the streak.
export function dayGap(gaps: readonly NightGap[], date: string): DayGap {
  const byDate = new Map(gaps.map((item) => [item.date, item]));
  const above = (day: string) => {
    const item = byDate.get(day), usual = usualGap(gaps, day);
    return item !== undefined && usual !== null && item.gap - usual >= ABOVE_USUAL_KG;
  };
  let streak = 0;
  while (above(shiftDay(date, -streak))) streak++;
  const gap = byDate.get(date), usual = usualGap(gaps, date);
  return { gap, usual, difference: gap && usual !== null ? gap.gap - usual : null, streak };
}

// Outlook samples: for each day, the mean gap of the week ending there against
// how the morning average moved over the next two weeks (the week ending that
// day compared with days 8 to 14 after it). Windows overlap, so neighbouring
// samples are not independent; the unlock and reliability rules are deliberately strict.
export type GapSample = { date: string; meanGap: number; change: number };
function window(readings: readonly Reading[], from: string, to: string) {
  return readings.filter((reading) => reading.date >= from && reading.date <= to).map((reading) => reading.value);
}
export function weekMeanGap(gaps: readonly NightGap[], date: string): number | null {
  const values = gaps.filter((item) => item.date > shiftDay(date, -7) && item.date <= date).map((item) => item.gap);
  return values.length >= 4 ? mean(values) : null;
}
export function gapSamples(readings: readonly Reading[], gaps: readonly NightGap[]): GapSample[] {
  if (!gaps.length) return [];
  const samples: GapSample[] = [];
  const last = readings.reduce((latest, reading) => reading.date > latest ? reading.date : latest, "");
  for (let date = gaps[0].date; date <= gaps.at(-1)!.date && shiftDay(date, 8) <= last; date = shiftDay(date, 1)) {
    const meanGap = weekMeanGap(gaps, date);
    const before = window(readings, shiftDay(date, -6), date);
    const after = window(readings, shiftDay(date, 8), shiftDay(date, OUTLOOK_HORIZON_DAYS));
    if (meanGap === null || before.length < 3 || after.length < 3) continue;
    samples.push({ date, meanGap, change: mean(after) - mean(before) });
  }
  return samples;
}

export type GapFit = { samples: number; slope: number; intercept: number; r: number; residual: number; linked: boolean };
export function fitGapOutlook(samples: readonly GapSample[]): GapFit | null {
  if (samples.length < OUTLOOK_UNLOCK_SAMPLES) return null;
  const x = samples.map((item) => item.meanGap), y = samples.map((item) => item.change);
  const mx = mean(x), my = mean(y);
  const sxx = x.reduce((sum, value) => sum + (value - mx) ** 2, 0);
  const syy = y.reduce((sum, value) => sum + (value - my) ** 2, 0);
  const sxy = x.reduce((sum, value, index) => sum + (value - mx) * (y[index] - my), 0);
  // Gaps that barely vary cannot show a link: say so instead of dividing by ~0.
  if (sxx / samples.length < 0.01 || syy === 0) return { samples: samples.length, slope: 0, intercept: my, r: 0, residual: Math.sqrt(syy / samples.length), linked: false };
  const slope = sxy / sxx, intercept = my - slope * mx, r = sxy / Math.sqrt(sxx * syy);
  const residual = Math.sqrt(y.reduce((sum, value, index) => sum + (value - intercept - slope * x[index]) ** 2, 0) / (samples.length - 2));
  return { samples: samples.length, slope, intercept, r, residual, linked: slope > 0 && r >= OUTLOOK_MIN_R };
}

export type NightInsights = {
  nights: number; paired: number; gapsUnlocked: boolean; outlookSamples: number;
  fit: GapFit | null; currentMeanGap: number | null; predicted: number | null;
};
export function nightInsights(readings: readonly Reading[], nights: readonly WeighIn[], today: string): NightInsights {
  const gaps = nightGaps(readings, nights), samples = gapSamples(readings, gaps), fit = fitGapOutlook(samples);
  const currentMeanGap = weekMeanGap(gaps, today);
  return {
    nights: nightByDay(nights).size, paired: gaps.length, gapsUnlocked: gaps.length >= GAP_UNLOCK_DAYS,
    outlookSamples: samples.length, fit, currentMeanGap,
    predicted: fit?.linked && currentMeanGap !== null ? fit.intercept + fit.slope * currentMeanGap : null,
  };
}

// In-app nudge: in the evening, today has no bedtime reading yet.
export const EVENING_HOUR = 20;
export function bedtimeNudge(nights: readonly WeighIn[], today: string, now = new Date()): boolean {
  return now.getHours() >= EVENING_HOUR && !nights.some((item) => item.date === today);
}
