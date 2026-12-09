import {
  AutumnResponseError, autumnBodyweight, autumnRequest, getAutumnProjectMetric, isBodyweightMetric,
  type AutumnMetric, type AutumnSettings,
} from "./autumn.ts";
import { localDay, type BodyDeletion, type WeighIn } from "./bodyProgressModel.ts";

// Progress-tab weigh-ins become readings of the gym project's bodyweight number.
// Readings have no client ID, so each browser keeps its own map of weigh-in ID →
// Autumn reading. Autumn credentials never leave their browser, so only that browser
// sends weigh-ins, including ones that arrived from paired devices.

/** A weigh-in already handled in Autumn. Without readingId it was removed in Autumn and is left alone. */
export type WeighInLink = { projectId: number; readingId?: number; date: string; kg: number; note: string; adopted?: boolean };
export type WeighInLinks = Record<string, WeighInLink>;

/** New weigh-ins older than this are history Autumn may already hold, so they are not sent. */
export const WEIGH_IN_SYNC_DAYS = 3;

type FetchLike = typeof fetch;
type RemoteReading = { id: number; recordedAt: string; value: number; sessionId: number | null };

export function weighInRecordedAt(item: WeighIn) {
  const saved = new Date(item.updatedAt);
  return localDay(saved) === item.date ? saved.toISOString() : new Date(`${item.date}T12:00:00`).toISOString();
}

async function recentReadings(settings: AutumnSettings, projectId: number, fetcher: FetchLike): Promise<RemoteReading[]> {
  const payload = await autumnRequest(settings, `/api/v2/projects/${projectId}/readings/?limit=100`, { cache: "no-store" }, fetcher);
  const rows: unknown[] = Array.isArray(payload.readings) ? payload.readings : [];
  return rows.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const { id, recorded_at, value, session_id } = row as Record<string, unknown>;
    return typeof id === "number" && typeof recorded_at === "string" && typeof value === "number"
      ? [{ id, recordedAt: recorded_at, value, sessionId: typeof session_id === "number" ? session_id : null }] : [];
  });
}

function missing(error: unknown) {
  return error instanceof AutumnResponseError && error.status === 404;
}

export async function syncWeighInsToAutumn({ settings, weighIns, deletions, links, save, now = new Date(), fetcher = fetch }: {
  settings: AutumnSettings;
  weighIns: readonly WeighIn[];
  deletions: readonly BodyDeletion[];
  links: WeighInLinks;
  /** Called after every write so a closed tab never resends a reading. */
  save: (links: WeighInLinks) => void;
  now?: Date;
  fetcher?: FetchLike;
}): Promise<{ sent: number; skipped?: string }> {
  if (!settings.token) return { sent: 0 };
  let current = { ...links }, sent = 0;
  const commit = (id: string, link?: WeighInLink) => {
    current = { ...current };
    if (link) current[id] = link; else delete current[id];
    save(current);
  };
  const metrics = new Map<number, AutumnMetric | undefined>();
  const metricFor = async (projectId: number) => {
    if (!metrics.has(projectId)) metrics.set(projectId, await getAutumnProjectMetric(settings, projectId, fetcher));
    return metrics.get(projectId);
  };
  const path = (link: WeighInLink) => `/api/v2/projects/${link.projectId}/readings/${link.readingId}/`;

  // Deleted weigh-ins: remove the readings this app created. Adopted readings were
  // entered in Autumn directly, so they stay.
  const present = new Set(weighIns.map(({ id }) => id));
  const deleted = new Set(deletions.filter(({ kind }) => kind === "weight").map(({ id }) => id));
  for (const [id, link] of Object.entries(current)) {
    if (present.has(id) || !deleted.has(id)) continue;
    if (link.readingId && !link.adopted) {
      try { await autumnRequest(settings, path(link), { method: "DELETE" }, fetcher); sent += 1; }
      catch (error) { if (!missing(error)) throw error; }
    }
    commit(id);
  }

  // Edited weigh-ins.
  for (const item of weighIns) {
    const link = current[item.id];
    if (!link?.readingId || (link.kg === item.kg && link.note === item.note && link.date === item.date)) continue;
    const value = autumnBodyweight(item.kg, await metricFor(link.projectId));
    if (value === undefined) continue;
    const body = { value, note: item.note, ...(link.date === item.date ? {} : { recorded_at: weighInRecordedAt(item) }) };
    const updated = { ...link, date: item.date, kg: item.kg, note: item.note };
    try {
      await autumnRequest(settings, path(link), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, fetcher);
      commit(item.id, updated);
      sent += 1;
    } catch (error) {
      if (!missing(error)) throw error;
      commit(item.id, { ...updated, readingId: undefined });
    }
  }

  // New weigh-ins from the last few days.
  const today = localDay(now), cutoff = localDay(new Date(now.getTime() - WEIGH_IN_SYNC_DAYS * 86_400_000));
  const fresh = weighIns.filter((item) => !current[item.id] && item.date >= cutoff && item.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.updatedAt.localeCompare(b.updatedAt));
  const projectId = settings.projectId;
  if (!fresh.length || !projectId) return { sent };
  const metric = await metricFor(projectId);
  if (!isBodyweightMetric(metric)) return { sent, skipped: `${settings.projectName || "The gym project"} doesn't track bodyweight in Autumn.` };

  // A reading already in Autumn for that day and weight is the same weigh-in
  // (typed in Autumn, or sent before a lost response): link it instead of duplicating.
  const existing = await recentReadings(settings, projectId, fetcher);
  const claimed = new Set(Object.values(current).filter((link) => link.projectId === projectId).map(({ readingId }) => readingId));
  for (const item of fresh) {
    const value = autumnBodyweight(item.kg, metric);
    if (value === undefined) continue;
    const link = { projectId, date: item.date, kg: item.kg, note: item.note };
    const match = existing.find((reading) => !claimed.has(reading.id) && reading.sessionId === null &&
      localDay(new Date(reading.recordedAt)) === item.date && Math.abs(reading.value - value) < 0.05);
    if (match) {
      claimed.add(match.id);
      commit(item.id, { ...link, readingId: match.id, adopted: true });
      continue;
    }
    const created = await autumnRequest(settings, `/api/v2/projects/${projectId}/readings/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value, recorded_at: weighInRecordedAt(item), note: item.note }),
    }, fetcher);
    const readingId = Number(created.id);
    if (!Number.isSafeInteger(readingId) || readingId <= 0) throw new Error("Autumn saved the weigh-in but did not return its ID.");
    claimed.add(readingId);
    commit(item.id, { ...link, readingId });
    sent += 1;
  }
  return { sent };
}
