import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  page.setDefaultTimeout(6000);
  const sent = [];
  const projects = [{ id: 1, name: "Gym - 2023 - 2025", status: "active" }, { id: 2, name: "Gym - Current", subprojects: [{ id: 3, name: "Weights" }] }];
  await page.route(/\/api\/v2\/|\/get-auth-token\/|^https:/, route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path === "/get-auth-token/") return route.fulfill({ json: { token: "mock" } });
    if (path === "/api/v2/projects/") return route.fulfill({ json: { projects } });
    if (path === "/api/v2/sessions/") {
      sent.push(req.postDataJSON());
      return route.fulfill({ json: { id: 123 } });
    }
    return route.abort();
  });
  await page.addInitScript(() => {
    if (localStorage.getItem("test-seeded")) return;
    localStorage.setItem("test-seeded", "1");
    localStorage.setItem("rolling-ppl-autumn-v1", JSON.stringify({ baseUrl: location.origin, token: "legacy", projectId: 1, projectName: "Gym - 2023 - 2025" }));
    localStorage.setItem("rolling-ppl-workouts-v2", JSON.stringify([{
      id: crypto.randomUUID(), workout: "push", startedAt: new Date(Date.now()-3600000).toISOString(),
      endedAt: new Date().toISOString(), bodyweight: "", note: "test",
      exercises: [{ name: "Barbell bench press", priority: "must", sets: [{ load: "55", reps: "8" }] }],
      sync: { status: "unsynced" }
    }]));
  });
  await page.goto(process.env.SYNC_TEST_URL || "http://127.0.0.1:4173/");
  const button = name => page.getByRole("button", { name, exact: true });
  const open = async () => {
    await page.locator(".header-actions details > summary").first().click();
    await button("Autumn").click();
  };
  await open();
  const select = page.locator(".autumn-project select");
  await select.locator("option").nth(2).waitFor({ state: "attached" });
  assert.equal(await select.inputValue(), "");
  await page.getByLabel("Username or email").fill("mock");
  await page.locator('input[autocomplete="current-password"]').fill("mock");
  await button("Connect").click();
  await page.getByText("Connected. Loaded 2 projects.").waitFor();
  assert.equal(await select.inputValue(), "");
  await select.selectOption("2");
  await page.getByLabel("Weights", { exact: true }).check();
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  assert.ok(await button("Sync").isDisabled());
  assert.deepEqual(sent, []);
  await button("Confirm project and sync").click();
  await page.getByText(/Synced .* to Gym - Current/).waitFor();
  assert.deepEqual(sent.map(s => s.project_id), [2]);
  assert.deepEqual(sent[0].subproject_ids, [3]);
  await page.reload();
  await open();
  await page.getByText(/Sync enabled for Gym - Current/).waitFor();
  await select.selectOption("1");
  await page.getByText(/Sync is paused/).waitFor();
  assert.equal(sent.length, 1);
  console.log("Autumn confirmation passed");
} finally {
  await browser.close();
}
