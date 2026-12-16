import type { SetEntry } from "./historyMigration.ts";

export function hasReps(set: SetEntry) {
  const count = Number(set.reps);
  return Number.isInteger(count) && count > 0;
}

export function workSetTotals(entries: SetEntry[]) {
  let reps = 0;
  let volume = 0;
  let weighted = false;
  for (const entry of entries) {
    if (!hasReps(entry)) continue;
    const count = Number(entry.reps);
    reps += count;
    const kg = Number(entry.load.trim().replace(",", "."));
    if (Number.isFinite(kg) && kg > 0) {
      volume += kg * count;
      weighted = true;
    }
  }
  return { reps, volume: weighted ? volume : null };
}

// A blank load with reps is a deliberate bodyweight set. Never overwrite it
// or turn a progression instruction (e.g. "60 + min") into a recorded weight.
export function fillTargets(entries: SetEntry[], targets: (SetEntry | null)[]) {
  return entries.map((entry, index) => {
    const target = targets[index];
    if (entry.load.trim() || entry.reps.trim() || !target || !hasReps(target)) return entry;
    const load = target.load.trim();
    if (load !== "BW" && !/^\d+(?:[.,]\d+)?$/.test(load)) return entry;
    return { ...entry, load: load === "BW" ? "" : load, reps: target.reps };
  });
}
