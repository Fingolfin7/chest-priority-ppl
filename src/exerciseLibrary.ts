import { exerciseDefinitions as upstreamExercises, EXERCISE_DB_REVISION, type ExerciseDefinition } from "./data/exercises.ts";
import { legacyExerciseDefinitions } from "./legacyExerciseDefinitions.ts";
import type { PlanExercise } from "./planModel.ts";
import { singleEffortIds, supplementalExercises } from "./data/supplementalExercises.ts";
import { searchAliases } from "./data/exerciseAliases.ts";
import { mediaCreators } from "./data/exerciseMedia.ts";
import { browseEquivalent, pairedDumbbells, reviewedDefinition } from "./data/exerciseMetadata.ts";

export const exerciseDefinitions = [...upstreamExercises.map(reviewedDefinition), ...supplementalExercises];

// These aliases keep existing histories, drafts and checkpoints on their original names.
const legacySourceIds: Record<string, string> = {
  "Barbell bench press": "Barbell_Bench_Press_-_Medium_Grip",
  "Incline dumbbell bench press": "Incline_Dumbbell_Press",
  "Lateral raise": "Side_Lateral_Raise",
  "Cable triceps pushdown": "Triceps_Pushdown",
  "Overhead dumbbell triceps extension": "Standing_Dumbbell_Triceps_Extension",
  "Chest press machine": "Leverage_Chest_Press",
  "Bent-over barbell row": "Bent_Over_Barbell_Row",
  "Lat pulldown": "Wide-Grip_Lat_Pulldown",
  "Pull-ups": "Pullups",
  "Rear-delt fly": "Cable_Rear_Delt_Fly",
  "Barbell curl": "Barbell_Curl",
  "Dumbbell hammer curl": "Hammer_Curls",
  "Back squat": "Barbell_Squat",
  "Conventional deadlift": "Barbell_Deadlift",
  "Leg curl": "Lying_Leg_Curls",
  "Leg press": "Leg_Press",
  "Bulgarian split squat": "Split_Squat_with_Dumbbells",
  "Calf raise": "Smith_Machine_Calf_Raise",
  "Ab crunch machine": "Ab_Crunch_Machine",
};
export const normalizeExerciseSearch = (name: string) => name.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const libraryDemoSlug = (id: string) => `db-${id.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
const bySlug = new Map(exerciseDefinitions.map((definition) => [libraryDemoSlug(definition.id), definition]));
const legacyById = new Map(Object.entries(legacySourceIds).map(([name, id]) => [id, legacyExerciseDefinitions.find((definition) => definition.name === name)!]));
// Search spelling variants must never change catalog keys, exclusions or history.
function searchKey(value: string) {
  return normalizeExerciseSearch(value.replace(/['\u2019]/g, ""))
    .replace(/\bpress ?ups?\b/g, "pushup")
    .replace(/\bsit ?ups?\b/g, "situp")
    .replace(/\b(?:fly|flye|flys|flyes|flies)\b/g, "fly")
    .replace(/\bskull ?crushers?\b/g, "skullcrusher")
    .replace(/\be z\b/g, "ez")
    .replace(/\b(core|power|sand) ?bags?\b/g, "sandbag")
    .replace(/\b(pull|shrug|plank|bridge|clean|jump|crossover|twist|thruster|hold|hang|flag|ball|rope|sit|snatch|climber|rollout|stepup)(?:es|s)\b/g, "$1")
    .replace(/\b(?:push|press) ?downs?\b/g, "pushdown")
    .replace(/\b(pull|push|chin) ?ups?\b/g, "$1up")
    .replace(/\bpull ?downs?\b/g, "pulldown")
    .replace(/\b(v|straight|ez|t)bar\b/g, "$1 bar")
    .replace(/\b(?:one|1) (arm|leg)\b/g, "single $1")
    .replace(/\b(tricep|bicep)s?\b/g, "$1s")
    .replace(/\bdb\b/g, "dumbbell").replace(/\bbb\b/g, "barbell").replace(/\bkb\b/g, "kettlebell")
    .replace(/\b(curl|row|raise|dip|squat|lunge|swing|deadlift|extension|thrust|jack|burpee|kickback|crunch|press)(?:es|s)\b/g, "$1");
}
const topicAliases: Record<string, string[]> = {
  abdominals: ["abs", "core"], quadriceps: ["quads"], shoulders: ["delts", "deltoids"],
  chest: ["pecs", "pectorals"], "foam roll": ["foam roller"], "body only": ["bodyweight"],
  bands: ["resistance band"],
};
// These broad queries guide ranking only. They must not rename custom exercises.
const preferredResults = new Map(Object.entries({
  "bench press": "Barbell_Bench_Press_-_Medium_Grip", squat: "Barbell_Squat",
  deadlift: "Barbell_Deadlift", "shoulder press": "Dumbbell_Shoulder_Press",
  "air bike": "Fan_Bike", "cable fly": "Standing_Cable_Fly",
}));
const searchableTokens = new Map<string, string[]>();
const canonicalNames = new Map<string, ExerciseDefinition>();
const definitionsByName = new Map<string, ExerciseDefinition>();
for (const definition of exerciseDefinitions) {
  const legacy = legacyById.get(definition.id);
  canonicalNames.set(normalizeExerciseSearch(definition.name), definition);
  if (legacy) canonicalNames.set(normalizeExerciseSearch(legacy.name), definition);
  const names = [definition.name, legacy?.name ?? "", ...(searchAliases[definition.id] ?? [])].filter(Boolean);
  for (const name of names) definitionsByName.set(searchKey(name), definition);
  const terms = [...names, ...definition.primaryMuscles, ...definition.secondaryMuscles, definition.equipment];
  for (const topic of [...definition.primaryMuscles, ...definition.secondaryMuscles, definition.equipment]) {
    terms.push(...(topicAliases[topic] ?? []));
  }
  if (/oblique|torso rotation|side bend|wood chop|russian twist/i.test(definition.name)) terms.push("obliques");
  searchableTokens.set(definition.id, terms.flatMap((term) => searchKey(term).split(" ")));
}
for (const definition of exerciseDefinitions) {
  const preferred = browseEquivalent[definition.id];
  if (preferred) searchableTokens.get(preferred)!.push(...searchableTokens.get(definition.id)!);
}
export function exerciseDefinition(name: string) { return canonicalNames.get(normalizeExerciseSearch(name)) ?? definitionsByName.get(searchKey(name)); }

// Definitions contain identity/instructions/images. The logger still receives a
// prescription snapshot, keeping old backup and device-sync schemas compatible.
export function exerciseFromDefinition(definition: ExerciseDefinition): PlanExercise {
  const legacy = legacyById.get(definition.id);
  const effort = singleEffortIds.has(definition.id);
  const cue = legacy?.cue ?? definition.instructions.join("\n");
  const loadSuffix = legacy?.loadSuffix ?? (pairedDumbbells.has(definition.id) ? " each" : undefined);
  return {
    name: legacy?.name ?? definition.name, sets: "3", reps: effort ? "1" : "8–12", rest: "90 sec", warmup: "", priority: "must",
    cue: effort ? cue + " Log one rep per hold or interval and record duration in the session note." : cue.slice(0, 2000),
    demos: legacy ? structuredClone(legacy.demos) : definition.images.length ? [{ label: definition.name, slug: libraryDemoSlug(definition.id) }] : [],
    ...(loadSuffix ? { loadSuffix } : {}),
  };
}
export const libraryExercises = exerciseDefinitions.map(exerciseFromDefinition);

const browseExercises = libraryExercises.filter((exercise) => !browseEquivalent[exerciseDefinition(exercise.name)!.id]);

export function concreteExercises(slots: PlanExercise[]): PlanExercise[] {
  return slots.flatMap((slot) => (slot.alternatives ?? [slot.name]).map((name) => {
    const exercise = structuredClone(slot);
    delete exercise.alternatives;
    return { ...exercise, name, demos: slot.alternatives ? exercise.demos.filter((demo) => demo.label === name) : exercise.demos };
  }));
}
// Recently logged names (newest first) lead, then other remembered exercises, then the library.
export function exerciseCatalog(saved: PlanExercise[] = [], recent: string[] = []): PlanExercise[] {
  const catalog = new Map(browseExercises.map((exercise) => [normalizeExerciseSearch(exercise.name), structuredClone(exercise)]));
  const remembered = new Set<string>();
  for (const exercise of concreteExercises(saved)) {
    if (!exercise.name.trim()) continue;
    const key = normalizeExerciseSearch(exercise.name);
    const definition = exerciseDefinition(exercise.name);
    if (!exercise.cue.trim() && definition) exercise.cue = exerciseFromDefinition(definition).cue;
    catalog.set(key, exercise);
    remembered.add(key);
  }
  const recency = new Map<string, number>();
  for (const name of recent) { const key = normalizeExerciseSearch(name); if (!recency.has(key)) recency.set(key, recency.size); }
  const rank = (exercise: PlanExercise) => { const key = normalizeExerciseSearch(exercise.name); return recency.get(key) ?? (remembered.has(key) ? recency.size : recency.size + 1); };
  return [...catalog.values()].sort((a, b) => rank(a) - rank(b));
}
export function recentExerciseNames(sessions: Array<{ endedAt: string; exercises: Array<{ name: string }> }>): string[] {
  return [...new Set([...sessions].sort((a, b) => b.endedAt.localeCompare(a.endedAt)).flatMap((session) => session.exercises.map((exercise) => exercise.name)))];
}
export function rememberedExercises(phases: Array<{ workouts: Record<string, { exercises: PlanExercise[] }> }>, sessions: Array<{ training?: { exercises: PlanExercise[] }; exercises: Array<{ name: string; priority: "must" | "optional"; loadSuffix?: string }> }>, active: PlanExercise[] = []): PlanExercise[] {
  const logged = [...sessions].reverse().flatMap((session) => session.training?.exercises ?? session.exercises.map((exercise) => {
    const definition = exerciseDefinition(exercise.name);
    return { ...(definition ? exerciseFromDefinition(definition) : { sets: "3", reps: "8–12", rest: "90 sec", warmup: "", cue: "", demos: [] }), name: exercise.name, priority: exercise.priority, loadSuffix: exercise.loadSuffix };
  }));
  return [...logged, ...phases.flatMap((phase) => Object.values(phase.workouts).flatMap((workout) => workout.exercises)), ...active];
}
export function searchExercises(catalog: PlanExercise[], query: string, muscle = "", equipment = ""): PlanExercise[] {
  const queryName = searchKey(query);
  const words = queryName.split(" ").filter(Boolean);
  const exact = exerciseDefinition(query);
  const normalized = normalizeExerciseSearch(query);
  const preferred = preferredResults.get(queryName);
  const matches: Array<{ exercise: PlanExercise; rank: number }> = [];
  for (const exercise of catalog) {
    const definition = exerciseDefinition(exercise.name);
    const primary = definition?.primaryMuscles.includes(muscle);
    if (muscle && !primary && !definition?.secondaryMuscles.includes(muscle)) continue;
    if (equipment && definition?.equipment !== equipment) continue;
    const tokens = definition ? searchableTokens.get(definition.id)! : searchKey(exercise.name).split(" ");
    if (!words.every((word) => tokens.some((token) => token.startsWith(word)))) continue;

    // Stable sort preserves recency within each group.
    let rank = 0;
    if (words.length) {
      if (preferred && definition?.id === preferred) rank = 0;
      else if (normalizeExerciseSearch(exercise.name) === normalized) rank = 1;
      else if (exact && (definition === exact || (definition && definition.id === browseEquivalent[exact.id]))) rank = 2;
      else rank = searchKey(exercise.name).startsWith(queryName) ? 3 : 4;
    }
    matches.push({ exercise, rank: rank + (muscle && !primary ? 5 : 0) });
  }
  return matches.sort((a, b) => a.rank - b.rank).map(({ exercise }) => exercise);
}
export const muscleOptions = [...new Set(exerciseDefinitions.flatMap((definition) => [...definition.primaryMuscles, ...definition.secondaryMuscles]))].sort();
export const equipmentOptions = [...new Set(exerciseDefinitions.map((definition) => definition.equipment))].sort();
export const EXERCISE_IMAGE_BASE = `https://raw.githubusercontent.com/yuhonas/free-exercise-db/${EXERCISE_DB_REVISION}/exercises/`;
const supplementalIds = new Set(supplementalExercises.map(({ id }) => id));

// Resolve older snapshots at display time without changing saved prescriptions.
export function displayDemos(exercise: Pick<PlanExercise, "name" | "demos" | "alternatives">) {
  if (exercise.demos.length || exercise.alternatives) return exercise.demos;
  const definition = canonicalNames.get(normalizeExerciseSearch(exercise.name));
  return definition && supplementalIds.has(definition.id)
    ? [{ label: exercise.name, slug: libraryDemoSlug(definition.id) }]
    : exercise.demos;
}

export function demoCreator(slug: string) {
  const definition = bySlug.get(slug);
  if (!definition || !supplementalIds.has(definition.id)) return "Free Exercise DB";
  return mediaCreators[definition.id] ?? "Rolling Strength";
}

export function exerciseImageSources(slug: string): string[] {
  const definition = bySlug.get(slug);
  if (definition && supplementalIds.has(definition.id)) return definition.images.map(path => `./exercise-poses/v1/${path}`);
  if (definition) return definition.images.slice(0, 2).map((path) => `${EXERCISE_IMAGE_BASE}${path.split("/").map(encodeURIComponent).join("/")}`);
  return slug.startsWith("db-") ? [] : [`./exercises/${slug}-0.jpg`, `./exercises/${slug}-1.jpg`];
}
