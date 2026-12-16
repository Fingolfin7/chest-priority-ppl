import test from "node:test";
import assert from "node:assert/strict";
import { fillTargets, workSetTotals } from "../src/workSets.ts";

test("fill only untouched sets with unambiguous targets, preserving draft IDs", () => {
  const empty = { load: "", reps: "" };
  const draft = [{ ...empty, id: "one" }, { ...empty, reps: "8" }, { ...empty, load: "60" }, empty, empty, empty, empty];
  const filled = fillTargets(draft, ["55", "50", "60", "65 + min", "≤ 60", "BW / assist", "BW"].map(load => ({load,reps:"7"})));
  assert.deepEqual(filled[0], { id:"one", load:"55", reps:"7" });
  assert.deepEqual(filled.slice(1,6), draft.slice(1,6));
  assert.deepEqual(filled[6], { load:"", reps:"7" });
  assert.equal(draft[0].load, "");
});

test("volume uses entered loads, excluding partial and bodyweight sets", () => {
  assert.deepEqual(workSetTotals([{load:"55",reps:"9"},{load:"60",reps:"8"},{load:"65",reps:""}]), {reps:17,volume:975});
  assert.deepEqual(workSetTotals([{load:"62,5",reps:"4"},{load:"",reps:"6"}]), {reps:10,volume:250});
  assert.deepEqual(workSetTotals([{load:"BW",reps:"10"}]), {reps:10,volume:null});
});
