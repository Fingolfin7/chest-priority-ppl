import { Fragment, StrictMode, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { initializeCloudPhotoBackup } from "./cloudPhotoBackup";
import { startCloudRecordsBackup } from "./cloudRecordsBackup";
import {
  DEFAULT_AUTUMN_URL, canSyncWorkout, clearAutumnProject, confirmedAutumnProject, autumnDestination, autumnDestinationLabel, autumnMetricLabel, defaultAutumnSettings, getAutumnAccount,
  isBodyweightMetric, listAutumnProjects, pushWorkoutToAutumn, signInToAutumn, type AutumnProject, type AutumnSettings,
} from "./autumn";
import { syncWeighInsToAutumn, type WeighInLinks } from "./autumnWeighIns";
import { TrendChart } from "./TrendChart";
import { SessionHistory } from "./SessionHistory";
import { DataMenu } from "./DataMenu";
import { PeerSyncPanel } from "./PeerSyncPanel";
import { PeerSyncManager } from "./peerSyncManager";
import type { SyncSnapshot } from "./peerSyncModel";
import { parseBackupText } from "./transfer";
import { pruneCompletedDrafts, type DraftMap } from "./drafts";
import { canonicalizeHistory, type HistoryMap, type SavedSession, type SetEntry } from "./historyMigration";
import { nextStep, setTarget } from "./progression";
import { availableChartExercises, exerciseMetricSeries } from "./progressModel";
import {
  WORKOUT_SEQUENCE, addWorkoutToHistory, completeWorkout, createActiveWorkout, elapsedLabel,
  migrateLegacyHistory, selectedExerciseSets, sessionsInLastDays, workoutDurationMinutes,
  workoutSummary, workoutLabel, isWorkoutKey, type ActiveWorkout, type CompletedWorkout, type WorkoutKey,
} from "./sessionModel";
import { defaultWorkouts, defaultPlanState } from "./defaultPlan";
import { attachBodyProgressSync } from "./bodyProgressModel";
import { BodyProgress } from "./BodyProgress";
import { LiftGoals, OPEN_LIFT_GOALS_KEY } from "./LiftGoals";
import { activeLiftGoals, goalMarksReachedAt, liftGoalProgress, type LiftGoalsData } from "./liftGoalModel";
import { Nutrition } from "./Nutrition";
import { PhotoProgress } from "./PhotoProgress";
import { PlanImageViewer, PlanPanel, SessionPlanEditor } from "./PlanPanel";
import { currentPhase, programQueue, trainingForWorkout, normalizePlanState, phaseSequence, phaseProgramName, phaseProgramId, nextWorkoutForPhase, PLAN_STORAGE_KEY, type TrainingPhase, type PlanExercise, type PlanWorkouts } from "./planModel";
import { createFreeSession, freeSessionCatalog, addFreeSessionExercise, addWorkoutExercise } from "./freeSession";
import { FreeSessionPicker } from "./FreeSessionPicker";
import { ExercisePicker } from "./ExercisePicker";
import { ExerciseImages } from "./ExerciseImages";
import { ExpandableDescription } from "./ExpandableDescription";
import { recentExerciseNames, rememberedExercises } from "./exerciseLibrary";
import { workoutAccent } from "./workoutAccent";
import "./app.css";
import "./exerciseLibrary.css";
import "./workSets.css";
import { fillTargets, hasReps, workSetTotals } from "./workSets";

type Theme = "light" | "dark";
type AppView = "train" | "food" | "sessions" | "progress" | "plan";
type Demo = { label: string; slug: string };
type Exercise = PlanExercise;
type LightboxImage = { src: string; alt: string };
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

function NavigationIcon({ view }: { view: AppView }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">{view === "train" ? <path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12" /> : view === "progress" ? <path d="m3 17 6-6 4 3 8-9M17 5h4v4" /> : view === "sessions" ? <><path d="M8 5h13M8 12h13M8 19h13" /><path d="M3 5h1M3 12h1M3 19h1" /></> : view === "food" ? <><path d="M3.5 11h17a8.5 8.5 0 0 1-17 0Z" /><path d="M9 7.5c0-1.5 1.5-1.5 1.5-3M13.5 7.5c0-1.5 1.5-1.5 1.5-3" /></> : <><rect x="5" y="3.5" width="14" height="17" rx="2" /><path d="M9 8h6M9 12h6M9 16h4" /></>}</svg>;
}

function ThemeIcon({ theme }: { theme: Theme }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">{theme === "dark"
    ? <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></>
    : <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />}</svg>;
}

const HISTORY_KEY = "rolling-ppl-history-v1";
const DRAFTS_KEY = "rolling-ppl-drafts-v1";
const THEME_KEY = "rolling-ppl-theme-v1";
const WORKOUTS_KEY = "rolling-ppl-workouts-v2";
const ACTIVE_WORKOUT_KEY = "rolling-ppl-active-workout-v2";
const NEXT_WORKOUT_KEY = "rolling-ppl-next-workout-v1";
const AUTUMN_KEY = "rolling-ppl-autumn-v1";
// Weigh-in ID → Autumn reading, kept only in the browser that holds the Autumn token.
const AUTUMN_WEIGH_INS_KEY = "rolling-ppl-autumn-weigh-ins-v1";
const APP_VIEW_KEY = "rolling-ppl-app-view-v1";
const VOLUME_EXERCISES_KEY = "rolling-ppl-volume-exercises-v1";
const LOAD_EXERCISES_KEY = "rolling-ppl-load-exercises-v1";
const CHECKPOINTS_KEY = "rolling-ppl-exercise-checkpoints-v1";
const SUMMARY_KEY = "rolling-ppl-dismissed-summary-v1";
const AUTUMN_RETRY_DAYS = 3;

type ExerciseCheckpoint = { workoutId: string; fingerprint: string };
type CheckpointMap = Record<string, ExerciseCheckpoint>;
type SaveResult = { ok: boolean; message: string };
type FinishSummary = { exerciseCount: number; exerciseTotal: number; setCount: number; missingMust: string[]; unsaved: string[] };

function readStored<T>(key: string, fallback: T): T {
  const value = localStorage.getItem(key);
  if (value === null) return fallback;
  try { return JSON.parse(value) as T; }
  catch { return typeof fallback === "string" ? value as T : fallback; }
}

function storeLocal(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch { return false; }
}

function exerciseFingerprint(entries: SetEntry[]) {
  const result = selectedExerciseSets(entries);
  return result.error || !result.sets.length ? "" : JSON.stringify(result.sets.map(({ load, reps }) => ({ load, reps })));
}

function setRange(value: string) { const values = value.match(/\d+/g)?.map(Number) ?? [1]; return { min: values[0], max: values.at(-1) ?? values[0] }; }
const setLabel = (entry: SetEntry) => `${entry.load.trim() || "BW"} × ${entry.reps}`;
function formatSession(session: SavedSession) { return session.sets.map(setLabel).join(" · "); }

const workouts = defaultWorkouts;

function exerciseNames(exercise: Exercise) { return exercise.alternatives ?? [exercise.name]; }

function selectedExerciseName(exercise: Exercise, choices: Record<string, string>) {
  const names = exerciseNames(exercise);
  return names.includes(choices[exercise.name]) ? choices[exercise.name] : names[0];
}

function resolvedExercises(exercises: Exercise[], choices: Record<string, string>) {
  return exercises.map((exercise) => ({ ...exercise, name: selectedExerciseName(exercise, choices) }));
}

function workoutExerciseNames(exercises: Exercise[]) {
  return new Set(exercises.flatMap(exerciseNames));
}

const exerciseWorkouts = Object.fromEntries(WORKOUT_SEQUENCE.flatMap((workout) => workouts[workout].exercises.flatMap((exercise) => exerciseNames(exercise).map((name) => [name, workout])))) as Record<string, WorkoutKey>;



function DemoStrip({ demo, exercise, onOpen }: { demo: Demo; exercise: string; onOpen: (image: LightboxImage) => void }) {
  return <figure className="demo-strip"><ExerciseImages key={demo.slug} slug={demo.slug} label={demo.label} onOpen={onOpen} /><figcaption>{demo.label}</figcaption><a className="image-source" href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noreferrer" aria-label={`Public-domain image source for ${exercise}`}>source</a></figure>;
}

function WorkoutClock({ startedAt, endedAt }: { startedAt: string; endedAt?: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (endedAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [endedAt]);
  const label = elapsedLabel(startedAt, endedAt ? Date.parse(endedAt) : now);
  return <strong aria-label={`Elapsed time ${label}`}>{label}</strong>;
}

function TrainingRail({ next, phase, active, finishEndedAt, finishing, onSetNext, onStart, onFinish, onCancel }: {
  next: WorkoutKey; active: ActiveWorkout | null; finishEndedAt?: string; finishing: boolean; phase: TrainingPhase;
  onSetNext: (workout: WorkoutKey) => void; onStart: () => void; onFinish: () => void; onCancel: () => void;
}) {
  const workout = active?.workout ?? next;
  const label = workoutLabel(workout, active?.training ?? phase);
  const sequence = phaseSequence(phase);
  const accent = workoutAccent(workout, active?.training?.sequence ?? sequence, active?.training?.sessionKind === "free");
  return <section className={`training-rail ${workout} ${accent}`} aria-labelledby="training-title">
    <div className="rail-main">
      <div className="rail-copy"><span className="eyebrow">{active ? "Workout in progress" : "Next workout"}</span><h2 id="training-title">{label}</h2>{active && <p>Started {new Date(active.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>}</div>
      {active ? <div className="rail-live"><WorkoutClock startedAt={active.startedAt} endedAt={finishEndedAt} /><button className="primary-action" type="button" onClick={onFinish} disabled={finishing}>Finish workout</button><button className="text-action" type="button" onClick={onCancel}>Cancel</button></div>
        : <div className="rail-start"><div className="sequence-dots" aria-label="Workout sequence">{sequence.map((item) => <span key={item} className={item === next ? "current" : ""}>{workoutLabel(item, phase)}</span>)}</div><button className="primary-action" type="button" onClick={onStart}>Start {workoutLabel(next, phase)}</button><details className="next-picker"><summary>Change next</summary><div>{sequence.map((item) => <button type="button" key={item} onClick={() => onSetNext(item)}>{workoutLabel(item, phase)}</button>)}</div></details></div>}
    </div>
  </section>;
}

function sessionStats(session: CompletedWorkout) {
  const sets = session.exercises.flatMap((exercise) => exercise.sets);
  const volume = sets.reduce((sum, set) => { const load = Number(set.load); const reps = Number(set.reps); return load > 0 && reps > 0 ? sum + load * reps : sum; }, 0);
  return { sets: sets.length, volume: Math.round(volume) };
}

const weeksBetween = (from: string, to: string) => Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / (7 * 86_400_000)));
const shortDate = (value: string) => new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short" });

function WorkoutSummary({ session, history, liftGoals, autumnReady, onSync, onConnect, onDismiss, onGoals }: {
  session: CompletedWorkout; history: HistoryMap; liftGoals?: LiftGoalsData; autumnReady: boolean; onSync: (session: CompletedWorkout) => void; onConnect: () => void; onDismiss: () => void; onGoals: () => void;
}) {
  const stats = useMemo(() => sessionStats(session), [session]);
  const reached = useMemo(() => goalMarksReachedAt(liftGoals, history, session.endedAt), [liftGoals, history, session.endedAt]);
  const { status } = session.sync;
  return <section className={`workout-summary ${session.workout} ${workoutAccent(session.workout, session.training?.sequence ?? WORKOUT_SEQUENCE, session.training?.sessionKind === "free")}`} aria-labelledby="summary-title">
    <div className="summary-heading"><div><span className="eyebrow">Workout saved</span><h2 id="summary-title">{workoutLabel(session.workout, session.training)} · {workoutDurationMinutes(session)} min</h2></div><button className="text-action" type="button" onClick={onDismiss}>Done</button></div>
    <dl className="summary-stats"><div><dt>Exercises</dt><dd>{session.exercises.length}</dd></div><div><dt>Work sets</dt><dd>{stats.sets}</dd></div><div><dt>Volume</dt><dd>{stats.volume ? `${stats.volume.toLocaleString()} kg` : "—"}</dd></div></dl>
    {reached.length > 0 && <ul className="summary-goals">{reached.map(({ goal, mark, step, steps }) => mark.final
      ? <li className="final" key={`${goal.id}-${mark.load}`}><svg width="40" height="40" viewBox="0 0 42 42" aria-hidden="true"><circle cx="21" cy="21" r="18" fill="none" stroke="var(--accent-5)" strokeWidth="4" /><path d="M13.5 21.5l5 5 10-11" fill="none" stroke="var(--accent-5)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" /></svg><div><span>Goal reached</span><strong>{goal.exercise} · {mark.load} kg × {mark.reps}</strong><small>Set {shortDate(goal.createdAt)} · reached {shortDate(session.endedAt)} · {weeksBetween(goal.createdAt, session.endedAt)} week{weeksBetween(goal.createdAt, session.endedAt) === 1 ? "" : "s"}</small><button className="secondary-action" type="button" onClick={onGoals}>Set your next goal</button></div></li>
      : <li key={`${goal.id}-${mark.load}`}><svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="16" fill="color-mix(in srgb, var(--accent-5) 18%, transparent)" /><path transform="translate(17 17.5)" d="M0 -9l2.6 5.4 5.9.7-4.4 4 1.2 5.8-5.3-3-5.3 3 1.2-5.8-4.4-4 5.9-.7z" fill="var(--accent-5)" /></svg><div><span>Step reached</span><strong>{goal.exercise} · {mark.load} kg × {mark.reps}</strong><small>Step {step} of {steps} toward {goal.load} kg × {goal.reps}{step < steps - 1 ? ` · next: ${goal.steps[step]} kg` : ""}</small></div></li>)}</ul>}
    <div className={`summary-sync ${status}`} role="status">
      {status === "synced" ? <p>Synced to Autumn{session.sync.projectName ? ` · ${autumnDestinationLabel(session.sync)}` : ""} <b aria-hidden="true">✓</b></p>
        : status === "syncing" ? <p>Sending to Autumn…</p>
        : status === "error" ? <><p>{session.sync.message || "Autumn sync failed."}</p><button className="secondary-action" type="button" onClick={() => onSync(session)}>Try again</button></>
        : autumnReady ? <><p>Waiting to send to Autumn.</p><button className="secondary-action" type="button" onClick={() => onSync(session)}>Send now</button></>
        : <><p>Saved on this device.</p><button className="text-action" type="button" onClick={onConnect}>Connect Autumn</button></>}
    </div>
  </section>;
}

function FinishWorkout({ workout, bodyweight, note, error, summary, free, onBodyweight, onNote, onBack, onSave }: {
  workout: WorkoutKey; bodyweight: string; note: string; error: string; summary: FinishSummary; free?: boolean; onBodyweight: (value: string) => void; onNote: (value: string) => void; onBack: () => void; onSave: () => void;
}) {
  const warnings = [...(summary.missingMust.length ? [`No sets entered for ${summary.missingMust.join(", ")}.`] : []), ...(summary.unsaved.length ? [`Unsaved changes in ${summary.unsaved.join(", ")}.`] : [])];
  return <section className="finish-panel" aria-labelledby="finish-title"><div><span className="eyebrow">Finish {workout}</span><h2 id="finish-title">Close the session</h2><p>{free ? "Review your sets before saving. Your programme sequence stays where it is." : "Review what the app detected before saving and advancing."}</p><div className="finish-summary"><strong>{summary.exerciseCount} of {summary.exerciseTotal} exercises</strong><span>{summary.setCount} work set{summary.setCount === 1 ? "" : "s"}</span></div>{warnings.length > 0 && <div className="finish-warning" role="status">{warnings.map((warning) => <p key={warning}>{warning}</p>)}<small>A shortened workout is allowed. Save only if this count is right.</small></div>}</div><div className="finish-fields"><label><span>Bodyweight</span><div><input value={bodyweight} onChange={(event) => onBodyweight(event.target.value)} inputMode="decimal" placeholder="64.6" /><small>kg</small></div></label><label><span>Session note</span><textarea value={note} onChange={(event) => onNote(event.target.value)} rows={3} placeholder="How it felt, anything unusual…" /></label></div>{error && <p className="form-error" role="alert">{error}</p>}<div className="finish-actions"><button type="button" className="primary-action" onClick={onSave}>Save workout</button><button type="button" className="secondary-action" onClick={onBack}>Keep training</button></div></section>;
}

const volumeLabel = (kg: number | null) => kg === null ? "—" : `${kg.toLocaleString("en", { maximumFractionDigits: 2 })} kg`;

function ExerciseRow({ exercise, index, choice, onOpen, history, draft, enabled, paused, checked, expanded, onToggle, onChoiceChange, onDraftChange, onSave }: {
  exercise: Exercise; index: number; onOpen: (image: LightboxImage) => void; history: SavedSession[]; draft: SetEntry[]; enabled: boolean; paused?: boolean; checked: boolean; expanded: boolean; onToggle: () => void; onDraftChange: (entries: SetEntry[]) => void; onSave: (entries: SetEntry[]) => SaveResult;
  choice?: { slot: string; options: string[]; selected: string }; onChoiceChange?: (slot: string, exercise: string) => void;
}) {
  const [message, setMessage] = useState("");
  const range = setRange(exercise.sets);
  const entries = Array.from({ length: Math.max(range.max, draft.length) }, (_, i) => draft[i] ?? { load: "", reps: "" });
  const previous = history[0];
  const visibleDemos = choice ? exercise.demos.filter(demo => demo.label === choice.selected) : exercise.demos;
  const targets = entries.map((_, i) => setTarget(exercise.reps, history, i, range.min));
  const filled = fillTargets(entries, targets);
  const nextEmpty = entries.findIndex(entry => !hasReps(entry));
  const entered = entries.filter(hasReps).length;
  const totals = workSetTotals(entries);
  const previousVolume = workSetTotals(previous?.sets ?? []).volume;
  const change = (next: SetEntry[]) => {
    onDraftChange(next);
    setMessage("");
  };
  const updateEntry = (index: number, field: "load" | "reps", value: string) =>
    change(entries.map((entry, i) => i === index ? { ...entry, [field]: value } : entry));
  const save = () => {
    const result = onSave(entries);
    setMessage(result.ok ? "" : result.message);
  };
  const firstTarget = targets[0];
  const summary = checked ? `Saved · ${selectedExerciseSets(entries).sets.map(setLabel).join(" · ")}` :
    previous ? `Last · ${formatSession(previous)}` : `${exercise.sets} sets · ${exercise.reps} reps`;
  return <article className={`exercise-row ${exercise.priority} ${enabled ? "logging" : "reference"} ${expanded ? "expanded" : "collapsed"}`}>
    <button className="exercise-checklist-row" type="button" aria-expanded={expanded} onClick={onToggle}>
      <span className={`checklist-mark ${checked ? "saved" : ""}`} aria-hidden="true">{checked ? "✓" : index + 1}</span>
      <span className="checklist-copy"><strong>{exercise.name}</strong>
        <small>{expanded ? `Exercise ${index + 1} · ${exercise.priority === "must" ? "Must do" : "If time"}` : summary}</small>
      </span>
      {expanded ? <span className="set-progress">
        <span aria-hidden="true">{entries.map((entry, i) =>
          <i className={hasReps(entry) ? "filled" : i === nextEmpty && enabled ? "next" : ""} key={i} />)}</span>
        {entered} of {entries.length} logged
      </span> : <>
        {firstTarget && <span className="checklist-target"><small>Target</small><strong>{firstTarget.load} × {firstTarget.reps}</strong></span>}
        <span className={`priority-badge ${exercise.priority}`}>{exercise.priority === "must" ? "Must do" : "If time"}</span>
        <span className="checklist-chevron" aria-hidden="true">+</span>
      </>}
    </button>
    {expanded && <div className="exercise-detail">
      {visibleDemos.length > 0 && <div className={`demo-grid ${visibleDemos.length > 1 ? "has-options" : ""}`}>
        {visibleDemos.map(demo => <DemoStrip key={demo.slug} demo={demo} exercise={exercise.name} onOpen={onOpen} />)}
      </div>}
      <div className="exercise-info">
        {choice && <div className="exercise-choice"><span>Choose for this session</span>
          <div role="radiogroup" aria-label={`Choose an exercise for ${choice.slot}`}>{choice.options.map(option =>
            <button key={option} type="button" role="radio" aria-checked={choice.selected === option}
              className={choice.selected === option ? "selected" : ""} disabled={!enabled}
              onClick={() => onChoiceChange?.(choice.slot, option)}>{option}</button>)}</div>
        </div>}
        <div className="work-prescription"><strong>{exercise.sets} sets × {exercise.reps} reps</strong>
          <span>{exercise.rest && `${exercise.rest} rest · `}2 RIR</span>
        </div>
        {(exercise.warmup || exercise.cue) && <details className="work-technique">
          <summary>{exercise.warmup ? "Warm-up and technique" : "Technique"}</summary>
          {exercise.warmup && <p>Optional warm-up · {exercise.warmup}</p>}
          <ExpandableDescription key={exercise.name} text={exercise.cue} className="cue" />
        </details>}
        <section className="work-log" aria-label={`Progressive overload log for ${exercise.name}`}>
          <div className="work-heading"><h4>{enabled ? "Today’s sets" : paused ? "Logged sets" : "Today’s targets"}</h4>
            {enabled && filled.some((item, i) => item !== entries[i]) &&
              <button type="button" onClick={() => change(filled)}>Fill remaining targets</button>}
          </div>
          {!enabled && <p>{paused ? "Finishing up. Choose Keep training to change sets." : "Start this workout to enter sets."}</p>}
          <div className="work-grid work-labels" aria-hidden="true">
            <span>Set</span><span>Last</span><span>Target</span><span>Load (kg{exercise.loadSuffix})</span><span>Reps</span>
          </div>
          {entries.map((entry, i) => {
            const target = targets[i];
            const last = previous?.sets[i];
            return <div key={i} className={`work-grid work-entry ${i === nextEmpty && enabled ? "current" : ""}`}>
              <span>{i + 1}{i >= range.min && <small>{i >= range.max ? "Extra" : "Opt."}</small>}</span>
              <span>{last ? setLabel(last) : "—"}</span>
              <span>{target ? setLabel(target) : "—"}</span>
              <input disabled={!enabled} value={entry.load} onChange={event => updateEntry(i, "load", event.target.value)}
                inputMode="decimal" maxLength={12} placeholder="–" aria-label={`${exercise.name} set ${i + 1} load${target ? `, target ${target.load}` : ""}`} />
              <input disabled={!enabled} value={entry.reps} onChange={event => updateEntry(i, "reps", event.target.value)}
                type="number" inputMode="numeric" min="1" max="99" placeholder="–" aria-label={`${exercise.name} set ${i + 1} reps${target ? `, target ${target.reps}` : ""}`} />
            </div>;
          })}
          {enabled && <>
            <div className="work-tools">
              {entries.length < 12 && <button type="button" onClick={() => change([...entries, { load: "", reps: "" }])}>＋ Add set</button>}
              {entries.length > range.max && <button type="button" onClick={() => {
                const last = entries.at(-1)!;
                if ((!last.load.trim() && !last.reps.trim()) || window.confirm("Remove the last extra set?")) change(entries.slice(0, -1));
              }}>Remove last set</button>}
            </div>
            <p>Leave load blank for bodyweight.</p>
          </>}
          {(enabled || paused) && <div className="work-totals">
            <span>Completed reps<strong>{totals.reps}</strong></span>
            <span>Volume<strong>{volumeLabel(totals.volume)}</strong></span>
            <span>Last session<strong>{volumeLabel(previousVolume)}</strong></span>
          </div>}
          {enabled && <div className="work-save">
            <span role="status" className={message ? "form-error" : ""}>{message || (checked ? "Saved on this device." : entered ? "Unsaved changes." : "")}</span>
            <button type="button" disabled={checked} onClick={save}>{checked ? "Saved ✓" : "Save exercise"}</button>
          </div>}
          <p className="work-target">{nextStep(exercise.reps, history, range.min)}</p>
          {history.length > 0 && <details className="history"><summary>History ({history.length})</summary>
            <ol>{history.slice(0, 5).map(session => <li key={session.id}>
              <time dateTime={session.savedAt}>{new Date(session.savedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</time>
              <span>{formatSession(session)}</span>
            </li>)}</ol>
          </details>}
        </section>
      </div>
    </div>}
  </article>;
}

function Workout({ workout, accent, data, free, onOpen, history, drafts, choices, enabled, activeWorkoutId, checkpoints, onChoiceChange, onDraftChange, onSave }: { workout: WorkoutKey; accent: string; data: PlanWorkouts[WorkoutKey]; free?: boolean; onOpen: (image: LightboxImage) => void; history: HistoryMap; drafts: DraftMap; choices: Record<string, string>; enabled: boolean; activeWorkoutId?: string; checkpoints: CheckpointMap; onChoiceChange: (slot: string, exercise: string) => void; onDraftChange: (name: string, entries: SetEntry[]) => void; onSave: (name: string, entries: SetEntry[]) => SaveResult }) {
  const [selection, setSelection] = useState(() => ({ name: data.exercises.find((exercise) => exercise.priority === "must")?.name ?? data.exercises[0]?.name ?? "", count: data.exercises.length }));
  const lastExercise = data.exercises.at(-1)?.name;
  const openExercise = free && selection.count !== data.exercises.length ? lastExercise : selection.name;
  const mustDoCount = data.exercises.filter((exercise) => exercise.priority === "must").length; const optionalCount = data.exercises.length - mustDoCount;
  return <section className={`workout ${workout} ${accent}${activeWorkoutId ? " is-active" : ""}`} aria-labelledby={`${workout}-title`}><header className="workout-header"><div><h2 id={`${workout}-title`}>{data.name ?? workoutLabel(workout)}</h2><p>{data.summary}</p></div><span>{free ? `${data.exercises.length} chosen` : `${mustDoCount} must · ${optionalCount} if time`}</span></header><div className="exercise-list">{data.exercises.map((slot, index) => { const name = selectedExerciseName(slot, choices); const exercise = { ...slot, name }; const checked = Boolean(activeWorkoutId && checkpoints[name]?.workoutId === activeWorkoutId && checkpoints[name]?.fingerprint === exerciseFingerprint(drafts[name] ?? [])); const choice = slot.alternatives ? { slot: slot.name, options: slot.alternatives, selected: name } : undefined; return <Fragment key={slot.name}>{!free && slot.priority === "optional" && data.exercises[index - 1]?.priority !== "optional" && <div className="optional-divider"><span>If time</span></div>}<ExerciseRow key={JSON.stringify([activeWorkoutId, name])} exercise={exercise} index={index} choice={choice} onOpen={onOpen} history={history[name] ?? []} draft={drafts[name] ?? []} enabled={enabled} paused={Boolean(activeWorkoutId) && !enabled} checked={checked} expanded={openExercise === slot.name} onToggle={() => setSelection({ name: openExercise === slot.name ? "" : slot.name, count: data.exercises.length })} onChoiceChange={onChoiceChange} onDraftChange={(entries) => onDraftChange(name, entries)} onSave={(entries) => onSave(name, entries)} /></Fragment>; })}</div></section>;
}

function ExerciseChart({ history, liftGoals, selected, onSelectedChange }: { history: HistoryMap; liftGoals?: LiftGoalsData; selected: string; onSelectedChange: (exercise: string) => void }) {
  const [metric, setMetric] = useState<"load" | "volume">("load");
  const available = useMemo(() => availableChartExercises(history), [history]);
  const current = available.includes(selected) ? selected : available[0] ?? "";
  const series = exerciseMetricSeries(history, current ? [current] : [], metric);
  const unit = metric === "volume" ? "kg\u00b7reps" : "kg";
  // Stars mark only the steps and goals you set; the line shows the next one.
  const goals = metric === "load" ? (liftGoals?.goals ?? []).filter((goal) => !goal.deleted && goal.exercise === current).map((goal) => liftGoalProgress(goal, history)) : [];
  const markers = goals.flatMap((progress) => progress.marks.filter((mark) => mark.reachedOn).map((mark) => ({ date: mark.reachedOn!, label: `${mark.load} × ${mark.reps}` })));
  const next = goals.find((progress) => !progress.reached)?.next;
  return <article className={`chart-card exercise-chart-card metric-${metric}`}><div className="chart-card-heading"><div><h3>Lift progression</h3><p>{metric === "load" ? "Heaviest completed work set in each of the last 16 sessions." : "Recorded load multiplied by reps in each of the last 16 sessions."}</p></div><label className="lift-select">Lift<select aria-label="Choose a lift to chart" value={current} onChange={(event) => onSelectedChange(event.target.value)}>{available.map((exercise) => <option key={exercise} value={exercise}>{exercise}</option>)}</select></label></div><div className="chart-metric-tabs" role="group" aria-label="Lift chart measure"><button type="button" aria-pressed={metric === "load"} onClick={() => setMetric("load")}>Working load</button><button type="button" aria-pressed={metric === "volume"} onClick={() => setMetric("volume")}>Session volume</button></div><TrendChart series={series} unit={unit} emptyTitle={current ? "No numeric loads for this lift." : "No recorded lifts yet."} emptyHint={current ? "Loads recorded as BW or text cannot be plotted in kilograms." : "Finish a workout to begin the record."} label={`${metric === "load" ? "Working load" : "Training volume"} for ${current || "no selected lift"}`} markers={markers} target={next ? { value: next.load, label: `${next.final ? "Goal" : "Next step"} · ${next.load} × ${next.reps}` } : undefined} />{metric === "volume" && <p className="chart-footnote">Dumbbell values remain per dumbbell; bodyweight and text loads are excluded.</p>}</article>;
}

function bestRecordedSet(sessions: SavedSession[]) {
  const sets = sessions.flatMap((session) => session.sets); const numeric = sets.filter((set) => Number.isFinite(Number(set.load)) && Number(set.load) > 0);
  if (numeric.length) return numeric.sort((left, right) => Number(right.load) - Number(left.load) || Number(right.reps) - Number(left.reps))[0];
  return sets.sort((left, right) => Number(right.reps) - Number(left.reps))[0];
}

function Progress({ sessions, history, liftGoals, phase, phases, onPlan, onGoalsChange }: { sessions: CompletedWorkout[]; history: HistoryMap; liftGoals?: LiftGoalsData; phase: TrainingPhase; phases: TrainingPhase[]; onPlan: () => void; onGoalsChange: (data: LiftGoalsData) => void }) {
  const [tab, setTab] = useState<"body" | "lifts" | "photos">(() => {
    const saved = readStored<string>("rolling-ppl-progress-tab-v1", "body");
    return saved === "lifts" || saved === "photos" ? saved : "body";
  });
  const savedLift = readStored<string[]>(LOAD_EXERCISES_KEY, readStored<string[]>(VOLUME_EXERCISES_KEY, []))[0] ?? "Barbell bench press";
  const [selectedLift, setSelectedLift] = useState(savedLift);
  useEffect(() => { storeLocal("rolling-ppl-progress-tab-v1", tab); }, [tab]);
  useEffect(() => { storeLocal(LOAD_EXERCISES_KEY, [selectedLift]); storeLocal(VOLUME_EXERCISES_KEY, [selectedLift]); }, [selectedLift]);
  const recent = sessionsInLastDays(sessions, 28); const timed = recent.filter((session) => session.sync.status !== "legacy").map(workoutDurationMinutes).filter((duration) => duration > 0);
  const average = timed.length ? Math.round(timed.reduce((sum, duration) => sum + duration, 0) / timed.length) : 0;
  const liftHistory = Object.entries(history).filter(([, saved]) => saved.length > 0);
  const goalTags = new Map(activeLiftGoals(liftGoals, history).map((goal) => [goal.exercise, `Goal ${goal.load} × ${goal.reps}`]));
  return <section className="progress" aria-labelledby="progress-title"><div className="section-heading progress-heading"><div><h2 id="progress-title">Progress</h2></div></div><div className="workout-tabs progress-tabs" role="tablist" aria-label="Progress to view">{(["body", "lifts", "photos"] as const).map((item) => <button key={item} type="button" role="tab" aria-selected={tab === item} className={tab === item ? "active push" : ""} onClick={() => { setTab(item); window.scrollTo({ top: 0 }); }}>{item === "body" ? "Body" : item === "lifts" ? "Lifts" : "Photos"}</button>)}</div>{tab === "body" ? <BodyProgress sessions={sessions} history={history} phase={phase} phases={phases} onPhotos={() => { setTab("photos"); window.scrollTo({ top: 0 }); }} onPlan={onPlan} /> : tab === "photos" ? <PhotoProgress /> : <><div className="progress-support"><article className="frequency-card"><span>Last 28 days</span><strong>{recent.length}</strong><p>completed workout{recent.length === 1 ? "" : "s"}{average ? ` · ${average} min average` : ""}</p><div>{[...new Set(recent.map(session => session.workout))].map((workout) => <span className={`${workout} ${workoutAccent(workout, recent.find(session => session.workout === workout)?.training?.sequence ?? phaseSequence(phase), recent.find(session => session.workout === workout)?.training?.sessionKind === "free")}`} key={workout}>{workoutLabel(workout, recent.find(session => session.workout === workout)?.training)} <b>{recent.filter((session) => session.workout === workout).length}</b></span>)}</div></article></div><div className="lift-analysis"><ExerciseChart history={history} liftGoals={liftGoals} selected={selectedLift} onSelectedChange={setSelectedLift} /><LiftGoals data={liftGoals} history={history} phase={phase} selected={selectedLift} onChange={onGoalsChange} onSelectLift={setSelectedLift} /><details className="lift-progress lift-collapsible"><summary><span><h3>Recorded lifts</h3><small>{liftHistory.length ? `${liftHistory.length} lift${liftHistory.length === 1 ? "" : "s"} · choose one to update the chart` : "None yet"}</small></span></summary><div className="lift-collapsible-body">{liftHistory.length ? <div className="lift-grid">{liftHistory.map(([name, saved]) => { const record = bestRecordedSet(saved); return <details className={selectedLift === name ? "selected" : ""} key={name}><summary aria-current={selectedLift === name ? "true" : undefined} onClick={() => setSelectedLift(name)}><span>{name}{goalTags.has(name) && <><br /><em className="lift-goal-tag">{goalTags.get(name)}</em></>}</span><strong>{record ? `${record.load || "BW"} × ${record.reps}` : "—"}<small>recorded best</small></strong></summary><ol>{saved.slice(0, 4).map((session) => <li key={session.id}><time>{new Date(session.savedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</time><span>{formatSession(session)}</span></li>)}</ol></details>; })}</div> : <div className="empty-progress"><strong>No completed lifts yet.</strong><span>Finish a workout to begin the record.</span></div>}</div></details></div></>}</section>;
}

function AutumnConnection({ settings, projects, status, busy, pending, onSettings, onSignIn, onTest, onLoad, onSync }: {
  settings: AutumnSettings; projects: AutumnProject[]; status: string; busy: boolean; onSettings: (settings: AutumnSettings) => void;
  pending: CompletedWorkout[]; onSignIn: (username: string, password: string) => Promise<void>; onTest: () => Promise<void>; onLoad: () => Promise<void>; onSync: (session: CompletedWorkout) => Promise<void>;
}) {
  const [password, setPassword] = useState("");
  const submit = async (event: FormEvent) => { event.preventDefault(); await onSignIn(settings.username, password); setPassword(""); };
  const project = projects.find(({ id }) => id === settings.projectId);
  const selected = settings.subprojects ?? [];
  const available = project?.subprojects ?? [];
  const subprojects = [...available, ...selected.filter(({ id }) => !available.some((subproject) => subproject.id === id))];
  const changeProject = (id: number) => {
    const next = projects.find((item) => item.id === id);
    onSettings({ ...settings, projectId: next?.id, projectName: next?.name, subprojects: undefined, projectConfirmed: false });
  };
  return (
    <section className="autumn-panel" aria-labelledby="autumn-title">
      <div className="section-heading">
        <div><span className="eyebrow">Optional connection</span><h2 id="autumn-title">Autumn sync</h2></div>
        <p>Your password is never saved. The returned token stays only in this browser and is excluded from backups.</p>
      </div>
      <div className="autumn-layout">
        <form onSubmit={submit}>
          <label><span>Username or email</span><input autoComplete="username" disabled={busy} value={settings.username} onChange={(event) => onSettings({ ...settings, username: event.target.value })} /></label>
          <label><span>Password</span><input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          <button className="primary-action" type="submit" disabled={busy || !settings.username || !password}>{busy ? "Connecting…" : "Connect"}</button>
        </form>
        <div className="autumn-project">
          <label>
            <span id="autumn-project-label">Gym project</span>
            <select aria-labelledby="autumn-project-label" value={settings.projectId ?? ""} disabled={!settings.token || busy} onChange={(event) => changeProject(Number(event.target.value))}>
              <option value="">Choose a project</option>
              {!project && settings.projectId && <option value={settings.projectId}>{settings.projectName}</option>}
              {projects.map(({ id, name, status }) => <option value={id} key={id}>{name}{status === "active" ? " · active" : ""}</option>)}
            </select>
          </label>
          {project && <p>{isBodyweightMetric(project.metric)
            ? `Bodyweight from finished workouts and Progress weigh-ins is logged as ${autumnMetricLabel(project.metric)}.`
            : `${project.name} doesn't track bodyweight, so it stays in Rolling Strength. Give the project a Bodyweight number in Autumn to log it there.`}</p>}
          {subprojects.length > 0 && <fieldset className="autumn-subprojects" disabled={!settings.token || busy}>
            <legend>Subprojects (optional)</legend>
            <div className="autumn-subproject-list">
              {subprojects.map((subproject) => <label key={subproject.id}>
                <input type="checkbox" checked={selected.some(({ id }) => id === subproject.id)} onChange={(event) => {
                  const next = event.target.checked ? [...selected, subproject] : selected.filter(({ id }) => id !== subproject.id);
                  onSettings({ ...settings, subprojects: next.length ? next : undefined, projectConfirmed: false });
                }} />
                <span>{subproject.name}{project && !available.includes(subproject) ? " · unavailable" : ""}</span>
              </label>)}
            </div>
          </fieldset>}
          {confirmedAutumnProject(settings) ? <p>Sync enabled for {autumnDestinationLabel(settings)}.</p> : <>
            <p>Sync is paused. Confirm a project to send recent workouts, eligible weigh-ins and future workouts.</p>
            <button type="button" className="primary-action" disabled={!settings.token || !project || busy}
              onClick={() => onSettings({ ...settings, projectConfirmed: true })}>Confirm project and sync</button>
          </>}
          <div>
            <button type="button" className="secondary-action" disabled={!settings.token || busy} onClick={onLoad}>Load projects</button>
            <button type="button" className="text-action" disabled={!settings.token || busy} onClick={onTest}>Test connection</button>
          </div>
          <p className={status.toLowerCase().includes("failed") || status.toLowerCase().includes("choose") ? "error" : ""} role="status">
            {status || (settings.token ? "Connected token saved locally." : "Connect once, then choose the current gym project.")}
          </p>
        </div>
      </div>
      {pending.length > 0 && <div className="pending-sync">
        <h3>Waiting to sync <span>{pending.length}</span></h3>
        {pending.map((session) => <article key={session.id}>
          <div>
            <strong>{workoutLabel(session.workout, session.training)} · {new Date(session.endedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</strong>
            <small>{session.sync.projectId && session.sync.projectId !== settings.projectId
              ? `Confirm ${session.sync.projectName || "the original project"} to sync this workout.`
              : !confirmedAutumnProject(settings) ? "Waiting for project confirmation." : session.sync.message || `Ready for ${autumnDestinationLabel(session.sync) || autumnDestinationLabel(settings) || "your gym project"}.`}</small>
            <details><summary>Review Autumn note</summary><pre>{workoutSummary(session)}</pre></details>
          </div>
          <button type="button" disabled={busy || !canSyncWorkout(settings, session.sync)} onClick={() => onSync(session)}>{session.sync.status === "error" ? "Retry" : "Sync"}</button>
        </article>)}
      </div>}
      <details className="connection-advanced">
        <summary>Connection details</summary>
        <label><span>Autumn URL</span><input type="url" disabled={busy} value={settings.baseUrl} placeholder={DEFAULT_AUTUMN_URL} onChange={(event) => onSettings({ ...settings, baseUrl: event.target.value })} /></label>
        <label><span>API token</span><input type="password" autoComplete="off" disabled={busy} value={settings.token} placeholder="Paste a token instead of signing in" onChange={(event) => onSettings({ ...settings, token: event.target.value.trim() })} /></label>
      </details>
    </section>
  );
}

function AutumnModal({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.body.style.overflow = "hidden"; window.addEventListener("keydown", onKeyDown);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener("keydown", onKeyDown); };
  }, [open, onClose]);
  if (!open) return null;
  return <div className="modal-backdrop"><button className="modal-scrim" type="button" aria-label="Close Autumn settings" onClick={onClose} /><div className="autumn-dialog" role="dialog" aria-modal="true" aria-labelledby="autumn-title"><button className="modal-close" type="button" onClick={onClose}>Close <span aria-hidden="true">×</span></button>{children}</div></div>;
}

function Notes({ original }: { original: boolean }) {
  return <section className="notes" aria-labelledby="notes-title"><h2 id="notes-title">Rules you may need</h2><details><summary>What if I am short on time?</summary><p>Complete every exercise marked Must do when you can. If time runs out, finish normally and continue with the next workout next time. Nothing becomes debt.</p></details><details><summary>How to progress</summary><p>Add reps within the range while keeping about two clean reps in reserve. When every required work set reaches the top cleanly twice, add the smallest available weight. Optional sets count as work but never block required-set progression.</p></details><details><summary>How to warm up</summary><p>Spend 5–8 minutes raising body temperature. Then use progressively heavier, low-rep ramp sets before the first big lift. Ramp sets do not count as work sets.</p></details>{original && <details><summary>Why no shoulder press?</summary><p>Bench and incline press already train the front delts, while lateral raises cover the side delts. Leaving out another heavy press keeps fatigue lower so chest performance stays the priority.</p></details>}<details><summary>Safety and rest</summary><p>Use safeties or a spotter for bench and squat. Do not normalize joint pain. Controlled, repeatable technique matters more than load.</p></details></section>;
}

function Lightbox({ image, onClose }: { image: LightboxImage | null; onClose: () => void }) {
  useEffect(() => { if (!image) return; const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); }; const previousOverflow = document.body.style.overflow; document.body.style.overflow = "hidden"; window.addEventListener("keydown", onKeyDown); return () => { document.body.style.overflow = previousOverflow; window.removeEventListener("keydown", onKeyDown); }; }, [image, onClose]);
  if (!image) return null;
  return <div className="lightbox"><div className="lightbox-dialog" role="dialog" aria-modal="true" aria-label={image.alt}><button className="lightbox-close" type="button" onClick={onClose}>Close <span aria-hidden="true">×</span></button><img className="lightbox-image" src={image.src} alt={image.alt} /><p>{image.alt}</p></div></div>;
}

function bindField<K extends keyof SyncSnapshot>(manager: PeerSyncManager, key: K) {
  return (action: SyncSnapshot[K] | ((previous: SyncSnapshot[K]) => SyncSnapshot[K])) => manager.set(key, action);
}

function App({ manager }: { manager: PeerSyncManager }) {
  const { history, drafts, checkpoints, exerciseChoices, completed, activeWorkout, next, bodyweight, sessionNote, planState: savedPlanState, nutrition, bodyProgress, liftGoals } = useSyncExternalStore(manager.subscribe, manager.getSnapshot);
  const planState = useMemo(() => savedPlanState ?? defaultPlanState(), [savedPlanState]);
  const phase = currentPhase(planState);
  const sequence = phaseSequence(phase);
  const nextKey = sequence.includes(next) ? next : sequence[0];
  const activeExercises = useMemo(() => activeWorkout ? (activeWorkout.training?.exercises ?? defaultWorkouts[activeWorkout.workout]?.exercises ?? []) : [], [activeWorkout]);
  const isFree = activeWorkout?.training?.sessionKind === "free";
  const savedExercises = useMemo(() => rememberedExercises(planState.phases, completed, activeExercises), [planState, completed, activeExercises]);
  const recentExercises = useMemo(() => recentExerciseNames(completed), [completed]);
  const freeCatalog = useMemo(() => freeSessionCatalog(planState.phases.find((item) => item.id === activeWorkout?.training?.phaseId) ?? currentPhase(planState), savedExercises, recentExercises), [planState, activeWorkout, savedExercises, recentExercises]);
  const viewWorkouts: PlanWorkouts = { ...phase.workouts, ...(activeWorkout ? { [activeWorkout.workout]: { name: workoutLabel(activeWorkout.workout, activeWorkout.training), summary: activeWorkout.training?.phaseName ?? "Original workout", exercises: activeExercises } } : {}) };
  const viewSequence = activeWorkout && !sequence.includes(activeWorkout.workout) ? [activeWorkout.workout, ...sequence] : sequence;
  const accentFor = (key: WorkoutKey) => activeWorkout?.workout === key ? workoutAccent(key, activeWorkout.training?.sequence ?? sequence, isFree) : workoutAccent(key, sequence);
  const sessionDefinitions = Object.fromEntries([...new Set([...planState.phases.flatMap(phaseSequence), ...completed.map((session) => session.workout)])].map((key) => {
    const definitions = [...planState.phases.flatMap((item) => (item.workouts[key]?.exercises ?? []).flatMap((exercise) => exerciseNames(exercise).map((name) => ({ name, priority: exercise.priority, ...(exercise.loadSuffix ? { loadSuffix: exercise.loadSuffix } : {}) })))), ...completed.filter((session) => session.workout === key).flatMap((session) => session.exercises.map(({ name, priority, loadSuffix }) => ({ name, priority, ...(loadSuffix ? { loadSuffix } : {}) })))];
    return [key, [...new Map(definitions.map((item) => [item.name, item])).values()]];
  }));
  const savePlan = (nextPlan: typeof planState) => {
    try {
      const saved = normalizePlanState(nextPlan);
      const snapshot = manager.getSnapshot();
      const newNext = programQueue(saved, phase, snapshot.next, snapshot.completed);
      manager.change({ ...snapshot, planState: saved, next: newNext });
      if (!snapshot.activeWorkout && saved.currentId !== planState.currentId) setActiveTab(newNext);
      return "";
    }
    catch (error) { return error instanceof Error ? error.message : "Unable to save the program."; }
  };
  const setDrafts = bindField(manager, "drafts");
  const setCheckpoints = bindField(manager, "checkpoints");
  const setExerciseChoices = bindField(manager, "exerciseChoices");
  const setCompleted = bindField(manager, "completed");
  const setActiveWorkout = bindField(manager, "activeWorkout");
  const setNext = bindField(manager, "next");
  const setBodyweight = bindField(manager, "bodyweight");
  const setSessionNote = bindField(manager, "sessionNote");
  const [activeTab, setActiveTab] = useState<WorkoutKey>(() => activeWorkout?.workout ?? next);
  const viewTab = viewSequence.includes(activeTab) ? activeTab : activeWorkout?.workout ?? nextKey;
  const [appView, setAppView] = useState<AppView>(() => (value => value === "food" || value === "progress" || value === "sessions" || value === "plan" ? value : "train")(readStored<AppView>(APP_VIEW_KEY, "train")));
  const [lightbox, setLightbox] = useState<LightboxImage | null>(null);
  const [autumnOpen, setAutumnOpen] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const [addingExercise, setAddingExercise] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [finishEndedAt, setFinishEndedAt] = useState<string | null>(null);
  const [finishError, setFinishError] = useState("");
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [autumn, setAutumn] = useState<AutumnSettings>(() => {
    const saved = { ...defaultAutumnSettings(), ...readStored<Partial<AutumnSettings>>(AUTUMN_KEY, {}) };
    // Older versions guessed a gym project and never recorded explicit consent.
    return confirmedAutumnProject(saved) ? saved : clearAutumnProject(saved);
  });
  const [autumnProjects, setAutumnProjects] = useState<AutumnProject[]>([]);
  const [autumnStatus, setAutumnStatus] = useState("");
  const [autumnBusy, setAutumnBusy] = useState(false);
  const autumnInFlight = useRef(new Set<string>());
  const weighInSync = useRef({ running: false, again: false });
  const [openedAt] = useState(Date.now);
  const [dismissedSummary, setDismissedSummary] = useState(() => readStored<string>(SUMMARY_KEY, ""));
  const [theme, setTheme] = useState<Theme>(() => { const saved = readStored<string>(THEME_KEY, ""); if (saved === "light" || saved === "dark") return saved; return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; });

  useEffect(() => { if (savedPlanState) storeLocal(PLAN_STORAGE_KEY, savedPlanState); }, [savedPlanState]);
  useEffect(() => { storeLocal(HISTORY_KEY, history); }, [history]);
  useEffect(() => { storeLocal(DRAFTS_KEY, drafts); }, [drafts]);
  useEffect(() => { storeLocal(CHECKPOINTS_KEY, checkpoints); }, [checkpoints]);
  useEffect(() => { storeLocal(WORKOUTS_KEY, completed); }, [completed]);
  useEffect(() => { storeLocal(ACTIVE_WORKOUT_KEY, activeWorkout); }, [activeWorkout]);
  useEffect(() => { storeLocal(NEXT_WORKOUT_KEY, next); }, [next]);
  useEffect(() => { storeLocal(APP_VIEW_KEY, appView); }, [appView]);
  useEffect(() => { storeLocal(AUTUMN_KEY, autumn); }, [autumn]);
  useEffect(() => { storeLocal(SUMMARY_KEY, dismissedSummary); }, [dismissedSummary]);
  useEffect(() => {
    let previous = manager.getSnapshot();
    return manager.subscribe(() => {
      const current = manager.getSnapshot();
      if (current.next !== previous.next || current.activeWorkout?.id !== previous.activeWorkout?.id) {
        setActiveTab(current.activeWorkout?.workout ?? current.next);
        if (!current.activeWorkout) { setAdjusting(false); setAddingExercise(false); setFinishing(false); setFinishEndedAt(null); }
      }
      previous = current;
    });
  }, [manager]);
  useEffect(() => { document.documentElement.dataset.theme = theme; document.documentElement.style.colorScheme = theme; document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#171d24" : "#f2f4f6"); storeLocal(THEME_KEY, theme); }, [theme]);
  useEffect(() => { const onPrompt = (event: Event) => { event.preventDefault(); setInstallPrompt(event as InstallPromptEvent); }; const onInstalled = () => setInstallPrompt(null); window.addEventListener("beforeinstallprompt", onPrompt); window.addEventListener("appinstalled", onInstalled); return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); }; }, []);

  const saveSessionEdit = (original: CompletedWorkout, updated: CompletedWorkout) => {
    const snapshot = manager.getSnapshot();
    const current = snapshot.completed.find((session) => session.id === original.id);
    if (JSON.stringify(current) !== JSON.stringify(original)) return "This session changed on another device. Cancel editing and reopen it to use the latest record.";
    try {
      manager.change({ ...snapshot, completed: snapshot.completed.map((session) => session.id === updated.id ? updated : session) });
      return "";
    } catch (error) { return error instanceof Error ? error.message : "Unable to save changes."; }
  };

  const deleteSession = (session: CompletedWorkout) => {
    const snapshot = manager.getSnapshot();
    try { manager.change({ ...snapshot, completed: snapshot.completed.filter((item) => item.id !== session.id) }); return ""; }
    catch (error) { return error instanceof Error ? error.message : "Unable to delete the session."; }
  };

  const installApp = async () => { if (!installPrompt) return; await installPrompt.prompt(); await installPrompt.userChoice; setInstallPrompt(null); };
  const chooseExercise = (slot: string, exercise: string) => setExerciseChoices((current) => ({ ...current, [slot]: exercise }));
  const updateDraft = (name: string, entries: SetEntry[]) => setDrafts((current) => ({ ...current, [name]: entries }));
  const saveExercise = (name: string, entries: SetEntry[]): SaveResult => {
    if (!activeWorkout) return { ok: false, message: "Start this workout before saving." };
    const result = selectedExerciseSets(entries);
    if (result.error) return { ok: false, message: result.error };
    if (!result.sets.length) return { ok: false, message: "Enter at least one completed set." };
    const nextDrafts = { ...drafts, [name]: entries };
    const nextCheckpoints = { ...checkpoints, [name]: { workoutId: activeWorkout.id, fingerprint: exerciseFingerprint(entries) } };
    if (!storeLocal(DRAFTS_KEY, nextDrafts) || !storeLocal(CHECKPOINTS_KEY, nextCheckpoints)) return { ok: false, message: "This device could not save the exercise. Keep this page open and try again." };
    setCheckpoints(nextCheckpoints);
    return { ok: true, message: "Saved on this device." };
  };
  const startWorkout = () => { const active = { ...createActiveWorkout(nextKey), training: trainingForWorkout(phase, nextKey) }; setActiveWorkout(active); setAdjusting(false); setActiveTab(nextKey); setAppView("train"); setFinishing(false); setFinishEndedAt(null); setFinishError(""); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const startFreeSession = () => { const active = createFreeSession(phase); setActiveWorkout(active); setAdjusting(false); setActiveTab(active.workout); setAppView("train"); setFinishing(false); setFinishEndedAt(null); setFinishError(""); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const addFreeExercise = (exercise: Exercise) => { if (activeWorkout && !finishing) { setActiveWorkout(addFreeSessionExercise(activeWorkout, exercise)); setActiveTab(activeWorkout.workout); } };
  const removeFreeExercise = (name: string) => {
    if (!isFree || !activeWorkout?.training || finishing || (drafts[name] ?? []).some((set) => set.load.trim() || set.reps.trim())) return;
    setActiveWorkout({ ...activeWorkout, training: { ...activeWorkout.training, exercises: activeExercises.filter((exercise) => exercise.name !== name) } });
  };
  const cancelWorkout = () => {
    if (!activeWorkout || !window.confirm("Cancel this workout and clear its entered sets?")) return;
    const names = workoutExerciseNames(activeExercises);
    manager.change({ ...manager.getSnapshot(), drafts: Object.fromEntries(Object.entries(drafts).filter(([name]) => !names.has(name))), checkpoints: Object.fromEntries(Object.entries(checkpoints).filter(([name]) => !names.has(name))), exerciseChoices: {}, activeWorkout: null, bodyweight: "", sessionNote: "" }); setFinishing(false); setFinishEndedAt(null);
  };
  const saveFinishedWorkout = () => {
    if (!activeWorkout) return;
    const result = completeWorkout({ active: activeWorkout, definitions: resolvedExercises(activeExercises, exerciseChoices).map(({ name, priority, loadSuffix }) => ({ name, priority, loadSuffix })), drafts, bodyweight, note: sessionNote, endedAt: finishEndedAt ?? new Date().toISOString() });
    if (!result.session) { setFinishError(result.error || "The workout could not be saved."); return; }
    const session = result.session;
    if (confirmedAutumnProject(autumn)) session.sync = { ...session.sync, ...autumnDestination(autumn) };
    const names = workoutExerciseNames(activeExercises);
    const following = nextWorkoutForPhase(session.workout, session.training, phase, nextKey);
    manager.change({ ...manager.getSnapshot(), history: addWorkoutToHistory(history, session), completed: [session, ...completed.filter((item) => item.id !== session.id)], drafts: Object.fromEntries(Object.entries(drafts).filter(([name]) => !names.has(name))), checkpoints: Object.fromEntries(Object.entries(checkpoints).filter(([name]) => !names.has(name))), exerciseChoices: {}, activeWorkout: null, next: following, bodyweight: "", sessionNote: "" });
    setActiveTab(following); setFinishing(false); setFinishEndedAt(null); setFinishError(""); window.scrollTo({ top: 0, behavior: "smooth" });
    void syncWorkout(session, true);
  };
  const beginFinish = () => {
    if (!activeWorkout || finishing) return;
    const endedAt = new Date().toISOString();
    setAdjusting(false); setFinishEndedAt(endedAt); setFinishing(true); setFinishError("");
  };
  const resumeWorkout = () => { setFinishing(false); setFinishEndedAt(null); setFinishError(""); };

  const refreshAutumnProject = (projects: AutumnProject[], current: AutumnSettings) => {
    const existing = projects.find((project) => project.id === current.projectId);
    if (existing) return {
      ...current,
      projectName: existing.name,
      subprojects: current.subprojects?.map((selected) => existing.subprojects.find(({ id }) => id === selected.id) ?? selected),
    };
    return clearAutumnProject(current);
  };
  const changeAutumnSettings = (settings: AutumnSettings) => {
    if (settings.token !== autumn.token || settings.baseUrl !== autumn.baseUrl) {
      setAutumnProjects([]);
      setAutumnStatus("");
      setAutumn(clearAutumnProject(settings));
      return;
    }
    if (settings.projectConfirmed !== autumn.projectConfirmed || settings.projectId !== autumn.projectId) setAutumnStatus("");
    setAutumn(settings);
  };
  const loadProjectsFor = async (settings: AutumnSettings) => { const projects = await listAutumnProjects(settings); setAutumnProjects(projects); setAutumn(refreshAutumnProject(projects, settings)); return projects; };
  const signIn = async (username: string, password: string) => {
    setAutumnBusy(true);
    try { const token = await signInToAutumn(autumn, username, password); const connected = clearAutumnProject({ ...autumn, username, token }); changeAutumnSettings(connected); const projects = await loadProjectsFor(connected); setAutumnStatus(`Connected. Loaded ${projects.length} projects.`); }
    catch (error) { setAutumnStatus(`Connection failed: ${error instanceof Error ? error.message : "Unknown error"}`); }
    finally { setAutumnBusy(false); }
  };
  const loadProjects = async () => { setAutumnBusy(true); try { const projects = await loadProjectsFor(autumn); setAutumnStatus(`Loaded ${projects.length} projects.`); } catch (error) { setAutumnStatus(`Load failed: ${error instanceof Error ? error.message : "Unknown error"}`); } finally { setAutumnBusy(false); } };
  const openAutumn = () => {
    setAutumnOpen(true);
    if (autumn.token && !autumnProjects.length && !autumnBusy) void loadProjects();
  };
  const testConnection = async () => { setAutumnBusy(true); try { const account = await getAutumnAccount(autumn); setAutumnStatus(`Connected as ${account}.`); } catch (error) { setAutumnStatus(`Connection failed: ${error instanceof Error ? error.message : "Unknown error"}`); } finally { setAutumnBusy(false); } };
  const updateCompleted = (id: string, update: (session: CompletedWorkout) => CompletedWorkout) => setCompleted((current) => current.map((session) => session.id === id ? update(session) : session));
  const autumnReadyFor = (session: CompletedWorkout) => canSyncWorkout(autumn, session.sync);
  const syncWorkout = async (session: CompletedWorkout, automatic = false) => {
    if (!autumnReadyFor(session)) { if (!automatic) { setAutumnStatus("Confirm the workout?s Autumn project before syncing."); setAutumnOpen(true); } return; }
    if (autumnInFlight.current.has(session.id)) return;
    const destination = autumnDestination(session.sync.projectId && session.sync.projectName ? session.sync : autumn);
    autumnInFlight.current.add(session.id);
    setAutumnBusy(true);
    updateCompleted(session.id, (current) => ({ ...current, sync: { ...current.sync, ...destination, status: "syncing", message: "Sending to Autumn…" } }));
    try {
      const result = await pushWorkoutToAutumn({ ...autumn, ...destination }, session);
      updateCompleted(session.id, (current) => ({ ...current, sync: { status: "synced", ...destination, autumnSessionId: result.id, syncedAt: new Date().toISOString() } }));
      setAutumnStatus(`Synced ${workoutLabel(session.workout, session.training)} to ${autumnDestinationLabel(destination)}.`);
    }
    catch (error) { const message = error instanceof Error ? error.message : "Unknown error"; updateCompleted(session.id, (current) => ({ ...current, sync: { ...current.sync, status: "error", message: `Autumn sync failed: ${message}` } })); setAutumnStatus(`Sync failed: ${message}`); }
    finally { autumnInFlight.current.delete(session.id); setAutumnBusy(autumnInFlight.current.size > 0); }
  };
  // Recent sessions that never reached Autumn (closed tab, offline, another device) are
  // retried automatically; Autumn deduplicates by session UUID. Failures wait for Try again.
  const retryAutumn = useEffectEvent((now: number) => {
    if (!navigator.onLine) return;
    const cutoff = now - AUTUMN_RETRY_DAYS * 86_400_000;
    const waiting = manager.getSnapshot().completed.filter((session) => (session.sync.status === "unsynced" || session.sync.status === "syncing") && Date.parse(session.endedAt) >= cutoff && autumnReadyFor(session));
    void waiting.reduce((chain, session) => chain.then(() => syncWorkout(session, true)), Promise.resolve());
  });
  useEffect(() => {
    retryAutumn(Date.now());
    const onOnline = () => retryAutumn(Date.now());
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [autumn.token, autumn.projectId, autumn.projectConfirmed]);
  // Progress-tab weigh-ins (including ones from paired devices) become readings of the
  // gym project's bodyweight number. A run with nothing new makes no requests.
  const syncWeighIns = useEffectEvent(async () => {
    const state = weighInSync.current;
    if (state.running) { state.again = true; return; }
    const body = manager.getSnapshot().bodyProgress;
    if (!body || !confirmedAutumnProject(autumn) || !navigator.onLine) return;
    state.running = true;
    try {
      const { sent } = await syncWeighInsToAutumn({
        settings: autumn, weighIns: body.weighIns, deletions: body.deletions,
        links: readStored<WeighInLinks>(AUTUMN_WEIGH_INS_KEY, {}),
        save: (links) => storeLocal(AUTUMN_WEIGH_INS_KEY, links),
      });
      if (sent) setAutumnStatus(`Sent ${sent} weigh-in change${sent === 1 ? "" : "s"} to ${autumn.projectName || "Autumn"}.`);
    } catch (error) {
      setAutumnStatus(`Weigh-in sync failed: ${error instanceof Error ? error.message : "Unknown error"}`);
    } finally {
      state.running = false;
      if (state.again) { state.again = false; window.setTimeout(() => void syncWeighIns(), 0); }
    }
  });
  useEffect(() => {
    const timer = window.setTimeout(() => void syncWeighIns(), 1500);
    const onOnline = () => void syncWeighIns();
    window.addEventListener("online", onOnline);
    return () => { window.clearTimeout(timer); window.removeEventListener("online", onOnline); };
  }, [bodyProgress?.weighIns, bodyProgress?.deletions, autumn.token, autumn.projectId, autumn.projectConfirmed, autumn.baseUrl]);

  const importHistory = (text: string) => {
      const parsed = parseBackupText(text);
      const nextHistory: HistoryMap = { ...history };
      parsed.sessions.forEach((session) => {
        const byId = new Map((nextHistory[session.exercise] ?? []).map((saved) => [saved.id, saved]));
        const existing = byId.get(session.sessionId);
        const restored = { id: session.sessionId, savedAt: session.performedAt, sets: session.sets.map(({ id, load, reps }, index) => ({ ...(id || existing?.sets[index]?.id ? { id: id || existing?.sets[index]?.id } : {}), load, reps })) };
        byId.set(restored.id, restored); nextHistory[session.exercise] = Array.from(byId.values()).sort((left, right) => right.savedAt.localeCompare(left.savedAt));
      });
      const byId = new Map(completed.map((session) => [session.id, session]));
      parsed.workouts.forEach((session) => {
        const existing = byId.get(session.id);
        byId.set(session.id, { ...session, exercises: session.exercises.map((exercise) => {
          const previous = existing?.exercises.find((item) => item.name === exercise.name);
          return { ...exercise, sets: exercise.sets.map((set, index) => ({ ...set, ...(set.id || previous?.sets[index]?.id ? { id: set.id || previous?.sets[index]?.id } : {}) })) };
        }) });
      });
      manager.change({ ...manager.getSnapshot(), history: nextHistory, completed: Array.from(byId.values()).sort((left, right) => right.endedAt.localeCompare(left.endedAt)) });
      return `Imported ${parsed.sessions.length} lift record${parsed.sessions.length === 1 ? "" : "s"}${parsed.workouts.length ? ` and ${parsed.workouts.length} workouts` : ""}.`;
  };

  const latest = completed.find((session) => session.sync.status !== "legacy");
  const pending = completed.filter((session) => session.sync.status === "unsynced" || session.sync.status === "error" || session.sync.status === "syncing");
  const failed = pending.filter((session) => session.sync.status === "error").length;
  const summarySession = !activeWorkout && latest && dismissedSummary !== latest.id && (latest.sync.status === "error" || openedAt - Date.parse(latest.endedAt) < 18 * 3_600_000) ? latest : undefined;
  const finishSummary = useMemo<FinishSummary>(() => {
    if (!activeWorkout) return { exerciseCount: 0, exerciseTotal: 0, setCount: 0, missingMust: [], unsaved: [] };
    const definitions = resolvedExercises(activeExercises, exerciseChoices);
    const entered = definitions.map((exercise) => ({ exercise, result: selectedExerciseSets(drafts[exercise.name] ?? []) })).filter(({ result }) => result.sets.length > 0);
    return {
      exerciseCount: entered.length,
      exerciseTotal: definitions.length,
      setCount: entered.reduce((sum, { result }) => sum + result.sets.length, 0),
      missingMust: definitions.filter((exercise) => exercise.priority === "must" && !entered.some((item) => item.exercise.name === exercise.name)).map((exercise) => exercise.name),
      unsaved: entered.filter(({ exercise }) => checkpoints[exercise.name]?.workoutId !== activeWorkout.id || checkpoints[exercise.name]?.fingerprint !== exerciseFingerprint(drafts[exercise.name] ?? [])).map(({ exercise }) => exercise.name),
    };
  }, [activeWorkout, checkpoints, drafts, exerciseChoices, activeExercises]);
  return <>
    <header className="app-header"><div className="app-brand"><img src="./icon.svg" width="36" height="36" alt="" /><h1>Rolling Strength</h1></div><nav className="primary-nav" aria-label="App sections">{([['train','Train'],['food','Food'],['progress','Progress'],['sessions','Sessions'],['plan','Plan']] as const).map(([view,label]) => <button type="button" key={view} className={appView === view ? "active" : ""} aria-current={appView === view ? "page" : undefined} onClick={() => { setAppView(view); if (window.matchMedia('(max-width: 720px)').matches) window.scrollTo({ top: 0, behavior: 'smooth' }); }}><NavigationIcon view={view}/><span>{label}</span>{view === "train" && activeWorkout && <i aria-label="Workout in progress" />}</button>)}</nav><div className="header-actions"><button className="theme-toggle" type="button" onClick={() => setTheme((current) => current === "dark" ? "light" : "dark")} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`} title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}><ThemeIcon theme={theme} /></button><details className="utility-menu"><summary>More</summary><div className="utility-menu-panel"><PeerSyncPanel manager={manager} /><button className="utility-button" type="button" onClick={(event) => { event.currentTarget.closest("details")?.removeAttribute("open"); openAutumn(); }}>Autumn{failed > 0 && <b aria-label={`${failed} failed`}>{failed}</b>}</button><DataMenu manager={manager} history={history} workouts={completed} onImport={importHistory} />{installPrompt && <button className="install-button" type="button" onClick={installApp}>Install</button>}</div></details></div></header>
    <main><PlanImageViewer.Provider value={setLightbox}>
      {appView === "train" ? <div className={`train-view ${accentFor(activeWorkout?.workout ?? nextKey)}${finishing ? " finishing" : ""}`}>{summarySession && <WorkoutSummary session={summarySession} history={history} autumnReady={autumnReadyFor(summarySession)} onSync={(session) => void syncWorkout(session)} onConnect={openAutumn} onDismiss={() => setDismissedSummary(summarySession.id)} liftGoals={liftGoals} onGoals={() => { storeLocal("rolling-ppl-progress-tab-v1", "lifts"); try { sessionStorage.setItem(OPEN_LIFT_GOALS_KEY, "1"); } catch { /* The section still opens by tap. */ } setAppView("progress"); window.scrollTo({ top: 0 }); }} />}
        <TrainingRail next={nextKey} phase={phase} active={activeWorkout} finishEndedAt={finishEndedAt ?? undefined} finishing={finishing} onSetNext={(workout) => { setNext(workout); setActiveTab(workout); }} onStart={startWorkout} onFinish={beginFinish} onCancel={cancelWorkout} />
        <div className={`training-phase-note ${!activeWorkout ? "has-free-start" : ""}`}><strong>{activeWorkout?.training?.programName ?? phaseProgramName(phase)}</strong>{!activeWorkout && <button className="text-action free-session-start" type="button" onClick={startFreeSession}>Start free session</button>}{activeWorkout && !isFree && !finishing && <button className="text-action" type="button" onClick={() => setAdjusting(!adjusting)}>{adjusting ? "Close adjustments" : "Adjust this workout"}</button>}</div>
        {adjusting && activeWorkout && <SessionPlanEditor key={activeWorkout.id} exercises={activeExercises} saved={savedExercises} draftsWithSets={Object.entries(drafts).filter(([, sets]) => sets.some((set) => set.load.trim() || set.reps.trim())).map(([name]) => name)} onClose={() => setAdjusting(false)} onSave={(exercises) => {
          try { setActiveWorkout({ ...activeWorkout, training: { ...(activeWorkout.training ?? trainingForWorkout(defaultPlanState().phases[0], activeWorkout.workout)), exercises } }); setAdjusting(false); return ""; } catch (error) { return error instanceof Error ? error.message : "Unable to save session adjustments."; }
        }} />}
        {isFree && activeWorkout && !finishing && <FreeSessionPicker catalog={freeCatalog} selected={activeExercises} drafts={drafts} nextLabel={workoutLabel(nextKey, phase)} onAdd={addFreeExercise} onRemove={removeFreeExercise} />}
        {finishing && activeWorkout && <FinishWorkout free={isFree} workout={workoutLabel(activeWorkout.workout, activeWorkout.training)} bodyweight={bodyweight} note={sessionNote} error={finishError} summary={finishSummary} onBodyweight={setBodyweight} onNote={setSessionNote} onBack={resumeWorkout} onSave={saveFinishedWorkout} />}
        <div className="workout-tabs train-workout-tabs" role="tablist" aria-label="Choose a workout to view">{viewSequence.map((key) => <button key={key} role="tab" aria-selected={viewTab === key} className={`${accentFor(key)}${viewTab === key ? ` active ${key}` : ""}`} onClick={() => setActiveTab(key)}>{viewWorkouts[key].name ?? workoutLabel(key)}<small>{activeWorkout?.workout === key ? "logging now" : `${viewWorkouts[key].exercises.length} exercises`}</small></button>)}</div>
        <Workout key={viewTab} accent={accentFor(viewTab)} free={isFree && activeWorkout?.workout === viewTab} workout={viewTab} data={viewWorkouts[viewTab]} onOpen={setLightbox} history={history} drafts={drafts} choices={exerciseChoices} enabled={activeWorkout?.workout === viewTab && !finishing} activeWorkoutId={activeWorkout?.workout === viewTab ? activeWorkout.id : undefined} checkpoints={checkpoints} onChoiceChange={chooseExercise} onDraftChange={updateDraft} onSave={saveExercise} />{activeWorkout && !isFree && !finishing && !adjusting && <section className="free-session-picker extra-exercise-picker" aria-label="Extra exercise for this workout"><details open={addingExercise} onToggle={(event) => setAddingExercise(event.currentTarget.open)}><summary>Add exercise for this workout</summary><p>This exercise is only added to this workout; your programme stays the same.</p>{addingExercise && <div className="free-picker-content"><ExercisePicker catalog={freeCatalog} excluded={activeExercises.flatMap((exercise) => [exercise.name, ...(exercise.alternatives ?? [])])} disabled={activeExercises.length >= 30} prescriptions onSelect={(exercise) => { setActiveWorkout(addWorkoutExercise(activeWorkout, exercise, activeWorkout.training ?? trainingForWorkout(defaultPlanState().phases[0], activeWorkout.workout))); setActiveTab(activeWorkout.workout); setAddingExercise(false); }} />{activeExercises.length >= 30 && <p>This workout has reached the 30 exercise limit.</p>}</div>}</details></section>}<Notes original={phaseProgramId(phase) === defaultPlanState().phases[0].programId} /></div>
        : appView === "food" ? <Nutrition nutrition={nutrition} sessions={completed} body={bodyProgress} onChange={(edit) => manager.set("nutrition", edit)} />
        : appView === "plan" ? <PlanPanel state={planState} sessions={completed} queued={nextKey} activePhase={activeWorkout ? activeWorkout.training?.programName ?? "your original program" : undefined} onSave={savePlan} /> : appView === "sessions" ? <SessionHistory sessions={completed} definitions={sessionDefinitions} autumn={autumn} getSession={(id) => manager.getSnapshot().completed.find((session) => session.id === id)} onSave={saveSessionEdit} onDelete={deleteSession} /> : <Progress sessions={completed} history={history} liftGoals={liftGoals} phase={phase} phases={planState.phases} onPlan={() => setAppView("plan")} onGoalsChange={(data) => manager.set("liftGoals", data)} />}
    </PlanImageViewer.Provider></main>
    {(appView === "train" || appView === "plan") && <footer><p>Exercise imagery from the public-domain <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noreferrer">Free Exercise DB</a> (Unlicense).</p></footer>}
    <Lightbox image={lightbox} onClose={() => setLightbox(null)} />
    <AutumnModal open={autumnOpen} onClose={() => setAutumnOpen(false)}><AutumnConnection settings={autumn} projects={autumnProjects} status={autumnStatus} busy={autumnBusy} pending={pending} onSettings={changeAutumnSettings} onSignIn={signIn} onTest={testConnection} onLoad={loadProjects} onSync={syncWorkout} /></AutumnModal>
  </>;
}

function initialSyncSnapshot(): SyncSnapshot {
  const history = canonicalizeHistory(readStored<HistoryMap>(HISTORY_KEY, {}), Infinity);
  const stored = readStored<CompletedWorkout[]>(WORKOUTS_KEY, []);
  const completed = stored.length ? stored : migrateLegacyHistory(history, exerciseWorkouts);
  const activeWorkout = readStored<ActiveWorkout | null>(ACTIVE_WORKOUT_KEY, null);
  const storedNext = readStored<unknown>(NEXT_WORKOUT_KEY, "");
  const planState = localStorage.getItem(PLAN_STORAGE_KEY) ? normalizePlanState(readStored(PLAN_STORAGE_KEY, null)) : undefined;
  const phase = currentPhase(planState ?? defaultPlanState());
  const sequence = phaseSequence(phase);
  const lastProgrammeSession = completed.find((session) => session.training?.sessionKind !== "free");
  return { history, completed, activeWorkout,
    drafts: activeWorkout ? readStored<DraftMap>(DRAFTS_KEY, {}) : pruneCompletedDrafts(readStored<DraftMap>(DRAFTS_KEY, {}), history),
    checkpoints: readStored<CheckpointMap>(CHECKPOINTS_KEY, {}), exerciseChoices: {},
    next: isWorkoutKey(storedNext) && sequence.includes(storedNext) ? storedNext : lastProgrammeSession ? nextWorkoutForPhase(lastProgrammeSession.workout, lastProgrammeSession.training, phase) : sequence[0],
    ...(planState ? { planState } : {}),
    bodyweight: "", sessionNote: "" };
}

async function boot() {
  // The localStorage seed is only read when this browser has no saved sync document.
  const manager = new PeerSyncManager(initialSyncSnapshot);
  await manager.initialize();
  // Body records have their own store; a failure there must not stop workouts from opening.
  await attachBodyProgressSync(manager).catch((error) => manager.reportError(`Body progress could not connect to device sync: ${error instanceof Error ? error.message : String(error)}`));
  document.addEventListener("visibilitychange", () => { if (document.hidden) manager.flushPendingInputs(); });
  window.addEventListener("pagehide", () => manager.flushPendingInputs());
  createRoot(document.getElementById("root")!).render(<StrictMode><App manager={manager} /></StrictMode>);
  void initializeCloudPhotoBackup();
  startCloudRecordsBackup(manager);
  if ("serviceWorker" in navigator && import.meta.env.PROD) {
    void navigator.serviceWorker.register("./sw.js").then((registration) => {
      void registration.update();
      document.addEventListener("visibilitychange", () => { if (!document.hidden) void registration.update(); });
    }).catch(() => { /* Local logging also works without an installed worker. */ });
  }
}

// One writer per browser profile prevents two tabs from overwriting the same
// persistent Automerge actor/identity. Separate browsers and devices remain peers.
if (navigator.locks) {
  void navigator.locks.request("rolling-ppl-writer-v1", { ifAvailable: true }, async (lock) => {
    if (!lock) {
      document.getElementById("root")!.textContent = "Rolling Strength is already open in another tab in this browser. Use that tab, or close it and reload this page.";
      return;
    }
    await boot();
    await new Promise<void>(() => {});
  }).catch((error) => { document.getElementById("root")!.textContent = `Rolling Strength could not open its local data: ${String(error)}. Your saved data has not been cleared.`; });
} else {
  void boot().catch((error) => { document.getElementById("root")!.textContent = `Rolling Strength could not open its local data: ${String(error)}. Your saved data has not been cleared.`; });
}
