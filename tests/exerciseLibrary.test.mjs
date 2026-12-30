import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { supplementalExercises } from '../src/data/supplementalExercises.ts';
import { displayDemos, demoCreator, exerciseFromDefinition } from '../src/exerciseLibrary.ts';
import test from 'node:test';
import * as A from '@automerge/automerge';
import { searchAliases } from '../src/data/exerciseAliases.ts';
import { legacyExerciseDefinitions } from '../src/legacyExerciseDefinitions.ts';
import { exerciseDefinitions, exerciseCatalog, exerciseDefinition, exerciseImageSources, EXERCISE_IMAGE_BASE, libraryDemoSlug, searchExercises, rememberedExercises } from '../src/exerciseLibrary.ts';
import { defaultPlanState } from '../src/defaultPlan.ts';
import { freeSessionCatalog, addFreeSessionExercise, createFreeSession } from '../src/freeSession.ts';
import { validatePlanExercises, normalizePlanState } from '../src/planModel.ts';
import { emptySyncSnapshot, createSyncDoc, projectSyncDoc } from '../src/peerSyncModel.ts';
import { createJsonBackup, parseJsonBackup } from '../src/backup.ts';
import { completeWorkout, addWorkoutToHistory } from '../src/sessionModel.ts';

test('supplemental movements resolve two local poses even for unchanged older snapshots', () => {
  for (const definition of supplementalExercises) {
    const exercise = exerciseFromDefinition(definition);
    const saved = { name: exercise.name, demos: [] };
    assert.deepEqual(displayDemos(saved), exercise.demos, saved.name);
    assert.deepEqual(saved.demos, []);
    const [demo] = exercise.demos;
    const sources = exerciseImageSources(demo.slug);
    assert.deepEqual(sources, ['start', 'end'].map(pose => `./exercise-poses/v1/${definition.id}/${pose}.webp`));
    const files = sources.map(path => readFileSync(new URL('../public/' + path, import.meta.url)));
    for (const file of files) assert.equal(file.toString('ascii', 8, 12), 'WEBP');
    assert.ok(!files[0].equals(files[1]), saved.name);
  }
  assert.equal(demoCreator(libraryDemoSlug('Standing_Cable_Fly')), 'Your Move');
  assert.equal(demoCreator(libraryDemoSlug('Straight_Bar_Triceps_Pushdown')), 'Goulart');
  assert.deepEqual(displayDemos({ name: 'My custom row', demos: [] }), []);
});

test('catalogue definitions have unique demo identities and compatible prescription snapshots', () => {
  assert.equal(exerciseDefinitions.length, 970);
  assert.equal(new Set(exerciseDefinitions.map((item) => libraryDemoSlug(item.id))).size, 970);
  const catalog = exerciseCatalog();
  for (const exercise of catalog) validatePlanExercises([exercise]);
  for (const original of legacyExerciseDefinitions) {
    const selected = catalog.find((item) => item.name === original.name);
    assert.ok(selected);
    assert.deepEqual(selected.demos, original.demos);
    assert.equal(selected.loadSuffix, original.loadSuffix);
    assert.ok(exerciseDefinition(original.name));
  }
  assert.ok(!catalog.some((item) => item.name === 'Barbell Bench Press - Medium Grip'));
});

test('search matches aliases and muscle/equipment filters without merging distinct variants', () => {
  const catalog = exerciseCatalog();
  assert.equal(searchExercises(catalog, 'barbell bench press medium grip')[0].name, 'Barbell bench press');
  assert.ok(searchExercises(catalog, 'pull ups').some((item) => item.name === 'Pull-ups'));
  assert.ok(searchExercises(catalog, 'front squat').some((item) => item.name === 'Front Squat (Clean Grip)'));
  assert.equal(searchExercises(catalog, 'rdl')[0].name, 'Romanian Deadlift');
  assert.equal(exerciseDefinition('rdl').name, 'Romanian Deadlift');
  const filtered = searchExercises(catalog, '', 'biceps', 'dumbbell');
  assert.ok(filtered.length > 10);
  assert.ok(filtered.every((item) => exerciseDefinition(item.name).equipment === 'dumbbell'));
  assert.notEqual(catalog.find((item) => item.name === 'Chest press machine').name, catalog.find((item) => item.name === 'Barbell bench press').name);
});

test('programme prescriptions take precedence and constructing the library leaves saved plans/history untouched', () => {
  const plan = defaultPlanState();
  const original = JSON.stringify(plan);
  const history = { 'Barbell bench press': [{ id: 'old', savedAt: '2026-09-30T10:00:00Z', sets: [{ load: '60', reps: '8' }] }] };
  const originalHistory = structuredClone(history);
  const custom = { ...plan.phases[0].workouts.push.exercises[0], name: 'My gym chest machine', sets: '2', reps: '12–15', demos: [] };
  const catalog = freeSessionCatalog(plan.phases[0], [custom]);
  assert.equal(catalog.find((item) => item.name === 'Barbell bench press').sets, '3–4');
  assert.equal(catalog.find((item) => item.name === custom.name).reps, '12–15');
  assert.equal(JSON.stringify(plan), original);
  assert.deepEqual(history, originalHistory);
  assert.deepEqual(normalizePlanState(plan).phases[0].workouts, plan.phases[0].workouts);
  catalog.find((item) => item.name === 'Barbell bench press').cue = 'Changed preview';
  assert.equal(JSON.stringify(plan), original);
});

test('library and custom exercises retain image identity through sessions, backups and sync', () => {
  const phase = defaultPlanState().phases[0];
  const exercise = freeSessionCatalog(phase).find((item) => item.name === 'Dumbbell Bench Press');
  assert.ok(exercise.demos[0].slug.startsWith('db-'));
  const active = addFreeSessionExercise(createFreeSession(phase, '2026-10-04T10:00:00Z', 'library-session'), exercise);
  const session = completeWorkout({ active, definitions: active.training.exercises, drafts: { [exercise.name]: [{ load: '20', reps: '10' }] }, bodyweight: '', note: '', endedAt: '2026-10-04T11:00:00Z' }).session;
  assert.ok(session);
  const oldHistory = { 'Back squat': [{ id: 'untouched', savedAt: '2026-09-30T10:00:00Z', sets: [{ id: 'old-set', load: '80', reps: '6' }] }] };
  const history = addWorkoutToHistory(oldHistory, session);
  assert.deepEqual(history['Back squat'], oldHistory['Back squat']);
  const restored = parseJsonBackup(createJsonBackup(history, [session]));
  assert.deepEqual(restored.workouts[0].training.exercises, [exercise]);
  const snapshot = { ...emptySyncSnapshot(), history, completed: [session], activeWorkout: active, drafts: { [exercise.name]: [{ load: '20', reps: '10' }] }, next: 'legs' };
  const synced = projectSyncDoc(A.load(A.save(createSyncDoc(snapshot))));
  assert.deepEqual(synced.activeWorkout.training.exercises, [exercise]);
  assert.deepEqual(synced.history['Back squat'], history['Back squat']);
  assert.equal(synced.next, 'legs');
});

test('images resolve to pinned upstream assets, retaining local files for original exercises', () => {
  assert.deepEqual(exerciseImageSources('bench'), ['./exercises/bench-0.jpg', './exercises/bench-1.jpg']);
  const definition = exerciseDefinition('Dumbbell Bench Press');
  assert.deepEqual(exerciseImageSources(libraryDemoSlug(definition.id)), definition.images.map((path) => EXERCISE_IMAGE_BASE + path));
  assert.deepEqual(exerciseImageSources('db-unknown'), []);
});

test('custom exercises are reusable from saved sessions and travel through the existing backup schema', () => {
  const phase = defaultPlanState().phases[0];
  const custom = { name: 'My gym cable press', sets: '2', reps: '10–15', rest: '90 sec', warmup: '', cue: 'My seat setting', priority: 'optional', demos: [] };
  const active = addFreeSessionExercise(createFreeSession(phase, '2026-10-04T10:00:00Z', 'custom-session'), custom);
  const session = completeWorkout({ active, definitions: active.training.exercises, drafts: { [custom.name]: [{ load: '35', reps: '12' }] }, bodyweight: '', note: '', endedAt: '2026-10-04T11:00:00Z' }).session;
  const restored = parseJsonBackup(createJsonBackup(addWorkoutToHistory({}, session), [session]));
  assert.deepEqual(restored.workouts[0].training.exercises, [custom]);
  assert.deepEqual(exerciseCatalog(rememberedExercises([], restored.workouts)).find((item) => item.name === custom.name), custom);
  const newer = { ...session, training: { ...session.training, exercises: [{ ...custom, reps: '12–20' }] } };
  assert.equal(exerciseCatalog(rememberedExercises([], [newer, session])).find((item) => item.name === custom.name).reps, '12–20');
});

test('all definitions and aliases resolve without masking existing identities', () => {
  const catalog = exerciseCatalog();
  for (const definition of exerciseDefinitions) assert.equal(exerciseDefinition(definition.name), definition);
  for (const [id, aliases] of Object.entries(searchAliases)) {
    for (const alias of aliases) {
      assert.equal(exerciseDefinition(alias)?.id, id, alias);
      assert.equal(exerciseDefinition(searchExercises(catalog, alias)[0].name)?.id, id, alias);
    }
  }
  for (const [query, muscle, equipment, name] of [
    ['DB RDL', 'hamstrings', 'dumbbell', 'Dumbbell Romanian deadlift'],
    ['glute drive', 'glutes', 'machine', 'Machine hip thrust'],
    ['reverse pec deck', 'shoulders', 'machine', 'Reverse Machine Flyes'],
    ['pec deck', 'chest', 'machine', 'Butterfly'],
    ['KB swings', 'glutes', 'kettlebells', 'Two-hand kettlebell swing'],
    ['assisted pull ups', 'lats', 'machine', 'Machine-assisted pull-up'],
    ['bodyweight hanging knee raises', 'abdominals', 'body only', 'Hanging knee raise'],
  ]) assert.equal(searchExercises(catalog, query, muscle, equipment)[0]?.name, name);
});

test('pushdowns can be picked and logged independently of the original cable exercise', () => {
  const phase = defaultPlanState().phases[0];
  const catalog = freeSessionCatalog(phase, [], ['Cable triceps pushdown']);
  const variants = [
    ['straight bar cable tricep press downs', 'Straight-bar cable triceps pushdown'],
    ['rope pushdowns', 'Triceps Pushdown - Rope Attachment'],
    ['Vbar tricep push-down', 'Triceps Pushdown - V-Bar Attachment'],
    ['underhand pressdown', 'Reverse Grip Triceps Pushdown'],
    ['one arm cable pushdowns', 'Single-arm cable triceps pushdown'],
    ['single arm reverse grip pressdown', 'Cable One Arm Tricep Extension'],
  ];
  let active = createFreeSession(phase, '2026-10-04T10:00:00Z', 'pushdowns');
  const drafts = {};
  for (const [query, name] of variants) {
    const [selected] = searchExercises(catalog, query, 'triceps', 'cable');
    assert.equal(selected?.name, name, query);
    active = addFreeSessionExercise(active, selected);
    drafts[name] = [{ load: '15', reps: '10' }];
  }
  const { session } = completeWorkout({ active, definitions: active.training.exercises, drafts, bodyweight: '', note: '', endedAt: '2026-10-04T11:00:00Z' });
  const old = [{ id: 'old', savedAt: '2026-10-03T11:00:00Z', sets: [{ id: 'set', load: '10', reps: '8' }] }];
  const history = addWorkoutToHistory({ 'Cable triceps pushdown': structuredClone(old) }, session);
  const restored = parseJsonBackup(createJsonBackup(history, [session]));
  assert.deepEqual(history['Cable triceps pushdown'], old);
  for (const [, name] of variants) assert.equal(restored.sessions.find(item => item.exercise === name).sets[0].reps, '10');
});

test('search handles everyday spellings, ranks common lifts and separates fan bike from crunches', () => {
  const catalog = exerciseCatalog([], ['Squat Jerk', 'Deadlift with Bands']);
  for (const [query, name] of Object.entries({
    'bench press': 'Barbell bench press', squat: 'Back squat', deadlift: 'Conventional deadlift',
    'shoulder press': 'Dumbbell Shoulder Press', 'air bike': 'Fan bike', 'bicycle crunches': 'Air Bike',
    'face pulls': 'Face Pull', 'cable flys': 'Standing mid-height cable fly', 'dumbbell flies': 'Dumbbell Flyes',
    'glute bridges': 'Butt Lift (Bridge)', 'press ups': 'Pushups', situps: 'Sit-Up', skullcrushers: 'EZ-Bar Skullcrusher',
    'single arm rope pressdowns': 'Single-arm rope triceps pushdown', 'ezbar push downs': 'EZ-bar cable triceps pushdown',
    'db split squat': 'Dumbbell split squat', 'z press': 'Barbell Z press', 'band row': 'Resistance band row',
  })) assert.equal(searchExercises(catalog, query)[0]?.name, name, query);
  for (const query of ['abs', 'core', 'obliques', 'quads', 'delts', 'pecs', 'foam roller', "captain's chair", 'childs pose', 'runners stretch']) {
    assert.ok(searchExercises(catalog, query).length, query);
  }
  assert.equal(exerciseDefinition('Air Bike').id, 'Air_Bike');
  assert.equal(exerciseDefinition('Bulgarian split squat').id, 'Split_Squat_with_Dumbbells');
});

test('filters prioritise primary muscles and respect corrected equipment', () => {
  const catalog = exerciseCatalog([], ['Dumbbell Shoulder Press', 'Machine Triceps Extension']);
  const triceps = searchExercises(catalog, '', 'triceps');
  assert.equal(triceps[0].name, 'Machine Triceps Extension');
  assert.ok(triceps.some(item => item.name === 'Dumbbell Shoulder Press'));
  for (const [name, muscle, equipment] of [
    ['Cable Hip Adduction', 'adductors', 'cable'], ['Band Assisted Pull-Up', 'lats', 'bands'],
    ['Bodyweight Walking Lunge', 'quadriceps', 'body only'], ['Lower Back Curl', 'lower back', 'body only'],
    ['Smith Incline Shoulder Raise', 'shoulders', 'machine'], ['Close-Grip EZ Bar Curl', 'biceps', 'e-z curl bar'],
  ]) assert.equal(searchExercises(catalog, name, muscle, equipment)[0]?.name, name);
});

test('collapse equivalent browse entries without changing old names, prescriptions or custom loads', () => {
  const catalog = exerciseCatalog();
  for (const [oldName, preferred] of [
    ['Decline Smith Press', 'Smith Machine Decline Press'], ['Neck Press', 'Barbell Guillotine Bench Press'],
    ['Triceps Overhead Extension with Rope', 'Cable Rope Overhead Triceps Extension'],
    ['Push-Ups With Feet Elevated', 'Decline Push-Up'],
  ]) {
    assert.equal(searchExercises(catalog, oldName)[0]?.name, preferred);
    assert.ok(!catalog.some(item => item.name === oldName));
    const old = { ...catalog[0], name: oldName, cue: 'Keep my cue', demos: [] };
    assert.deepEqual(searchExercises(exerciseCatalog([old]), oldName)[0], old);
  }
  const rdl = catalog.find(item => item.name === 'Dumbbell Romanian deadlift');
  assert.equal(rdl.loadSuffix, ' each');
  const saved = { ...rdl, loadSuffix: undefined, sets: '2', cue: '' };
  const custom = { ...saved, name: 'DB RDL', cue: 'My cue' };
  const results = exerciseCatalog([saved, custom]);
  assert.deepEqual(results.find(item => item.name === custom.name), custom);
  assert.deepEqual(results.find(item => item.name === saved.name), { ...saved, cue: rdl.cue });
  assert.equal(saved.cue, '');
  assert.equal(catalog.find(item => item.name === 'Dumbbell goblet squat').loadSuffix, undefined);
});

test('holds and cardio intervals survive logging and backup as individual efforts', () => {
  const phase = defaultPlanState().phases[0];
  const catalog = freeSessionCatalog(phase);
  let active = createFreeSession(phase, '2026-10-04T10:00:00Z', 'efforts');
  const drafts = {};
  for (const query of ['wall sit', 'dead hang', 'copenhagen plank', 'hollow hold', 'fan bike', 'ski erg']) {
    const [item] = searchExercises(catalog, query);
    assert.equal(item.reps, '1');
    assert.match(item.cue, /duration/);
    active = addFreeSessionExercise(active, item);
    drafts[item.name] = [{ load: '', reps: '1' }];
  }
  const { session } = completeWorkout({ active, definitions: active.training.exercises, drafts, bodyweight: '', note: '30 seconds each', endedAt: '2026-10-04T11:00:00Z' });
  const restored = parseJsonBackup(createJsonBackup(addWorkoutToHistory({}, session), [session]));
  assert.equal(restored.workouts[0].note, '30 seconds each');
  assert.equal(restored.workouts[0].exercises.length, 6);
});

test('Campus equipment searches distinguish stacks, sleds, bikes and weighted bags', () => {
  const catalog = exerciseCatalog();
  for (const [query, equipment, name] of [
    ['45 degree leg press', 'machine', 'Leg press'],
    ['seated leg press', 'machine', 'Horizontal leg press'],
    ['core bag squat', 'sandbag', 'Sandbag front squat'],
    ['corebag lunges', 'sandbag', 'Sandbag walking lunge'],
    ['power bag press', 'sandbag', 'Sandbag overhead press'],
    ['airbike', 'machine', 'Fan bike'],
    ['stationary bike', 'machine', 'Bicycling, Stationary'],
    ['indoor cycling', 'machine', 'Spin bike'],
    ['sled pull', 'other', 'Hand-over-hand sled pull'],
  ]) assert.equal(searchExercises(catalog, query, '', equipment)[0]?.name, name, query);
  assert.equal(searchExercises(catalog, 'stationary bike')[0].reps, '1');
  assert.equal(searchExercises(catalog, 'dumbbell deadlift')[0].loadSuffix, ' each');
});
