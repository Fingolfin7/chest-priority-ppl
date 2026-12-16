import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.addInitScript(() => {
    if (localStorage.getItem("test-seeded")) return;
    localStorage.setItem("test-seeded", "1");
    localStorage.setItem("rolling-ppl-next-workout-v1", JSON.stringify("legs"));
    localStorage.setItem("rolling-ppl-theme-v1", JSON.stringify("dark"));
    localStorage.setItem("rolling-ppl-history-v1", JSON.stringify({
      "Back squat": [{ id: "squat", savedAt: "2026-10-10T12:00:00Z",
        sets: [{load:"55",reps:"10"},{load:"60",reps:"8"},{load:"65",reps:"6"}] }]
    }));
  });
  await mkdir("outputs/sets", {recursive:true});
  await page.goto(process.env.PROGRESS_TEST_URL || "http://127.0.0.1:4187/");
  const button = name => page.getByRole("button", { name, exact: true });
  const click = name => button(name).click();
  const active = page.locator(".exercise-row.expanded");
  const input = (n, field) => active.getByLabel(new RegExp("Back squat set " + n + " " + field));
  await click("Start Legs");
  assert.equal(await active.getByText("Done", {exact:true}).count(), 0);
  await input(1,"load").fill("55");
  await input(1,"reps").fill("9");
  await input(2,"load").fill("60");
  await input(2,"reps").fill("8");
  await active.getByText("2 of 3 logged").waitFor();
  await active.getByText("975 kg", {exact:true}).waitFor();
  const capture = async name => {
    const hidden = await page.addStyleTag({ content: ".app-header {visibility:hidden!important}" });
    try { await active.screenshot({path:"outputs/sets/" + name + ".png"}); }
    finally { await hidden.evaluate(style => style.remove()); }
  };
  await capture("mobile");
  await click("Fill remaining targets");
  assert.equal(await input(1,"reps").inputValue(), "9");
  assert.equal(await input(3,"reps").inputValue(), "7");
  await click("＋ Add set");
  await input(4,"load").fill("62.5");
  await click("Save exercise");
  await active.getByText("Every entered set needs a valid rep count.").waitFor();
  await input(4,"reps").fill("5");
  await click("Save exercise");
  // Saving opens the next exercise just below the sticky bars; reopen this one to check it.
  await page.locator(".exercise-row.expanded").getByText(/0 of \d logged/).waitFor();
  await page.waitForTimeout(800);
  const top = await active.evaluate(row => row.getBoundingClientRect().top - document.querySelector(".training-rail").getBoundingClientRect().bottom);
  assert.ok(top >= 0 && top < 40, `next exercise sits ${top}px below the workout bar`);
  const reopen = () => page.locator(".exercise-checklist-row", { hasText: "Back squat" }).click();
  await reopen();
  await button("Saved ✓").waitFor();
  await page.reload();
  await page.locator(".exercise-row.expanded").waitFor();
  if (!await active.getByText("Back squat", {exact:true}).count()) await reopen();
  await button("Saved ✓").waitFor();
  assert.equal(await input(4,"load").inputValue(),"62.5");
  await input(4,"load").fill("");
  await active.getByText("Sets are kept as you type.").waitFor();
  await click("Save exercise");
  await reopen();
  await button("Saved ✓").waitFor();
  for (const width of [320, 1280]) {
    await page.setViewportSize({width,height:900});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await capture(width);
  }
  await click("Finish workout");
  await click("Save workout");
  await button("Start Push").waitFor();
  const sets = await page.evaluate(() => JSON.parse(localStorage.getItem("rolling-ppl-workouts-v2")).find(w => w.workout === "legs").exercises[0].sets);
  assert.deepEqual(sets.map(s => [s.load,s.reps]), [["55","9"],["60","8"],["65","7"],["","5"]]);
  assert.deepEqual(errors, []);
  console.log("PASS: targets, edits, extra sets, validation, reload, bodyweight, finish and mobile layout");
} finally { await browser.close(); }
