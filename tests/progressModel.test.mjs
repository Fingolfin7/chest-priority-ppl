import assert from "node:assert/strict";
import test from "node:test";
import { availableChartExercises, bestSet, bodyweightSeries, chartScale, exerciseMetricSeries, liftOverviews, setsSummary } from "../src/progressModel.ts";

const history = {
  "Barbell bench press": [
    { id: "new", savedAt: "2026-08-20T10:00:00.000Z", sets: [{ load: "57.5", reps: "6" }, { load: "57,5", reps: "5" }] },
    { id: "old", savedAt: "2026-08-10T10:00:00.000Z", sets: [{ load: "55", reps: "8" }, { load: "55", reps: "7" }] },
  ],
  "Pull-ups": [{ id: "bw", savedAt: "2026-08-11T10:00:00.000Z", sets: [{ load: "BW", reps: "8" }] }],
};

test("builds chronological recorded-volume series", () => {
  assert.deepEqual(exerciseMetricSeries(history, ["Barbell bench press"], "volume"), [{
    exercise: "Barbell bench press",
    points: [
      { date: "2026-08-10T10:00:00.000Z", value: 825 },
      { date: "2026-08-20T10:00:00.000Z", value: 632.5 },
    ],
  }]);
});

test("uses the heaviest completed set for working-weight series", () => {
  assert.deepEqual(exerciseMetricSeries(history, ["Barbell bench press"], "load")[0].points, [
    { date: "2026-08-10T10:00:00.000Z", value: 55 },
    { date: "2026-08-20T10:00:00.000Z", value: 57.5 },
  ]);
});

test("omits bodyweight-only exercises from load charts", () => {
  assert.deepEqual(availableChartExercises(history), ["Barbell bench press"]);
});

test("sorts and limits bodyweight readings", () => {
  const sessions = [
    { endedAt: "2026-08-20T10:00:00.000Z", bodyweight: "64,6" },
    { endedAt: "2026-08-10T10:00:00.000Z", bodyweight: "64.1" },
    { endedAt: "2026-08-15T10:00:00.000Z", bodyweight: "" },
  ];
  assert.deepEqual(bodyweightSeries(sessions, 1), [{ date: "2026-08-20T10:00:00.000Z", value: 64.6 }]);
});

test("chart axes use readable intervals and contain every reading", () => {
  for (const values of [[64.2,64.6,67], [825], [0], [], [12000, 18000], [55,57.5,60], [0.1,0.2]]) {
    const scale = chartScale(values);
    assert.ok(scale.max > scale.min);
    assert.ok(scale.min >= 0);
    assert.ok(scale.ticks.length >= 2 && scale.ticks.length <= 8);
    for (const value of values) assert.ok(value >= scale.min && value <= scale.max);
    for (let i=1; i<scale.ticks.length; i++) assert.ok(scale.ticks[i]>scale.ticks[i-1]);
  }
  assert.deepEqual(chartScale([64.2,64.6,67]).ticks,[64,65,66,67,68]);
});

test("compact axes keep to a few round grid lines", () => {
  assert.deepEqual(chartScale([60, 62.5, 65], 1.5).ticks, [60, 65, 70]);
});

test("lists lifts by latest session with their best set and trend", () => {
  const lifts = liftOverviews({ ...history, Empty: [] });
  assert.deepEqual(lifts.map((lift) => [lift.name, lift.loaded, setsSummary([lift.best])]), [["Barbell bench press", true, "57.5 × 6"], ["Pull-ups", false, "BW × 8"]]);
  assert.deepEqual(lifts[0].points.map((point) => [point.id, point.value]), [["old", 55], ["new", 57.5]]);
  assert.deepEqual(lifts[1].points.map((point) => point.value), [8]);
});

test("best set reads decimal commas and prefers load over reps", () => {
  assert.deepEqual(bestSet([{ id: "a", savedAt: "", sets: [{ load: "55", reps: "12" }, { load: "57,5", reps: "5" }, { load: "57.5", reps: "6" }] }]), { load: "57.5", reps: "6" });
});

test("set summaries name a load once until it changes", () => {
  assert.equal(setsSummary([{ load: "65", reps: "7" }, { load: "65", reps: "6" }, { load: "60", reps: "8" }]), "65 × 7, 6 · 60 × 8");
  assert.equal(setsSummary([{ load: "", reps: "9" }, { load: "", reps: "8" }]), "BW × 9, 8");
});
