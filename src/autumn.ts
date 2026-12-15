import type { CompletedWorkout, WorkoutSync } from "./sessionModel.ts";
import { workoutSummary } from "./sessionModel.ts";

export const DEFAULT_AUTUMN_URL = "https://autumn-lg0b.onrender.com";

type AutumnDestination = Pick<WorkoutSync, "projectId" | "projectName" | "subprojects">;
type AutumnSubproject = NonNullable<AutumnDestination["subprojects"]>[number];

export type AutumnSettings = AutumnDestination & {
  baseUrl: string;
  token: string;
  username: string;
  projectConfirmed?: boolean;
};

export type AutumnMetric = { name: string; unit: string };

export type AutumnProject = {
  id: number;
  name: string;
  status?: string;
  context?: string | { name?: string };
  subprojects: AutumnSubproject[];
  metric?: AutumnMetric;
};

function parseMetric(value: unknown): AutumnMetric | undefined {
  if (!value || typeof value !== "object") return undefined;
  const { name, unit } = value as Record<string, unknown>;
  return typeof name === "string" && name.trim() ? { name, unit: typeof unit === "string" ? unit : "" } : undefined;
}

const KG_UNIT = /^(kg|kgs|kilos?|kilograms?)$/i;
const LB_UNIT = /^(lb|lbs|pounds?)$/i;

/** A project number Rolling Strength can log bodyweight into: a weight unit, or a "weight" name with no unit. */
export function isBodyweightMetric(metric?: AutumnMetric): metric is AutumnMetric {
  if (!metric) return false;
  const unit = metric.unit.trim();
  return KG_UNIT.test(unit) || LB_UNIT.test(unit) || (!unit && /weight/i.test(metric.name));
}

/** Bodyweight in kilograms, converted to the project's unit, or undefined when it cannot be logged there. */
export function autumnBodyweight(kg: string | number, metric?: AutumnMetric): number | undefined {
  if (!isBodyweightMetric(metric)) return undefined;
  const text = String(kg).trim();
  const value = Number(text);
  if (!text || !Number.isFinite(value) || value <= 0) return undefined;
  return LB_UNIT.test(metric.unit.trim()) ? Math.round(value * 2.20462 * 10) / 10 : value;
}

export function autumnMetricLabel({ name, unit }: AutumnMetric) {
  return unit.trim() ? `${name} (${unit.trim()})` : name;
}

export function autumnDestinationLabel({ projectName, subprojects }: AutumnDestination) {
  return projectName && [projectName, ...(subprojects ?? []).map(({ name }) => name)].join(" · ");
}

export function autumnDestination({ projectId, projectName, subprojects }: AutumnDestination): AutumnDestination {
  return { projectId, projectName, subprojects };
}

export function clearAutumnProject(settings: AutumnSettings): AutumnSettings {
  return { ...settings, projectId: undefined, projectName: undefined, subprojects: undefined, projectConfirmed: false };
}

export function confirmedAutumnProject(settings: AutumnSettings) {
  return Boolean(settings.token && settings.projectConfirmed === true && settings.projectId && settings.projectName);
}

export function canSyncWorkout(settings: AutumnSettings, sync: WorkoutSync) {
  // A queued workout can already have a destination from another device or account.
  return confirmedAutumnProject(settings) && (!sync.projectId || sync.projectId === settings.projectId);
}

type FetchLike = typeof fetch;

// bodyweight is in the project's metric unit, "" when there is none.
type UpdateValues = { start: string; end: string; note: string; bodyweight: string };
const updateFields = ["start", "end", "note", "bodyweight"] as const;
export type AutumnUpdateField = typeof updateFields[number];

export type AutumnUpdatePreview = {
  settings: AutumnSettings;
  workoutId: string;
  sessionId: number;
  version: number;
  projectName: string;
  metric?: AutumnMetric;
  before: UpdateValues;
  after: UpdateValues;
  fields: AutumnUpdateField[];
};

export type AutumnSessionPatch = { start?: string; end?: string; note?: string; reading?: number | null };

export class AutumnResponseError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function defaultAutumnSettings(): AutumnSettings {
  return { baseUrl: DEFAULT_AUTUMN_URL, token: "", username: "" };
}

function baseUrl(settings: AutumnSettings) {
  return settings.baseUrl.trim().replace(/\/+$/, "");
}

async function responsePayload(response: Response) {
  const text = await response.text();
  let payload: Record<string, unknown> = {};
  try {
    const value = text ? JSON.parse(text) : {};
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    payload = value;
  } catch {
    if (response.ok) throw new Error("Autumn returned an unexpected response.");
  }
  if (!response.ok) {
    const detail = typeof payload.detail === "string" ? payload.detail : "";
    const envelope = payload.error && typeof payload.error === "object" ? payload.error as Record<string, unknown> : {};
    const apiError = typeof payload.error === "string" ? payload.error : typeof envelope.message === "string" ? envelope.message : "";
    const fieldDetails = envelope.code === "validation_error" && envelope.details && typeof envelope.details === "object" ? envelope.details : payload;
    const fields = Object.entries(fieldDetails)
      .filter(([key]) => key !== "detail" && key !== "error")
      .flatMap(([key, value]) => (Array.isArray(value) ? value : [value]).map((message) => `${key}: ${String(message)}`))
      .join(" ");
    throw new AutumnResponseError((envelope.code === "validation_error" && fields) || apiError || detail || fields || `Autumn returned ${response.status}.`, response.status);
  }
  return payload;
}

export async function autumnRequest(settings: AutumnSettings, path: string, options: RequestInit = {}, fetcher: FetchLike = fetch, includeAuth = true) {
  if (!baseUrl(settings)) throw new Error("Add the Autumn URL first.");
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");
  if (includeAuth && settings.token) headers.set("Authorization", `Token ${settings.token}`);
  const response = await fetcher(`${baseUrl(settings)}${path}`, { ...options, headers });
  return responsePayload(response);
}

export async function signInToAutumn(settings: AutumnSettings, username: string, password: string, fetcher: FetchLike = fetch) {
  const body = new URLSearchParams({ username, password });
  const payload = await autumnRequest(settings, "/get-auth-token/", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  }, fetcher, false);
  if (typeof payload.token !== "string" || !payload.token) throw new Error("Autumn did not return a token.");
  return payload.token;
}

export async function getAutumnAccount(settings: AutumnSettings, fetcher: FetchLike = fetch) {
  if (!settings.token) throw new Error("Connect to Autumn first.");
  const payload = await autumnRequest(settings, "/api/v2/me/", {}, fetcher);
  const user = payload.user && typeof payload.user === "object" ? payload.user as Record<string, unknown> : payload;
  return String(user.username || user.email || "Autumn");
}

export async function listAutumnProjects(settings: AutumnSettings, fetcher: FetchLike = fetch): Promise<AutumnProject[]> {
  if (!settings.token) throw new Error("Connect to Autumn first.");
  const projects: AutumnProject[] = [];
  const limit = 500;
  for (let offset = 0; ; offset += limit) {
    const path = `/api/v2/projects/?limit=${limit}&offset=${offset}&ordering=name&include=subprojects`;
    const payload = await autumnRequest(settings, path, {}, fetcher);
    const page = Array.isArray(payload.projects) ? payload.projects : [];
    for (const project of page) {
      if (!project || typeof project !== "object") continue;
      const id = Number(project.id);
      if (!Number.isSafeInteger(id) || id <= 0 || typeof project.name !== "string" || !project.name.trim()) continue;
      const subprojects: unknown[] = Array.isArray(project.subprojects) ? project.subprojects : [];
      projects.push({
        id,
        name: project.name,
        status: typeof project.status === "string" ? project.status : undefined,
        context: project.context as AutumnProject["context"],
        subprojects: subprojects.flatMap((subproject) => {
          if (!subproject || typeof subproject !== "object") return [];
          const { id, name } = subproject as Record<string, unknown>;
          return typeof id === "number" && Number.isSafeInteger(id) && id > 0 &&
            typeof name === "string" && name.trim() ? [{ id, name }] : [];
        }),
        metric: parseMetric(project.metric),
      });
    }
    if (page.length < limit || (typeof payload.total === "number" && offset + page.length >= payload.total)) return projects;
  }
}

/** The project's number, read fresh so a metric added or changed in Autumn is respected. */
export async function getAutumnProjectMetric(settings: AutumnSettings, projectId: number, fetcher: FetchLike = fetch) {
  const payload = await autumnRequest(settings, `/api/v2/projects/${projectId}`, { cache: "no-store" }, fetcher);
  return parseMetric(payload.metric);
}

function autumnUpdateValues(session: CompletedWorkout, metric?: AutumnMetric): UpdateValues {
  return {
    start: session.startedAt,
    end: session.endedAt,
    note: workoutSummary(session),
    bodyweight: String(autumnBodyweight(session.bodyweight, metric) ?? ""),
  };
}

export function buildAutumnSessionPayload(session: CompletedWorkout, projectId: number, subprojects?: AutumnSubproject[], reading?: number) {
  const { start, end, note } = autumnUpdateValues(session);
  return {
    project_id: projectId,
    ...(subprojects?.length ? { subproject_ids: subprojects.map(({ id }) => id) } : {}),
    start, end, note,
    ...(reading === undefined ? {} : { reading }),
    uuid: session.id,
  };
}

export async function pushWorkoutToAutumn(
  settings: AutumnSettings,
  session: CompletedWorkout,
  fetcher: FetchLike = fetch,
) {
  if (!settings.token) throw new Error("Connect to Autumn before syncing.");
  if (!settings.projectId || !settings.projectName) throw new Error("Choose the Autumn project for gym sessions.");
  // Autumn rejects a reading for a project without a number, so check before sending one.
  const metric = session.bodyweight.trim() ? await getAutumnProjectMetric(settings, settings.projectId, fetcher) : undefined;
  const reading = autumnBodyweight(session.bodyweight, metric);
  const payload = await autumnRequest(settings, "/api/v2/sessions/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildAutumnSessionPayload(session, settings.projectId, settings.subprojects, reading)),
  }, fetcher);
  const id = Number(payload.id);
  if (!Number.isInteger(id) || id <= 0) throw new Error("Autumn saved the session but did not return its ID.");
  return { id };
}

export function linkedAutumnSessionId(session: CompletedWorkout) {
  const id = session.sync.autumnSessionId;
  return session.sync.status === "synced" && id && Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

function sameValue(field: AutumnUpdateField, left: string, right: string) {
  if (field === "note") return left === right;
  if (field === "bodyweight") return left === right || (left !== "" && right !== "" && Number(left) === Number(right));
  return Date.parse(left) === Date.parse(right);
}

export async function readAutumnWorkoutUpdate(
  settings: AutumnSettings,
  session: CompletedWorkout,
  fetcher: FetchLike = fetch,
): Promise<AutumnUpdatePreview> {
  const sessionId = linkedAutumnSessionId(session);
  if (!sessionId) throw new Error("This workout has no linked Autumn session.");
  if (!settings.token) throw new Error("Connect to Autumn in More → Autumn to review this update.");

  const remote = await autumnRequest(settings, `/api/v2/sessions/${sessionId}`, { cache: "no-store" }, fetcher);
  if (remote.id !== sessionId || remote.uuid !== session.id.toLowerCase()) {
    throw new Error("This Autumn session belongs to a different workout. Check your Autumn connection.");
  }
  const { start, end, note, version } = remote;
  if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 1 ||
      typeof start !== "string" || !Number.isFinite(Date.parse(start)) ||
      typeof end !== "string" || !Number.isFinite(Date.parse(end)) ||
      (typeof note !== "string" && note !== null)) {
    throw new Error("Autumn did not return a completed session with the fields needed to review this update.");
  }
  const project = remote.project as { id?: unknown; name?: unknown } | undefined;
  const reading = remote.reading && typeof remote.reading === "object" ? remote.reading as Record<string, unknown> : undefined;
  let metric = parseMetric(reading);
  if (!metric && session.bodyweight.trim() && typeof project?.id === "number") {
    metric = await getAutumnProjectMetric(settings, project.id, fetcher);
  }
  if (!isBodyweightMetric(metric)) metric = undefined;
  const before = { start, end, note: note ?? "", bodyweight: typeof reading?.value === "number" ? String(reading.value) : "" };
  const after = autumnUpdateValues(session, metric);
  return {
    settings, workoutId: session.id, sessionId, version,
    projectName: typeof project?.name === "string" ? project.name : "",
    metric, before, after,
    fields: updateFields.filter((field) => (field !== "bodyweight" || metric) && !sameValue(field, before[field], after[field])),
  };
}

export function buildAutumnWorkoutUpdatePatch(
  preview: AutumnUpdatePreview,
  selected: readonly AutumnUpdateField[],
  note: string,
) {
  const patch: AutumnSessionPatch = {};
  for (const field of preview.fields) {
    const value = field === "note" ? note.trim() : preview.after[field];
    if (!selected.includes(field) || sameValue(field, value, preview.before[field])) continue;
    if (field === "bodyweight") patch.reading = value === "" ? null : Number(value);
    else patch[field] = value;
  }
  return patch;
}

export async function applyAutumnWorkoutUpdate(
  settings: AutumnSettings,
  session: CompletedWorkout | undefined,
  preview: AutumnUpdatePreview,
  selected: readonly AutumnUpdateField[],
  note: string,
  fetcher: FetchLike = fetch,
) {
  if (baseUrl(settings) !== baseUrl(preview.settings) || settings.token !== preview.settings.token) {
    throw new Error("The Autumn connection changed. Review the update again.");
  }
  if (!session || session.id !== preview.workoutId || linkedAutumnSessionId(session) !== preview.sessionId) {
    throw new Error("The linked workout changed. Review the update again.");
  }
  const current = autumnUpdateValues(session, preview.metric);
  if (updateFields.some((field) => !sameValue(field, current[field], preview.after[field]))) {
    throw new Error("This workout changed while you were reviewing it. Review the update again.");
  }
  const patch = buildAutumnWorkoutUpdatePatch(preview, selected, note);
  if (!Object.keys(patch).length) return;
  if (Date.parse(patch.end ?? preview.before.end) < Date.parse(patch.start ?? preview.before.start)) {
    throw new Error("The selected changes would end the session before it starts.");
  }
  try {
    await autumnRequest(settings, `/api/v2/sessions/${preview.sessionId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "If-Match": String(preview.version) },
      body: JSON.stringify(patch),
    }, fetcher);
  } catch (error) {
    if (error instanceof AutumnResponseError && (error.status === 409 || error.status === 412)) {
      throw new Error("This session changed in Autumn. Refresh the preview to review the latest version.");
    }
    throw error;
  }
}
