import type { ExerciseDefinition } from "./exercises.ts";

// Reviewed against the instructions. Keep corrections outside the pinned import.
const equipment: Record<string, string> = {
  "Band_Assisted_Pull-Up": "bands",
  Seated_Band_Hamstring_Curl: "bands",
  "Weighted_Sit-Ups_-_With_Bands": "bands",
  "Close-Grip_EZ_Bar_Curl": "e-z curl bar",
  Decline_EZ_Bar_Triceps_Extension: "e-z curl bar",
  Smith_Incline_Shoulder_Raise: "machine",
  "Decline_Push-Up": "body only",
  Bodyweight_Walking_Lunge: "body only",
  Sandbag_Load: "sandbag",
  Mountain_Climbers: "body only",
  Crossover_Reverse_Lunge: "body only",
};

export function reviewedDefinition(source: ExerciseDefinition): ExerciseDefinition {
  const definition = { ...source, equipment: equipment[source.id] ?? source.equipment };
  if (source.id === "Cable_Hip_Adduction") definition.primaryMuscles = ["adductors"];
  if (source.id === "Lower_Back_Curl") definition.primaryMuscles = ["lower back"];
  if (source.id === "Crossover_Reverse_Lunge") {
    definition.primaryMuscles = ["quadriceps"];
    definition.secondaryMuscles = ["glutes", "abdominals"];
  }
  return definition;
}

// Keep historical IDs, demos and saved names. Only collapse unsaved browse entries.
export const browseEquivalent: Record<string, string> = {
  Decline_Smith_Press: "Smith_Machine_Decline_Press",
  Neck_Press: "Barbell_Guillotine_Bench_Press",
  Triceps_Overhead_Extension_with_Rope: "Cable_Rope_Overhead_Triceps_Extension",
  "Push-Ups_With_Feet_Elevated": "Decline_Push-Up",
};

// Explicitly paired implements only. Saved prescriptions override these defaults.
export const pairedDumbbells = new Set([
  "Alternate_Hammer_Curl", "Alternate_Incline_Dumbbell_Curl", "Arnold_Dumbbell_Press",
  "Bent_Over_Two-Dumbbell_Row", "Bent_Over_Two-Dumbbell_Row_With_Palms_In",
  "Decline_Dumbbell_Bench_Press", "Decline_Dumbbell_Flyes", "Dumbbell_Alternate_Bicep_Curl",
  "Dumbbell_Bench_Press", "Dumbbell_Bench_Press_with_Neutral_Grip", "Dumbbell_Bicep_Curl",
  "Dumbbell_Clean", "Dumbbell_Floor_Press", "Dumbbell_Flyes", "Dumbbell_Incline_Row",
  "Dumbbell_Lunges", "Dumbbell_Rear_Lunge", "Dumbbell_Shoulder_Press", "Dumbbell_Shrug",
  "Dumbbell_Squat", "Dumbbell_Step_Ups", "Hammer_Grip_Incline_DB_Bench_Press",
  "Incline_Dumbbell_Curl", "Incline_Dumbbell_Flyes", "Incline_Hammer_Curls",
  "Lying_Dumbbell_Tricep_Extension", "Reverse_Flyes", "Seated_Dumbbell_Curl",
  "Seated_Dumbbell_Press", "Seated_Side_Lateral_Raise", "Standing_Dumbbell_Press",
  "Stiff-Legged_Dumbbell_Deadlift", "Zottman_Curl", "Dumbbell_Romanian_Deadlift",
  "Dumbbell_Walking_Lunge", "Dumbbell_Split_Squat", "B_Stance_RDL", "Dumbbell_Thruster",
  "Dumbbell_Push_Press", "Dumbbell_Deadlift",
]);
