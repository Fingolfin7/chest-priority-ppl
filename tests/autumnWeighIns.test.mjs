import assert from "node:assert/strict";
import test from "node:test";
import { syncWeighInsToAutumn, weighInRecordedAt } from "../src/autumnWeighIns.ts";

const settings = { baseUrl: "https://autumn.example", token: "local-test-token", username: "mushu", projectId: 195, projectName: "Gym" };
const now = new Date("2026-12-09T12:00:00");
const weighIn = (id, date, kg, note = "") => ({ id, date, kg, note, updatedAt: new Date(`${date}T07:30:00`).toISOString() });
const metric = { name: "Bodyweight", unit: "kg", kind: "latest", start_value: 59, target_value: 67 };

function fakeAutumn({ readings = [], projectMetric = metric } = {}) {
  const requests = [];
  let nextId = 900;
  const fetcher = async (url, options = {}) => {
    const { pathname } = new URL(url);
    const method = options.method ?? "GET";
    requests.push({ method, pathname, body: options.body ? JSON.parse(options.body) : undefined });
    assert.equal(options.headers.get("Authorization"), "Token local-test-token");
    if (pathname === "/api/v2/projects/195") return Response.json({ id: 195, metric: projectMetric });
    if (pathname === "/api/v2/projects/195/readings/" && method === "GET") return Response.json({ count: readings.length, total: readings.length, readings });
    if (pathname === "/api/v2/projects/195/readings/" && method === "POST") return Response.json({ id: nextId++ }, { status: 201 });
    if (pathname === "/api/v2/projects/195/readings/404/") return Response.json({ detail: "Not found." }, { status: 404 });
    return method === "DELETE" ? new Response(null, { status: 204 }) : Response.json({});
  };
  return { requests, fetcher };
}

async function run(weighIns, links = {}, autumn = fakeAutumn(), deletions = []) {
  let saved = links;
  const result = await syncWeighInsToAutumn({ settings, weighIns, deletions, links, now, fetcher: autumn.fetcher, save: (value) => { saved = value; } });
  return { ...result, links: saved, requests: autumn.requests };
}

test("sends recent new weigh-ins as readings dated on their day and skips older history", async () => {
  const { sent, links, requests } = await run([weighIn("old", "2026-11-20", 61), weighIn("today", "2026-12-09", 62.4, "Morning")]);
  assert.equal(sent, 1);
  const post = requests.find(({ method }) => method === "POST");
  assert.deepEqual(post.body, { value: 62.4, recorded_at: new Date("2026-12-09T07:30:00").toISOString(), note: "Morning" });
  assert.deepEqual(links, { today: { projectId: 195, date: "2026-12-09", kg: 62.4, note: "Morning", readingId: 900 } });
});

test("makes no requests when every weigh-in is already linked or too old", async () => {
  const links = { today: { projectId: 195, date: "2026-12-09", kg: 62.4, note: "", readingId: 900 } };
  const { sent, requests } = await run([weighIn("old", "2026-11-20", 61), weighIn("today", "2026-12-09", 62.4)], links);
  assert.equal(sent, 0);
  assert.deepEqual(requests, []);
});

test("links a matching reading already in Autumn instead of duplicating it", async () => {
  const autumn = fakeAutumn({ readings: [
    { id: 52, recorded_at: "2026-12-09T08:29:45+00:00", value: 62.4, note: "", session_id: 6186 },
    { id: 51, recorded_at: "2026-12-09T06:00:00+00:00", value: 62.4, note: "", session_id: null },
  ] });
  const { sent, links, requests } = await run([weighIn("today", "2026-12-09", 62.4)], {}, autumn);
  assert.equal(sent, 0);
  assert.equal(requests.some(({ method }) => method === "POST"), false);
  assert.deepEqual(links.today, { projectId: 195, date: "2026-12-09", kg: 62.4, note: "", readingId: 51, adopted: true });
});

test("does not send weigh-ins to a project without a bodyweight number", async () => {
  const { sent, links, requests } = await run([weighIn("today", "2026-12-09", 62.4)], {}, fakeAutumn({ projectMetric: null }));
  assert.equal(sent, 0);
  assert.deepEqual(links, {});
  assert.deepEqual(requests.map(({ pathname }) => pathname), ["/api/v2/projects/195"]);
});

test("patches edited weigh-ins, including a moved date, and stops tracking readings deleted in Autumn", async () => {
  const links = {
    edited: { projectId: 195, date: "2026-12-08", kg: 62, note: "", readingId: 700 },
    gone: { projectId: 195, date: "2026-12-07", kg: 61, note: "", readingId: 404 },
  };
  const edited = weighIn("edited", "2026-12-09", 62.2, "Fixed typo");
  const { sent, links: saved, requests } = await run([edited, weighIn("gone", "2026-12-07", 61.5)], links);
  assert.equal(sent, 1);
  const patch = requests.find(({ method, pathname }) => method === "PATCH" && pathname.endsWith("/700/"));
  assert.deepEqual(patch.body, { value: 62.2, note: "Fixed typo", recorded_at: weighInRecordedAt(edited) });
  assert.equal(saved.edited.kg, 62.2);
  assert.equal(saved.gone.readingId, undefined);
  const again = await run([edited, weighIn("gone", "2026-12-07", 61.8)], saved);
  assert.deepEqual(again.requests, []);
});

test("removes readings it created for deleted weigh-ins but keeps adopted ones", async () => {
  const links = {
    created: { projectId: 195, date: "2026-12-08", kg: 62, note: "", readingId: 700 },
    adopted: { projectId: 195, date: "2026-12-08", kg: 62, note: "", readingId: 51, adopted: true },
    kept: { projectId: 195, date: "2026-12-09", kg: 62, note: "", readingId: 702 },
  };
  const deletions = ["created", "adopted"].map((id) => ({ id, kind: "weight", deletedAt: "2026-12-09T08:00:00.000Z" }));
  const { sent, links: saved, requests } = await run([weighIn("kept", "2026-12-09", 62)], links, fakeAutumn(), deletions);
  assert.equal(sent, 1);
  assert.deepEqual(requests.map(({ method, pathname }) => `${method} ${pathname}`), ["DELETE /api/v2/projects/195/readings/700/"]);
  assert.deepEqual(Object.keys(saved), ["kept"]);
});

test("dates a weigh-in saved on a later day at noon on its own day", () => {
  const late = { id: "x", date: "2026-12-07", kg: 62, note: "", updatedAt: new Date("2026-12-09T07:00:00").toISOString() };
  assert.equal(weighInRecordedAt(late), new Date("2026-12-07T12:00:00").toISOString());
});
