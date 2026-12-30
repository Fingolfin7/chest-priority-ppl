import { exerciseDefinitions as upstreamExercises, EXERCISE_DB_REVISION, type ExerciseDefinition } from "./data/exercises.ts";
import { legacyExerciseDefinitions } from "./legacyExerciseDefinitions.ts";
import type { PlanExercise } from "./planModel.ts";
import { supplementalExercises } from "./data/supplementalExercises.ts";
import { searchAliases } from "./data/exerciseAliases.ts";

export const exerciseDefinitions = [...upstreamExercises, ...supplementalExercises];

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
  return normalizeExerciseSearch(value)
    .replace(/\b(?:push|press) ?downs?\b/g, "pushdown")
    .replace(/\b(pull|push|chin) ?ups?\b/g, "$1up")
    .replace(/\bpull ?downs?\b/g, "pulldown")
    .replace(/\b(v|straight|ez|t)bar\b/g, "$1 bar")
    .replace(/\b(?:one|1) (arm|leg)\b/g, "single $1")
    .replace(/\b(tricep|bicep)s?\b/g, "$1s")
    .replace(/\bdb\b/g, "dumbbell").replace(/\bbb\b/g, "barbell").replace(/\bkb\b/g, "kettlebell")
    .replace(/\b(curl|row|raise|dip|squat|lunge|swing|deadlift|extension|thrust|jack|burpee|kickback|crunch|press)(?:es|s)\b/g, "$1");
}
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
  if (definition.equipment === "body only") terms.push("bodyweight");
  searchableTokens.set(definition.id, terms.flatMap((term) => searchKey(term).split(" ")));
}
export function exerciseDefinition(name: string) { return canonicalNames.get(normalizeExerciseSearch(name)) ?? definitionsByName.get(searchKey(name)); }

// Definitions contain identity/instructions/images. The logger still receives a
// prescription snapshot, keeping old backup and device-sync schemas compatible.
export function exerciseFromDefinition(definition: ExerciseDefinition): PlanExercise {
  const legacy = legacyById.get(definition.id);
  return {
    name: legacy?.name ?? definition.name, sets: "3", reps: "8–12", rest: "90 sec", warmup: "", priority: "must",
    cue: legacy?.cue ?? definition.instructions.join("\n").slice(0, 2000),
    demos: legacy ? structuredClone(legacy.demos) : definition.images.length ? [{ label: definition.name, slug: libraryDemoSlug(definition.id) }] : [],
    ...(legacy?.loadSuffix ? { loadSuffix: legacy.loadSuffix } : {}),
  };
}
export const libraryExercises = exerciseDefinitions.map(exerciseFromDefinition);

export function concreteExercises(slots: PlanExercise[]): PlanExercise[] {
  return slots.flatMap((slot) => (slot.alternatives ?? [slot.name]).map((name) => {
    const exercise = structuredClone(slot);
    delete exercise.alternatives;
    return { ...exercise, name, demos: slot.alternatives ? exercise.demos.filter((demo) => demo.label === name) : exercise.demos };
  }));
}
// Recently logged names (newest first) lead, then other remembered exercises, then the library.
export function exerciseCatalog(saved: PlanExercise[] = [], recent: string[] = []): PlanExercise[] {
  const catalog = new Map(libraryExercises.map((exercise) => [normalizeExerciseSearch(exercise.name), structuredClone(exercise)]));
  const remembered = new Set<string>();
  for (const exercise of concreteExercises(saved)) {
    if (exercise.name.trim()) { const key = normalizeExerciseSearch(exercise.name); catalog.set(key, exercise); remembered.add(key); }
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
  const rank = (exercise: PlanExercise) => {
    if (normalizeExerciseSearch(exercise.name) === normalized) return 0;
    if (exact && exerciseDefinition(exercise.name) === exact) return 1;
    return searchKey(exercise.name).startsWith(queryName) ? 2 : 3;
  };
  const matches = catalog.filter((exercise) => {
    const definition = exerciseDefinition(exercise.name);
    if (muscle && !definition?.primaryMuscles.includes(muscle) && !definition?.secondaryMuscles.includes(muscle)) return false;
    if (equipment && definition?.equipment !== equipment) return false;
    if (!words.length) return true;
    const tokens = definition ? searchableTokens.get(definition.id)! : searchKey(exercise.name).split(" ");
    return words.every((word) => tokens.some((token) => token.startsWith(word)));
  });
  return words.length ? matches.sort((a, b) => rank(a) - rank(b)) : matches;
}
export const muscleOptions = [...new Set(exerciseDefinitions.flatMap((definition) => [...definition.primaryMuscles, ...definition.secondaryMuscles]))].sort();
export const equipmentOptions = [...new Set(exerciseDefinitions.map((definition) => definition.equipment))].sort();
export const EXERCISE_IMAGE_BASE = `https://raw.githubusercontent.com/yuhonas/free-exercise-db/${EXERCISE_DB_REVISION}/exercises/`;
export function exerciseImageSources(slug: string): string[] {
  const definition = bySlug.get(slug);
  if (definition) return definition.images.slice(0, 2).map((path) => `${EXERCISE_IMAGE_BASE}${path.split("/").map(encodeURIComponent).join("/")}`);
  return slug.startsWith("db-") ? [] : [`./exercises/${slug}-0.jpg`, `./exercises/${slug}-1.jpg`];
}
