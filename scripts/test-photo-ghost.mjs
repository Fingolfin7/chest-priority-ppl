// Fresh profile, synthetic check-ins and canvas stream. No camera permission.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({ channel: "chrome", headless: true });
const output = "outputs/photo-ghost";
try {
  await mkdir(output, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(10_000);
  await page.addInitScript(() => {
    // Two asymmetric colors make any baked-in ghost or accidental flip detectable.
    navigator.mediaDevices.getUserMedia = async ({ audio }) => {
      if (audio !== false) throw new Error("Unexpected audio");
      const source = document.createElement("canvas");
      const ctx = source.getContext("2d");
      source.width = 360;
      source.height = 640;
      window.cameraSource = source;
      const stream = source.captureStream(10);
      window.testTracks = stream.getTracks();
      const timer = setInterval(() => {
        if (!stream.active) return clearInterval(timer);
        ctx.fillStyle = "#00ff00";
        ctx.fillRect(0, 0, source.width / 2, source.height);
        ctx.fillStyle = "#0000ff";
        ctx.fillRect(source.width / 2, 0, source.width / 2, source.height);
      }, 100);
      return stream;
    };
    const revoke = URL.revokeObjectURL.bind(URL);
    window.revoked = [];
    URL.revokeObjectURL = (url) => { window.revoked.push(url); revoke(url); };
  });
  await page.goto(process.env.PROGRESS_TEST_URL || "http://127.0.0.1:4187/");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const ghost = page.locator(".photo-ghost img");
  const preview = page.locator(".photo-camera-preview");
  const camera = page.locator(".photo-camera-card");
  await button("Progress").click();
  await page.getByRole("tab", { name: "Photos" }).click();
  const day = page.getByLabel("Check-in date", { exact: true });
  const add = async (date, view, color, count) => {
    const png = await page.evaluate((color) => {
      const canvas = document.createElement("canvas");
      canvas.width = 200;
      canvas.height = 300;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL().split(",")[1];
    }, color);
    await day.fill(date);
    await page.getByLabel("Imported photo view").selectOption(view);
    await page.getByLabel("Add from photos").setInputFiles({
      name: "fixture.png", mimeType: "image/png", buffer: Buffer.from(png, "base64"),
    });
    await page.locator(".photo-card").nth(count - 1).waitFor();
  };
  await add("2025-01-01", "front", "red", 1);
  await add("2025-01-03", "front", "yellow", 2);
  await add("2025-01-02", "side", "cyan", 3);
  await add("2025-01-06", "front", "black", 4);
  await day.fill("2025-01-04");
  const open = async () => {
    await button("Guided camera check-in").click();
    await page.waitForFunction(() => document.querySelector(".photo-camera-preview video")?.readyState >= 2);
    assert.equal(await ghost.count(), 0, "opt-in per stream");
  };
  await open();
  await button("Ghost").click();
  const reference = page.getByLabel("Front reference photo");
  assert.equal(await reference.locator("option").count(), 2, "same pose and no later dates");
  assert.equal(await reference.evaluate((select) => select.selectedIndex), 0);
  await reference.selectOption({ index: 1 });
  await ghost.evaluate((image) => image.decode());
  const oldURL = await ghost.getAttribute("src");
  await button("Flip ghost").click();
  await page.getByRole("slider", { name: "Opacity" }).press("End");
  assert.equal(await ghost.evaluate((img) => getComputedStyle(img.parentElement).opacity), "0.85");
  assert.equal(await ghost.evaluate((img) => getComputedStyle(img.parentElement).transform.startsWith("matrix(-1")), true);
  assert.equal(await preview.locator("video").evaluate((v) => getComputedStyle(v).transform), "none");
  await page.getByLabel("Capture delay").selectOption("10");
  await button("Capture Front in 10 seconds").waitFor();
  await page.getByLabel("Capture delay").selectOption("3");
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `overflow at ${width}`);
    const bounds = await preview.boundingBox();
    assert.ok(Math.abs(bounds.width / bounds.height - 360 / 640) < 0.001);
    assert.deepEqual(await ghost.boundingBox(), await preview.locator("video").boundingBox());
    await camera.screenshot({ path: `${output}/camera-${width}.png` });
  }
  await page.evaluate(() => {
    window.cameraSource.width = 640;
    window.cameraSource.height = 360;
  });
  await page.waitForFunction(() => {
    const box = document.querySelector(".photo-camera-preview").getBoundingClientRect();
    return Math.abs(box.width / box.height - 640 / 360) < 0.001;
  });
  assert.deepEqual(await ghost.boundingBox(), await preview.locator("video").boundingBox());
  await button("Capture Front in 3 seconds").click();
  await page.getByLabel("Side reference photo").waitFor();
  await page.waitForFunction((url) => window.revoked.includes(url), oldURL);
  assert.equal(await button("Flip ghost").getAttribute("aria-pressed"), "false");
  const saved = page.locator(".photo-card").nth(3).locator("img");
  const [left, right] = await saved.evaluate(async (img) => {
    img.loading = "eager";
    await img.decode();
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, 200, 150);
    return [50, 150].map((x) => [...ctx.getImageData(x, 75, 1, 1).data]);
  });
  assert.ok(left[1] > 240 && left[0] < 15 && right[2] > 240 && right[0] < 15, "unmirrored, no ghost pixels in storage");
  await button("Capture Side in 3 seconds").click();
  await button("Capture Back in 3 seconds").waitFor();
  assert.equal(await ghost.count(), 0, "no reference for this pose");
  await button("Cancel camera").click();
  await open();
  await button("Ghost").click();
  await button("Capture Front in 3 seconds").click();
  await page.evaluate(() => window.testTracks[0].dispatchEvent(new Event("ended")));
  await camera.waitFor({ state: "detached" });
  await page.getByText(/camera disconnected/).waitFor();
  assert.equal(await page.locator(".photo-card").count(), 6);
  await open();
  await button("Ghost").click();
  const finalURL = await ghost.getAttribute("src");
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await camera.waitFor({ state: "detached" });
  await page.waitForFunction((url) => window.revoked.includes(url) && window.testTracks.every((track) => track.readyState === "ended"), finalURL);
  assert.deepEqual(errors, []);
  console.log("PASS: opt-in, pose/date matching, framing, flip, opacity, timer, raw pixels, cleanup and responsive camera");
} finally {
  await browser.close();
}
