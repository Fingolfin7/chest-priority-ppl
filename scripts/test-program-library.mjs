// Isolated browser, synthetic records only. Reproduce the original four phase rows.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { defaultPlanState, programPreset } from "../src/defaultPlan.ts";
import { newPhase, trainingForWorkout, PLAN_STORAGE_KEY } from "../src/planModel.ts";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = defaultPlanState();
const original = base.phases[0];
const home = programPreset("upper-lower");
const away = newPhase(base, "Zimbabwe", "", home.workouts, "2026-11-15T12:00:00Z", "away",
  { programId: "home", programName: "Zim At-Home Maintenance", sequence: home.sequence });
const chest = { programId: original.programId, programName: original.programName, sequence: original.sequence };
const empty = newPhase(away, original.name, "", original.workouts, "2026-12-07T10:00:00Z", "empty", chest);
const plan = newPhase(empty, original.name, "", original.workouts, "2026-12-09T10:00:00Z", "back", chest);
function log(id, phase, workout, when) {
  return { id, workout, startedAt: new Date(when - 3600000).toISOString(), endedAt: new Date(when).toISOString(),
    ...(phase && { training: trainingForWorkout(phase, workout) }), note: id, bodyweight: "",
    exercises: [{ name: "Barbell bench press", priority: "must", sets: [{ load: "40", reps: "8" }] }],
    sync: { status: "synced", autumnSessionId: 300 } };
}
const sessions = Array.from({ length: 32 }, (_, i) => log("old-" + i, i ? original : null, "push", Date.UTC(2026, 9, 2+i, 12)));
sessions.push(log("home", away.phases[1], "upper", Date.UTC(2026,10,16,12)), log("new", plan.phases[3], "pull", Date.UTC(2026,11,10,12)));
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on("pageerror", e => { errors.push(e.message); console.error(e.message); });
  page.on("requestfailed", req => {
    if (req.url().startsWith(page.url()) && req.failure()?.errorText !== "net::ERR_ABORTED") errors.push(req.url());
  });
  await page.addInitScript(({ plan, sessions, key }) => {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, JSON.stringify(plan));
    localStorage.setItem("rolling-ppl-workouts-v2", JSON.stringify(sessions));
    localStorage.setItem("rolling-ppl-next-workout-v1", JSON.stringify("legs"));
  }, { plan, sessions, key: PLAN_STORAGE_KEY });
  await mkdir("outputs/programs", { recursive: true });
  await page.goto(process.env.PROGRESS_TEST_URL || "http://127.0.0.1:4187/");
  const button = name => page.getByRole("button", { name, exact: true });
  const click = name => button(name).click();
  const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "horizontal overflow");
  const saved = () => page.evaluate(key => ({
    plan: JSON.parse(localStorage.getItem(key)), sessions: JSON.parse(localStorage.getItem("rolling-ppl-workouts-v2"))
  }), PLAN_STORAGE_KEY);
  await click("Plan");
  await page.getByRole("heading", { name: "Rolling Strength", exact: true }).waitFor();
  await page.locator(".app-brand img").evaluate(image => image.decode());
  if (process.env.PROGRESS_TEST_PRODUCTION) {
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated");
    await page.context().setOffline(true);
    await page.reload();
    await click("Plan");
    const manifest = await page.evaluate(async () => (await fetch("./manifest.webmanifest")).json());
    assert.equal(manifest.name, "Rolling Strength");
    assert.equal(manifest.start_url, "./");
    for (const icon of manifest.icons) {
      const size = await page.evaluate(async url => {
        const image = new Image();
        image.src = url;
        await image.decode();
        return image.naturalWidth + "x" + image.naturalHeight;
      }, icon.src);
      assert.equal(size, icon.sizes);
    }
    await page.locator(".app-brand img").evaluate(image => image.decode());
  }
  await page.getByText("33 sessions", { exact: true }).waitFor();
  await page.getByText("1 session", { exact: true }).waitFor();
  assert.equal(await page.locator(".program-row").count(), 2);
  const before = await saved();
  assert.equal(before.sessions.length, 34);
  await fits();
  await page.screenshot({path:"outputs/programs/library.png"});
  const current = page.locator(".program-row.is-current");
  await current.getByText("View workouts", { exact: true }).click();
  await current.locator(".program-workouts summary").first().click();
  const pose = current.locator(".plan-photos button").first();
  await pose.scrollIntoViewIfNeeded();
  await pose.locator("img").evaluate(img => img.decode());
  await pose.click();
  await page.getByRole("dialog", { name: /Bench press/ }).waitFor();
  await page.keyboard.press("Escape");
  await fits();
  for (const next of ["Lower", "Legs", "Lower", "Legs"]) {
    await click("Make current");
    await click("Train");
    await button("Start " + next).waitFor();
    await click("Plan");
  }
  await page.reload();
  await click("Plan");
  assert.deepEqual(await saved(), before);
  await click("Progress");
  await page.locator(".phase-progress-stats").getByText("33", {exact:true}).waitFor();
  await page.getByLabel("Explore a program").selectOption("home");
  await page.locator(".phase-progress-stats").getByText("1", {exact:true}).waitFor();
  await click("Plan");
  await click("New program");
  await page.getByRole("button", {name:/5 days/}).click();
  await fits();
  await page.screenshot({path:"outputs/programs/builder.png"});
  await page.locator(".lift-line").first().click();
  const photos = page.locator(".plan-exercise .plan-photos");
  await photos.scrollIntoViewIfNeeded();
  assert.equal(await photos.locator("img").count(), 2);
  await photos.locator("img").evaluateAll(images => Promise.all(images.map(img => img.decode())));
  await photos.locator("button").last().click();
  await page.getByRole("dialog", { name: /Bench press: second/ }).waitFor();
  await page.keyboard.press("Escape");
  await fits();
  await page.locator(".plan-exercise").screenshot({path:"outputs/programs/exercise.png"});
  await click("Done");
  await click("Duplicate");
  await click("Move workout earlier");
  await page.setViewportSize({ width: 320, height: 720 });
  await fits();
  await click("Save and use program");
  await page.getByText("Program saved and selected.").waitFor();
  await fits();
  assert.equal((await saved()).plan.phases.length, 5);
  assert.deepEqual((await saved()).sessions, before.sessions);
  await click("New program");
  await page.getByRole("button", {name:/4 days/}).click();
  await click("Save to library");
  await page.getByText("Saved to library.").waitFor();
  await page.locator(".is-current").getByText("Upper / Lower + PPL", {exact:true}).waitFor();
  const inactive = page.locator(".program-row").filter({hasText:"Upper / Lower A/B"});
  await inactive.getByText("Edit program").click();
  await page.getByLabel("Program name", {exact:true}).fill("Four day rotation");
  await click("Save changes");
  await page.locator(".is-current").getByText("Upper / Lower + PPL", {exact:true}).waitFor();
  await page.getByText("Four day rotation", {exact:true}).waitFor();
  assert.deepEqual((await saved()).sessions, before.sessions);
  assert.deepEqual(errors, []);
  console.log("PASS: 32 + 0 + 1 and Zimbabwe, repeated switches, reload, progress, mobile builder and intact logs");
} catch (error) {
  const page = browser.contexts()[0]?.pages()[0];
  if (page) console.error((await page.locator("body").innerText()).slice(0, 350));
  throw error;
} finally { await browser.close(); }
