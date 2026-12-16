import { createContext, useContext, useId, useState, type FormEvent, type ReactNode } from "react";
import { currentPhase, programLibrary, newPhase, phaseSequence, phaseProgramId, phaseProgramName, validatePlanExercises, type PlanExercise, type PlanState, type PlanWorkouts, type TrainingPhase } from "./planModel";
import { programPreset, type ProgramPreset } from "./defaultPlan";
import { exerciseImageSources, exerciseCatalog, exerciseDefinition, exerciseFromDefinition, rememberedExercises } from "./exerciseLibrary";
import { ExerciseImages } from "./ExerciseImages";
import { ExercisePicker } from "./ExercisePicker";
import { workoutLabel, type CompletedWorkout, type WorkoutKey } from "./sessionModel";
import "./plans.css";

const newExercise = (): PlanExercise => ({ name: "", sets: "3", reps: "8–12", rest: "90 sec", warmup: "", cue: "", priority: "must", demos: [] });
const exerciseNames = (exercise: PlanExercise) => exercise.alternatives ?? [exercise.name];

export const PlanImageViewer = createContext<((image: { src: string; alt: string }) => void) | undefined>(undefined);

function PlanThumbnail({ exercise }: { exercise: PlanExercise }) {
  const demo = exercise.demos[0];
  const src = demo && exerciseImageSources(demo.slug)[0];
  return src ? <img key={src} className="plan-thumbnail" alt="" src={src} crossOrigin="anonymous"
    loading="lazy" onError={event => { event.currentTarget.hidden = true; }} /> : null;
}

function PlanPhotos({ exercise }: { exercise: PlanExercise }) {
  const onOpen = useContext(PlanImageViewer);
  const demos = exercise.demos.filter(demo => exerciseImageSources(demo.slug).length);
  if (!demos.length) return null;
  return <div className="plan-photos">{demos.map(demo =>
    <figure key={demo.slug}>
      <ExerciseImages slug={demo.slug} label={demo.label} onOpen={onOpen} />
      {demos.length > 1 && <figcaption>{demo.label}</figcaption>}
    </figure>)}</div>;
}

function PlanLibraryChooser({ catalog, excluded, onSelect }: { catalog: PlanExercise[]; excluded: string[]; onSelect: (exercise: PlanExercise) => void }) {
  const [open, setOpen] = useState(false);
  return <details className="plan-library" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}><summary>Choose from exercise library</summary>{open && <ExercisePicker catalog={catalog} excluded={excluded} onSelect={(exercise) => { onSelect(exercise); setOpen(false); }} />}</details>;
}

export function PlanExerciseEditor({ exercises, saved = [], onChange }: { exercises: PlanExercise[]; saved?: PlanExercise[]; onChange: (exercises: PlanExercise[]) => void }) {
  const [expanded, setExpanded] = useState<number | null>(() => exercises.findIndex(item => !item.name));
  const datalistId = useId();
  const catalog = exerciseCatalog([...saved, ...exercises]);
  const update = (index: number, change: Partial<PlanExercise>) => onChange(exercises.map((exercise, i) => i === index ? { ...exercise, ...change } : exercise));
  const move = (index: number, direction: number) => {
    const next = [...exercises]; [next[index], next[index + direction]] = [next[index + direction], next[index]]; onChange(next); setExpanded(index + direction);
  };
  return <div className="plan-exercises">
    <datalist id={datalistId}>{catalog.map((exercise) => <option key={exercise.name} value={exercise.name} />)}</datalist>
    {exercises.map((exercise, index) => expanded !== index ?
      <button key={index} type="button" className="lift-line" onClick={() => setExpanded(index)}>
        <PlanThumbnail exercise={exercise} />
        <span className="lift-title">{exercise.name || "Name this exercise"}{exercise.priority === "optional" && <small> · If time</small>}</span>
        <b>{exercise.sets} × {exercise.reps}</b><span> Edit</span>
      </button> : <fieldset className="plan-exercise" key={index}>
      <legend>Exercise {index + 1}</legend>
      <button type="button" className="text-action close-lift" onClick={() => setExpanded(null)}>Done</button>
      <div className="plan-exercise-heading"><label>Exercise name<input required maxLength={120} list={datalistId} value={exercise.name} onChange={(event) => {
        const name = event.target.value; const definition = exerciseDefinition(name); const known = catalog.find((item) => item.name === name) ?? (definition ? exerciseFromDefinition(definition) : undefined);
        update(index, { name: known?.name ?? name, alternatives: undefined, cue: known?.cue ?? "", demos: known?.demos ?? [], loadSuffix: known?.loadSuffix });
      }} /></label><div className="plan-reorder"><button type="button" disabled={index === 0} onClick={() => move(index, -1)} aria-label={`Move exercise ${index + 1} up`}>↑</button><button type="button" disabled={index === exercises.length - 1} onClick={() => move(index, 1)} aria-label={`Move exercise ${index + 1} down`}>↓</button><button type="button" disabled={exercises.length === 1} onClick={() => { onChange(exercises.filter((_, i) => i !== index)); setExpanded(null); }} aria-label={`Remove exercise ${index + 1}`}>Remove</button></div></div>
      <PlanPhotos exercise={exercise} />
      <PlanLibraryChooser catalog={catalog} excluded={exercises.filter((_, i) => i !== index).flatMap(exerciseNames)} onSelect={(chosen) => update(index, { name: chosen.name, cue: chosen.cue, demos: chosen.demos, loadSuffix: chosen.loadSuffix, alternatives: undefined })} />
      {exercise.alternatives && <p className="plan-alternatives">Session choices: {exercise.alternatives.join(" / ")}. Editing the name replaces this slot with one exercise.</p>}
      <div className="plan-prescription"><label>Sets<input required maxLength={8} value={exercise.sets} onChange={(event) => update(index, { sets: event.target.value })} placeholder="3 or 3–4" /></label><label>Rep range<input required maxLength={8} value={exercise.reps} onChange={(event) => update(index, { reps: event.target.value })} placeholder="8–12" /></label><label>Rest<input maxLength={120} value={exercise.rest} onChange={(event) => update(index, { rest: event.target.value })} placeholder="2 min" /></label><label>Priority<select value={exercise.priority} onChange={(event) => update(index, { priority: event.target.value as PlanExercise["priority"] })}><option value="must">Must do</option><option value="optional">If time</option></select></label></div>
      <details><summary>Warm-up and cues</summary><label>Warm-up<input maxLength={240} value={exercise.warmup} onChange={(event) => update(index, { warmup: event.target.value })} /></label><label>Cue<textarea maxLength={2000} rows={2} value={exercise.cue} onChange={(event) => update(index, { cue: event.target.value })} /></label><label>Load convention<select value={exercise.loadSuffix ?? ""} onChange={(event) => update(index, { loadSuffix: event.target.value || undefined })}><option value="">Total weight / machine stack</option><option value=" each">Per dumbbell</option></select></label></details>
    </fieldset>)}
    <button className="secondary-action" type="button" disabled={exercises.length >= 30} onClick={() => { onChange([...exercises, newExercise()]); setExpanded(exercises.length); }}>Add exercise</button>
  </div>;
}

export function SessionPlanEditor({ exercises, saved = [], draftsWithSets, onSave, onClose }: {
  exercises: PlanExercise[]; saved?: PlanExercise[]; draftsWithSets: string[]; onSave: (exercises: PlanExercise[]) => string; onClose: () => void;
}) {
  const [draft, setDraft] = useState(() => structuredClone(exercises));
  const [error, setError] = useState("");
  return <form className="session-plan-editor plan-form" onSubmit={(event) => {
    event.preventDefault();
    try {
      validatePlanExercises(draft);
      const names = new Set(draft.flatMap(exerciseNames));
      if (draftsWithSets.some((name) => !names.has(name))) throw new Error("Keep exercises with entered sets in this workout. Their names cannot be changed until those sets are cleared.");
      setError(onSave(draft));
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Unable to adjust this workout."); }
  }}><div className="section-heading"><div><span className="eyebrow">This session only</span><h2>Adjust this workout</h2></div><p>Your saved program stays the same.</p></div><PlanExerciseEditor exercises={draft} saved={saved} onChange={setDraft} />{error && <p className="form-error" role="alert">{error}</p>}<div className="finish-actions"><button className="primary-action" type="submit">Use for this workout</button><button className="secondary-action" type="button" onClick={onClose}>Cancel</button></div></form>;
}

const presets: Array<[ProgramPreset, string, string]> = [
  ["custom", "Build your own", "Start with one blank workout"],
  ["upper-four", "4 days · Upper / Lower A/B", "Two upper days, a squat day and a hinge day"],
  ["hybrid-five", "5 days · Upper / Lower + PPL", "Upper, Lower, Push, Pull, Legs"],
  ["full-three", "3 days · Full body A/B/C", "Rotate squat, hinge and single-leg work"],
  ["ppl", "3 days · Chest-priority PPL", "Push, Pull, Legs with extra chest work"],
  ["upper-lower", "2 days · Upper / Lower", "Alternate two repeatable workouts"],
  ["full-body", "1 day · Full body", "One repeatable session"],
];

function ProgramEditor({ state, template, saved, creating, onSave, onCancel }: {
  state: PlanState; template: TrainingPhase; saved: PlanExercise[]; creating: boolean;
  onSave: (state: PlanState) => string; onCancel: () => void;
}) {
  const [name, setName] = useState(phaseProgramName(template));
  const [purpose, setPurpose] = useState(template.purpose);
  const [workouts, setWorkouts] = useState<PlanWorkouts>(() => structuredClone(template.workouts));
  const [sequence, setSequence] = useState(() => [...phaseSequence(template)]);
  const [tab, setTab] = useState(sequence[0]);
  const [error, setError] = useState("");
  const index = sequence.indexOf(tab);
  const selected = workouts[tab];
  const change = (patch: Partial<typeof selected>) => setWorkouts({ ...workouts, [tab]: { ...selected, ...patch } });
  const add = (copy: boolean) => {
    const key = `workout-${crypto.randomUUID()}`;
    const item = copy ? { ...structuredClone(selected), name: workoutLabel(tab, { workouts }).slice(0, 113) + " (copy)" }
      : { name: `Workout ${sequence.length + 1}`, summary: "", exercises: [newExercise()] };
    setWorkouts({ ...workouts, [key]: item });
    setSequence([...sequence, key]);
    setTab(key);
  };
  const remove = () => {
    if (!window.confirm(`Remove ${workoutLabel(tab, { workouts })} from this program? Logged sessions will stay in your history.`)) return;
    const remaining = { ...workouts };
    delete remaining[tab];
    const keys = sequence.filter(key => key !== tab);
    setSequence(keys); setWorkouts(remaining); setTab(keys[Math.max(0, index - 1)]);
  };
  const move = (offset: number) => {
    const keys = [...sequence];
    keys.splice(index, 1); keys.splice(index + offset, 0, tab); setSequence(keys);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const saveOnly = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "library";
    const id = phaseProgramId(template);
    const title = name.trim();
    if (!title) return setError("Give your program a name.");
    if (programLibrary(state, []).some(item => item.id !== id && phaseProgramName(item.plan).trim().toLowerCase() === title.toLowerCase())) {
      return setError("That name is already in your library. Choose a different name or switch to the saved program.");
    }
    const names = new Set<string>();
    for (const key of sequence) {
      const label = workoutLabel(key, { workouts }).trim().toLowerCase();
      try {
        if (!label || names.has(label)) throw new Error("Give each workout a distinct name.");
        names.add(label);
        validatePlanExercises(workouts[key].exercises);
      } catch (caught) {
        setTab(key);
        return setError(`Workout ${sequence.indexOf(key) + 1} · ${caught instanceof Error ? caught.message : "Check the exercises."}`);
      }
    }
    try {
      const updated = Object.fromEntries(sequence.map(key => [key, { ...workouts[key],
        name: workoutLabel(key, { workouts }).trim(), summary: `${workouts[key].exercises.length} exercises` }]));
      const next = newPhase(state, title, purpose, updated, new Date().toISOString(), crypto.randomUUID(),
        { programId: id, programName: title, sequence });
      if (saveOnly || (!creating && phaseProgramId(currentPhase(state)) !== id)) next.currentId = state.currentId;
      setError(onSave(next));
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Unable to save this program."); }
  };
  return <form className="plan-form program-builder" noValidate onSubmit={submit}>
    <div className="program-heading"><h2>{creating ? "New program" : "Edit program"}</h2>
      <button type="button" className="text-action" onClick={onCancel}>Cancel</button></div>
    <label>Program name<input required maxLength={120} value={name} onChange={event => setName(event.target.value)} placeholder="e.g. Home training" /></label>
    <details className="program-notes"><summary>Program notes</summary>
      <label>Focus or reminders<textarea rows={2} maxLength={2000} value={purpose} onChange={event => setPurpose(event.target.value)} /></label>
    </details>
    <div className="program-heading"><h3>Workout order</h3>
      <button className="text-action" type="button" disabled={sequence.length >= 12} onClick={() => add(false)}>Add workout</button></div>
    <div className="day-strip">{sequence.map((key, i) =>
      <button type="button" key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>
        <span>{i + 1}</span>{workoutLabel(key, { workouts }) || "Untitled"}</button>)}</div>
    <div className="day-controls">
      <label>Workout {index + 1} name<input required maxLength={120} value={workoutLabel(tab, { workouts })} onChange={event => change({ name: event.target.value })} /></label>
      <div className="plan-reorder">
        <button type="button" disabled={!index} onClick={() => move(-1)} aria-label="Move workout earlier">←</button>
        <button type="button" disabled={index === sequence.length - 1} onClick={() => move(1)} aria-label="Move workout later">→</button>
        <button type="button" disabled={sequence.length >= 12} onClick={() => add(true)}>Duplicate</button>
        <button type="button" disabled={sequence.length === 1} onClick={remove}>Remove</button>
      </div>
    </div>
    <PlanExerciseEditor key={tab} exercises={selected.exercises} saved={saved} onChange={exercises => change({ exercises })} />
    <div className="program-save">
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="primary-action" type="submit">{creating ? "Save and use program" : "Save changes"}</button>
      {creating ? <button type="submit" className="text-action" value="library">Save to library</button>
        : <button type="button" className="text-action" onClick={onCancel}>Cancel</button>}
    </div>
  </form>;
}

function WorkoutList({ plan }: { plan: TrainingPhase }) {
  return <div className="program-workouts">{phaseSequence(plan).map(key =>
    <details key={key}><summary>{workoutLabel(key, plan)} <small>{plan.workouts[key].exercises.length} exercises</small></summary>
      {plan.workouts[key].exercises.map(item => <div key={item.name} className="plan-preview-row">
        <PlanPhotos exercise={item} />
        <span>{item.alternatives?.join(" or ") ?? item.name}{item.priority === "optional" && <small> · If time</small>}</span>
        <b>{item.sets} × {item.reps}</b></div>)}
    </details>)}</div>;
}

const displayDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export function PlanPanel({ state, sessions, activePhase, queued, onSave, notes }: {
  state: PlanState; sessions: CompletedWorkout[]; activePhase?: string; queued: WorkoutKey; onSave: (state: PlanState) => string; notes?: ReactNode;
}) {
  const [editor, setEditor] = useState<{ template: TrainingPhase; creating: boolean } | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [message, setMessage] = useState("");
  const programs = programLibrary(state, sessions);
  const showEditor = (item: typeof editor) => { setEditor(item); window.scrollTo({ top: 0 }); };
  const begin = (preset: ProgramPreset) => {
    const selected = programPreset(preset);
    const names = new Set(programs.map(item => phaseProgramName(item.plan).toLowerCase()));
    let name = selected.name;
    for (let n = 2; names.has(name.toLowerCase()); n++) name = `${selected.name} ${n}`;
    showEditor({ creating: true, template: {
      id: crypto.randomUUID(), programId: crypto.randomUUID(), programName: name, sequence: selected.sequence,
      workouts: selected.workouts, name, purpose: "", startedAt: new Date().toISOString(),
    } });
    setChoosing(false);
  };
  if (editor) return <section className="plan-panel">
    <ProgramEditor state={state} {...editor} saved={rememberedExercises(state.phases, sessions)}
      onCancel={() => { showEditor(null); setMessage(""); }}
      onSave={next => {
        const error = onSave(next);
        if (!error) { showEditor(null); setMessage(!editor.creating ? "Changes saved." : next.currentId === state.currentId ? "Saved to library." : "Program saved and selected."); }
        return error;
      }} />
  </section>;
  if (choosing) return <section className="plan-panel programme-presets">
    <header className="program-heading"><h2>New program</h2><button className="text-action" onClick={() => setChoosing(false)}>Cancel</button></header>
    <p>Choose a starting point. Each rotation picks up where you left off, even after a rest day.</p>
    <div>{presets.map(([id, name, detail]) => <button key={id} onClick={() => begin(id)}><strong>{name}</strong><span>{detail}</span></button>)}</div>
  </section>;
  return <section className="plan-panel program-library" aria-labelledby="plan-title">
    <div className="program-heading"><h2 id="plan-title">My programs</h2>
      <button className="primary-action" onClick={() => { setChoosing(true); window.scrollTo({ top: 0 }); }}>New program</button></div>
    {activePhase && <p>Your workout in progress stays with {activePhase}. Switching takes effect after you finish.</p>}
    <div role="status">{message}</div>
    {programs.map(({ id, plan, current, records, last, next, revisions }) =>
      <article key={id} className={current ? "program-row is-current" : "program-row"}>
        <div className="program-heading"><h3>{phaseProgramName(plan)}</h3>
          {current ? <strong className="current-label">✓ Current</strong> :
            <button type="button" className="secondary-action" onClick={() => {
              const error = onSave({ ...state, currentId: plan.id });
              setMessage(error || `${phaseProgramName(plan)} is now current.`);
              window.scrollTo({ top: 0 });
            }}>Make current</button>}</div>
        <div className="program-facts"><strong>{records.length} {records.length === 1 ? "session" : "sessions"}</strong>
          <span>{last ? `Last trained ${displayDate(last.endedAt)}` : "Not trained yet"}</span></div>
        <ol className="program-cycle">{phaseSequence(plan).map(key =>
          <li key={key} aria-current={key === (current ? queued : next) ? "step" : undefined}>
            {key === (current ? queued : next) && <small>Next </small>}{workoutLabel(key, plan)}</li>)}</ol>
        <div className="program-tools"><button className="text-action" onClick={() => showEditor({ template: plan, creating: false })}>Edit program</button>
          <details><summary>View workouts</summary>
            {plan.purpose && <p>{plan.purpose}</p>}<WorkoutList plan={plan} />
            {revisions.length > 1 && <details className="program-versions"><summary>Previous versions</summary>
              {revisions.filter(item => item.id !== plan.id).map(item =>
                <details key={item.id}><summary>{displayDate(item.startedAt)} · {item.name}</summary>
                  {item.purpose && <p>{item.purpose}</p>}<WorkoutList plan={item} />
                  <button className="text-action" onClick={() => showEditor({ template: item, creating: false })}>Edit from this version</button>
                </details>)}</details>}
          </details>
        </div>
      </article>)}
    {notes}
  </section>;
}
