import type { HistoryMap, SavedSession, SetEntry } from "./historyMigration";
import type { CompletedWorkout } from "./sessionModel";

export type ChartMetric = "volume" | "load";

export type ChartPoint = {
  date: string;
  value: number;
};

export type ExerciseSeries = {
  exercise: string;
  points: ChartPoint[];
};

// Fewer divisions give a short chart fewer, rounder grid lines.
export function chartScale(values: number[], divisions = 3) {
  const finite = values.filter(Number.isFinite);
  const low = finite.length ? Math.min(...finite) : 0;
  const high = finite.length ? Math.max(...finite) : 1;
  const span = Math.max(high - low, Math.abs(high) * .04, 1);
  const roughStep = span / divisions;
  const power = 10 ** Math.floor(Math.log10(roughStep));
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((candidate) => candidate >= roughStep)!;
  const min = Math.max(0, Math.floor(low / step) * step);
  const max = Math.ceil((high + span * .08) / step) * step;
  const ticks = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, index) => Number((min + index * step).toPrecision(12)));
  return { min, max, ticks };
}

function numericValue(value: string) {
  const parsed = Number(value.trim().replace(",", "."));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function bodyweightSeries(sessions: CompletedWorkout[], limit = 24): ChartPoint[] {
  return sessions
    .map((session) => ({ date: session.endedAt, value: numericValue(session.bodyweight) }))
    .filter((reading): reading is { date: string; value: number } => reading.value !== null)
    .sort((left, right) => left.date.localeCompare(right.date))
    .slice(-limit);
}

export type LiftPoint = ChartPoint & { id: string; sets: SetEntry[] };

// "reps" is for lifts logged without a numeric load, such as bodyweight pull-ups.
export function liftPoints(sessions: SavedSession[], metric: ChartMetric | "reps", limit = 16): LiftPoint[] {
  return [...sessions]
    .sort((left, right) => left.savedAt.localeCompare(right.savedAt))
    .flatMap((session) => {
      const sets = session.sets.map((set) => ({ load: numericValue(set.load), reps: numericValue(set.reps) }));
      const loaded = sets.filter((set): set is { load: number; reps: number } => set.load !== null && set.reps !== null);
      const values = metric === "reps" ? sets.flatMap((set) => set.reps ?? []) : loaded.map((set) => metric === "volume" ? set.load * set.reps : set.load);
      if (!values.length) return [];
      const value = metric === "volume" ? values.reduce((sum, item) => sum + item, 0) : Math.max(...values);
      return [{ id: session.id, date: session.savedAt, value, sets: session.sets }];
    })
    .slice(-limit);
}

export function exerciseMetricSeries(
  history: HistoryMap,
  exercises: string[],
  metric: ChartMetric,
  limit = 16,
): ExerciseSeries[] {
  return exercises
    .map((exercise) => ({ exercise, points: liftPoints(history[exercise] ?? [], metric, limit).map(({ date, value }) => ({ date, value })) }))
    .filter((series) => series.points.length > 0);
}

// The heaviest set, then the most reps at that load; most reps if no load is numeric.
export function bestSet(sessions: SavedSession[]): SetEntry | undefined {
  return sessions.flatMap((session) => session.sets).reduce<SetEntry | undefined>((best, set) => {
    if (!best) return set;
    const load = (numericValue(set.load) ?? 0) - (numericValue(best.load) ?? 0);
    return load > 0 || (load === 0 && (numericValue(set.reps) ?? 0) > (numericValue(best.reps) ?? 0)) ? set : best;
  }, undefined);
}

// "65 × 7, 7, 7", naming the load again only where it changes.
export function setsSummary(sets: SetEntry[]) {
  const groups: Array<{ load: string; reps: string[] }> = [];
  for (const set of sets) {
    const load = set.load.trim() || "BW";
    if (groups.at(-1)?.load === load) groups.at(-1)!.reps.push(set.reps);
    else groups.push({ load, reps: [set.reps] });
  }
  return groups.map((group) => `${group.load} × ${group.reps.join(", ")}`).join(" · ");
}

export type LiftOverview = { name: string; loaded: boolean; best: SetEntry; points: LiftPoint[] };

// Every recorded lift, the most recently trained first.
export function liftOverviews(history: HistoryMap): LiftOverview[] {
  return Object.entries(history).flatMap(([name, sessions]) => {
    const best = bestSet(sessions);
    const load = liftPoints(sessions, "load");
    const points = load.length ? load : liftPoints(sessions, "reps");
    if (!best || !points.length) return [];
    const latest = sessions.reduce((last, session) => session.savedAt > last ? session.savedAt : last, "");
    return [{ name, loaded: load.length > 0, best, points, latest }];
  }).sort((left, right) => right.latest.localeCompare(left.latest)).map(({ name, loaded, best, points }) => ({ name, loaded, best, points }));
}

export function availableChartExercises(history: HistoryMap) {
  return Object.keys(history)
    .filter((exercise) => exerciseMetricSeries(history, [exercise], "load").length > 0)
    .sort((left, right) => left.localeCompare(right));
}
