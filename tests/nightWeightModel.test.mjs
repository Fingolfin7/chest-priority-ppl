import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyBodyProgress, mergeBodyProgress, parseBodyProgress } from '../src/bodyProgressModel.ts';
import { createSyncDoc, emptySyncSnapshot, projectSyncDoc } from '../src/peerSyncModel.ts';
import { shiftDay } from '../src/nutritionModel.ts';
import { GAP_UNLOCK_DAYS, bedtimeNudge, dayGap, fitGapOutlook, gapSamples, nightGaps, nightInsights, usualGap } from '../src/nightWeightModel.ts';

const stamp = '2026-11-01T22:00:00.000Z';
const night = (id, date, kg, updatedAt = stamp) => ({ id, date, kg, note: '', updatedAt });
const start = '2026-09-01';

test('gaps pair a bedtime weight with that morning, keep the latest bedtime reading, and add the overnight drop', () => {
  const readings = [{ date: '2026-11-01', value: 70 }, { date: '2026-11-02', value: 70.4 }, { date: '2026-11-03', value: 70.2 }];
  const nights = [night('a', '2026-11-01', 71.5), night('b', '2026-11-01', 71.8, '2026-11-01T23:00:00.000Z'), night('c', '2026-11-03', 71), night('lonely', '2026-11-05', 72)];
  const gaps = nightGaps(readings, nights);
  assert.deepEqual(gaps.map((g) => [g.date, +g.gap.toFixed(2), g.overnight === null ? null : +g.overnight.toFixed(2)]), [['2026-11-01', 1.8, 1.4], ['2026-11-03', 0.8, null]]);
});

test('the usual gap needs five earlier days, and a streak counts consecutive days clearly above it', () => {
  const days = Array.from({ length: 10 }, (_, i) => shiftDay(start, i));
  const gapsByDay = [1, 1.2, 1, 1.1, 1, 1.1, 1, 1.6, 1.7, 1.5];
  const readings = days.map((date) => ({ date, value: 70 }));
  const gaps = nightGaps(readings, days.map((date, i) => night(date, date, 70 + gapsByDay[i])));
  assert.equal(usualGap(gaps, days[4]), null);
  const last = dayGap(gaps, days[9]);
  assert.equal(+last.usual.toFixed(2), 1.1);
  assert.equal(last.streak, 3);
  assert.equal(dayGap(gaps, days[6]).streak, 0);
  assert.equal(dayGap(gaps, shiftDay(days[9], 1)).gap, undefined);
});

// Weight responds to sustained intake: morning weight moves with the gap above 1.2 kg.
function simulate(days, gapAt, response = 0.15) {
  const readings = [], nights = [];
  let weight = 70;
  for (let i = 0; i < days; i++) {
    const date = shiftDay(start, i), gap = gapAt(i);
    readings.push({ date, value: +weight.toFixed(2) });
    nights.push(night(`n${i}`, date, +(weight + gap).toFixed(2)));
    weight += response * (gap - 1.2);
  }
  return { readings, nights };
}

test('the outlook stays locked without enough comparable days, then links gaps that drive the trend', () => {
  const short = simulate(30, (i) => 1.2 + 0.6 * Math.sin(i / 8));
  assert.equal(fitGapOutlook(gapSamples(short.readings, nightGaps(short.readings, short.nights))), null);
  const long = simulate(90, (i) => 1.2 + 0.6 * Math.sin(i / 8));
  const insights = nightInsights(long.readings, long.nights, shiftDay(start, 89));
  assert.ok(insights.gapsUnlocked && insights.paired >= GAP_UNLOCK_DAYS);
  assert.ok(insights.fit.linked, `r ${insights.fit.r}`);
  assert.ok(insights.fit.slope > 0);
  assert.equal(typeof insights.predicted, 'number');
});

test('gaps that never change cannot show a link, and nothing is predicted', () => {
  const flat = simulate(90, () => 1.2);
  const insights = nightInsights(flat.readings, flat.nights, shiftDay(start, 89));
  assert.ok(insights.fit);
  assert.equal(insights.fit.linked, false);
  assert.equal(insights.predicted, null);
});

test('the bedtime nudge shows in the evening only until tonight is logged', () => {
  const evening = new Date(2026, 10, 1, 21), morning = new Date(2026, 10, 1, 9);
  assert.equal(bedtimeNudge([], '2026-11-01', evening), true);
  assert.equal(bedtimeNudge([], '2026-11-01', morning), false);
  assert.equal(bedtimeNudge([night('a', '2026-11-01', 70)], '2026-11-01', evening), false);
});

test('bedtime weigh-ins parse from older backups, merge with deletions, and survive device sync apart from daily weigh-ins', () => {
  const { nightWeighIns, ...older } = emptyBodyProgress();
  assert.deepEqual(nightWeighIns, []);
  assert.deepEqual(parseBodyProgress(older).nightWeighIns, []);
  const left = { ...emptyBodyProgress(), nightWeighIns: [night('keep', '2026-11-01', 71), night('gone', '2026-11-02', 72)] };
  const right = { ...emptyBodyProgress(), deletions: [{ kind: 'night', id: 'gone', deletedAt: '2026-11-03T08:00:00.000Z' }] };
  const merged = mergeBodyProgress(left, right);
  assert.deepEqual(merged.nightWeighIns.map((item) => item.id), ['keep']);
  assert.deepEqual(merged.weighIns, []);
  const synced = projectSyncDoc(createSyncDoc({ ...emptySyncSnapshot(), bodyProgress: merged })).bodyProgress;
  assert.deepEqual(synced, merged);
});
