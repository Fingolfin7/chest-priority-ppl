import assert from "node:assert/strict";
import test from "node:test";
import { nextStep, setTarget } from "../src/progression.ts";

const session = (load, reps) => ({ sets: reps.map((value) => ({ load, reps: String(value) })) });

test("targets another rep while staying inside the range", () => {
  const history = [session("80", [6, 6, 5])];
  assert.deepEqual(setTarget("5–8", history, 0, 3), { load: "80", reps: "7" });
  assert.deepEqual(setTarget("5–8", history, 2, 3), { load: "80", reps: "6" });
  assert.equal(nextStep("5–8", history, 3), "Keep the weight and add reps within the range.");
});

test("repeats top reps once before increasing weight", () => {
  const history = [session("80", [8, 8, 8])];
  assert.deepEqual(setTarget("5–8", history, 0, 3), { load: "80", reps: "8" });
  assert.equal(nextStep("5–8", history, 3), "Match last time once more, then add weight.");
});

test("targets the smallest weight increase after two top sessions", () => {
  const history = [session("80", [8, 8, 8]), session("80", [8, 8, 8])];
  assert.deepEqual(setTarget("5–8", history, 0, 3), { load: "80 + min", reps: "5" });
  assert.equal(nextStep("5–8", history, 3), "Add the smallest weight you can.");
});

test("guides a reset when reps fall below the range", () => {
  const history = [session("80", [4, 4, 4])];
  assert.deepEqual(setTarget("5–8", history, 0, 3), { load: "≤ 80", reps: "5" });
  assert.equal(nextStep("5–8", history, 3), "Same weight or lighter until every set is back in range.");
});

test("leaves an unperformed optional set without a target", () => {
  assert.equal(setTarget("5–8", [session("80", [8, 8, 8])], 3, 3), null);
});

test("optional sets do not block required-set load progression", () => {
  const history = [session("80", [8, 8, 8, 5]), session("80", [8, 8, 8])];
  assert.deepEqual(setTarget("5–8", history, 0, 3), { load: "80 + min", reps: "5" });
  assert.equal(nextStep("5–8", history, 3), "Add the smallest weight you can.");
});

test("a below-range optional set does not trigger a required-set reset", () => {
  const history = [session("80", [6, 6, 6, 3])];
  assert.deepEqual(setTarget("5–8", history, 0, 3), { load: "80", reps: "7" });
  assert.equal(nextStep("5–8", history, 3), "Keep the weight and add reps within the range.");
});

test("optional sets progress from their own last two appearances", () => {
  const history = [
    session("80", [8, 8, 8]),
    session("80", [7, 7, 7, 8]),
    session("80", [6, 6, 6, 8]),
  ];
  assert.deepEqual(setTarget("5–8", history, 3, 3), { load: "80 + min", reps: "5" });
});
