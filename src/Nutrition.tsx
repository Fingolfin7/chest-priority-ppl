import { useEffect, useMemo, useState, type FormEvent } from "react";
import { checkEntryDate, combineWeightReadings, exportBodyProgress, localDay, parseBodyNumber, parseBodyProgress, saveBodyProgress, type BodyProgressData, type WeighIn } from "./bodyProgressModel";
import { ABOVE_USUAL_KG, GAP_UNLOCK_DAYS, OUTLOOK_HORIZON_DAYS, OUTLOOK_UNLOCK_SAMPLES, dayGap, bedtimeNudge, nightByDay, nightGaps, nightInsights } from "./nightWeightModel";
import type { CompletedWorkout } from "./sessionModel";
import {
  MAX_SUPPLEMENTS, NUTRITION_COUNTERS, SUGGESTED_SUPPLEMENTS, changeCount, intakeByTrend, isLogged, nutritionDay, nutritionSummary,
  saveSupplements, shiftDay, toggleSupplement, weeklyIntake, type NutritionCounter, type NutritionData, type Supplement,
} from "./nutritionModel";
import "./nutrition.css";

type Update = (edit: (previous: NutritionData | undefined) => NutritionData) => void;
const counters: Record<NutritionCounter, { label: string; one: string; hint: string }> = {
  meals: { label: "Meals", one: "meal", hint: "On a plate or in a bowl" },
  snacks: { label: "Snacks", one: "snack", hint: "Eaten from your hand" },
  shakes: { label: "Shakes", one: "shake", hint: "Protein shakes" },
};
const shortDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });
const weekday = (date: string, style: "short" | "narrow" = "short") => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: style });
const dayTitle = (date: string, today: string) => date === today ? "Today" : date === shiftDay(today, -1) ? "Yesterday" : `${weekday(date)} ${shortDate(date)}`;
const one = (value: number | null) => value === null ? "–" : value.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
// Round before choosing the sign so a change such as -0.04 reads "±0.0", not "−0.0".
const kg = (value: number | null) => {
  if (value === null) return "–";
  const rounded = Math.round(value * 10) / 10;
  return `${rounded > 0 ? "+" : rounded < 0 ? "−" : "±"}${Math.abs(rounded).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg`;
};
const counted = (count: number, key: NutritionCounter) => `${count} ${count === 1 ? counters[key].one : counters[key].label.toLowerCase()}`;
const newId = () => typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `supplement-${Date.now()}-${Math.random().toString(36).slice(2)}`;

function SupplementEditor({ supplements, onSave, onClose }: { supplements: Supplement[]; onSave: (next: Supplement[]) => string; onClose: () => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const save = (next: Supplement[]) => { const problem = onSave(next); setError(problem); return !problem; };
  const add = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    const existing = supplements.find((item) => item.name.toLowerCase() === trimmed.toLowerCase());
    if (existing) { setError(`${existing.name} is already on your list.`); return; }
    if (save([...supplements, { id: newId(), name: trimmed }])) setName("");
  };
  const submit = (event: FormEvent) => { event.preventDefault(); add(name); };
  const suggestions = SUGGESTED_SUPPLEMENTS.filter((item) => !supplements.some((saved) => saved.name.toLowerCase() === item.toLowerCase()));
  return <div className="supplement-editor">
    {supplements.length > 0 && <ul>{supplements.map((item) => <li key={item.id}><span>{item.name}</span><button type="button" className="text-action" onClick={() => save(supplements.filter((saved) => saved.id !== item.id))}>Remove</button></li>)}</ul>}
    {suggestions.length > 0 && supplements.length < MAX_SUPPLEMENTS && <div className="supplement-suggestions" aria-label="Suggested supplements">{suggestions.map((item) => <button type="button" key={item} onClick={() => add(item)}>+ {item}</button>)}</div>}
    <form onSubmit={submit}><label>Add your own<input value={name} maxLength={60} onChange={(event) => setName(event.target.value)} placeholder="e.g. Electrolytes" /></label><button className="secondary-action" type="submit" disabled={!name.trim() || supplements.length >= MAX_SUPPLEMENTS}>Add</button></form>
    {error && <p className="nutrition-error" role="alert">{error}</p>}
    <button className="text-action" type="button" onClick={onClose}>Done</button>
  </div>;
}

// "9–15 Dec", or "30 Nov – 6 Dec" across months.
const weekRange = (start: string, end: string) => start.slice(0, 7) === end.slice(0, 7)
  ? new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).formatRange(new Date(`${start}T12:00:00`), new Date(`${end}T12:00:00`))
  : `${shortDate(start)} – ${shortDate(end)}`;

function FoodAndWeight({ nutrition, readings, today }: { nutrition: NutritionData | undefined; readings: Array<{ date: string; value: number }>; today: string }) {
  const weeks = useMemo(() => weeklyIntake(nutrition, readings, today), [nutrition, readings, today]);
  const groups = intakeByTrend(weeks);
  const shown = weeks.filter((week) => week.loggedDays || week.weight !== null);
  const trendLabel = { gaining: "Weeks you gained", steady: "Weeks you held steady", losing: "Weeks you lost" };
  return <section className="nutrition-panel food-weight" aria-labelledby="food-weight-title">
    <div className="nutrition-panel-heading"><h3 id="food-weight-title">Food and weight</h3><span>Rolling 7-day weeks</span></div>
    {groups.length > 0
      ? <div className="intake-trends">{groups.map((group) => <article key={group.trend} data-trend={group.trend}><span>{trendLabel[group.trend]}</span><strong>{one(group.meals)} meals · {one(group.snacks)} snacks · {one(group.shakes)} shakes</strong><p>a day, across {group.weeks} weeks</p></article>)}</div>
      : <p className="nutrition-hint">Once there are two comparable weeks, this shows what a typical day looked like in weeks you gained, held steady or lost. A week counts when it has at least 4 logged days and 3 weigh-ins, plus 3 weigh-ins the week before.</p>}
    {shown.length > 0 && <div className="food-weight-table" role="table" aria-label="Weekly food and weight">
      <div role="row" className="food-weight-row head"><span role="columnheader">Week</span><span role="columnheader">Days</span><span role="columnheader">Meals</span><span role="columnheader">Snacks</span><span role="columnheader">Shakes</span><span role="columnheader">Weight</span></div>
      {shown.map((week) => <div role="row" className="food-weight-row" key={week.end} data-trend={week.trend ?? undefined}>
        <span role="cell">{weekRange(week.start, week.end)}</span><span role="cell">{week.loggedDays}/7</span>
        <span role="cell">{one(week.meals)}</span><span role="cell">{one(week.snacks)}</span><span role="cell">{one(week.shakes)}</span>
        <span role="cell">{week.change !== null ? kg(week.change) : "–"}</span>
      </div>)}
    </div>}
    <p className="nutrition-footnote">Averages use logged days only. Weight change compares each week&apos;s average with the week before; within ±0.2 kg counts as steady.</p>
  </section>;
}

const weightText = (value: number) => `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })} kg`;
const level = (difference: number) => difference >= ABOVE_USUAL_KG ? "above" : difference <= -ABOVE_USUAL_KG ? "below" : "usual";
const twoDp = (value: number) => value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function NightWeight({ body, readings, date, today }: { body: BodyProgressData | undefined; readings: Array<{ date: string; value: number }>; date: string; today: string }) {
  const nights = useMemo(() => body?.nightWeighIns ?? [], [body?.nightWeighIns]);
  const saved = nightByDay(nights).get(date);
  const [value, setValue] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const gaps = useMemo(() => nightGaps(readings, nights), [readings, nights]);
  const insights = useMemo(() => nightInsights(readings, nights, today), [readings, nights, today]);
  const day = dayGap(gaps, date);
  const recent = Array.from({ length: 7 }, (_, index) => shiftDay(date, index - 6));
  const nudge = date === today && bedtimeNudge(nights, today);
  async function change(edit: (data: BodyProgressData) => BodyProgressData) {
    setBusy(true); setError("");
    try { await saveBodyProgress(parseBodyProgress(edit(await exportBodyProgress()))); return true; }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Bedtime weight could not be saved."); return false; }
    finally { setBusy(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    try { checkEntryDate(date); } catch (reason) { setError(reason instanceof Error ? reason.message : "Choose a valid day."); return; }
    const record: WeighIn = { id: saved?.id ?? crypto.randomUUID(), date, kg: parseBodyNumber(value), note: saved?.note ?? "", updatedAt: new Date().toISOString() };
    if (await change((data) => ({ ...data, nightWeighIns: [...data.nightWeighIns.filter((item) => item.id !== record.id), record] }))) { setEditing(false); setValue(""); }
  }
  async function remove(item: WeighIn) {
    await change((data) => ({ ...data, nightWeighIns: data.nightWeighIns.filter((entry) => entry.id !== item.id), deletions: [...data.deletions.filter((entry) => entry.id !== item.id || entry.kind !== "night"), { id: item.id, kind: "night", deletedAt: new Date().toISOString() }] }));
  }
  const { fit } = insights;
  return <section className="nutrition-panel night-weight" aria-labelledby="night-weight-title" data-nudge={nudge || undefined}>
    <div className="nutrition-panel-heading"><h3 id="night-weight-title">Bedtime weight</h3><span>{date === today ? "Tonight" : dayTitle(date, today)}</span></div>
    {nudge && <p className="night-nudge" role="status">Before bed, step on the scale. It shows roughly how much you took in today.</p>}
    {saved && !editing
      ? <div className="night-saved"><strong>{weightText(saved.kg)}</strong><button type="button" className="text-action" disabled={busy} onClick={() => { setValue(String(saved.kg)); setEditing(true); }}>Edit</button><button type="button" className="text-action" disabled={busy} onClick={() => void remove(saved)}>Remove</button></div>
      : <form className="night-form" onSubmit={(event) => void submit(event)}><label>Weight (kg)<input type="text" inputMode="decimal" value={value} placeholder="e.g. 68.4" required onChange={(event) => setValue(event.target.value)} /></label><button className="secondary-action" type="submit" disabled={busy || !value.trim()}>{busy ? "Saving..." : "Save"}</button>{editing && <button type="button" className="text-action" disabled={busy} onClick={() => setEditing(false)}>Cancel</button>}</form>}
    {error && <p className="nutrition-error" role="alert">{error}</p>}
    {insights.nights === 0 && <p className="nutrition-hint">Weigh in right before bed, after the bathroom, in similar clothes. Insights unlock once there are a few nights to compare.</p>}
    {insights.nights > 0 && !insights.gapsUnlocked && <p className="nutrition-hint">Daily gap unlocks after {GAP_UNLOCK_DAYS} nights that also have a morning weight: {insights.paired} of {GAP_UNLOCK_DAYS} so far.</p>}
    {insights.gapsUnlocked && <div className="night-gap">
      {day.gap
        ? <p><strong>{kg(day.gap.gap)}</strong> since the morning{day.usual !== null && <> · usual {kg(day.usual)}</>}{day.difference !== null && <><br /><span data-level={level(day.difference)}>{Math.abs(day.difference) < ABOVE_USUAL_KG ? "About your usual day" : `${one(Math.abs(day.difference))} kg ${day.difference > 0 ? "above" : "below"} usual`}</span></>}{day.streak >= 2 && <> · {day.streak} days in a row above usual</>}</p>
        : <p className="nutrition-hint">{date === today ? "Weigh in before bed to see today's gap." : "No gap for this day. It needs a morning weight and a bedtime weight."}</p>}
      {day.gap?.overnight != null && <p className="nutrition-hint">Down {one(day.gap.overnight)} kg by the next morning.</p>}
      <div className="night-strip" aria-label="Daily gap in kg, last 7 days">{recent.map((item) => { const entry = dayGap(gaps, item); return <span key={item} aria-current={item === date ? "date" : undefined} data-level={entry.difference === null ? undefined : level(entry.difference)}><small>{weekday(item, "narrow")}</small>{entry.gap ? kg(entry.gap.gap).replace(" kg", "") : "–"}</span>; })}</div>
      <p className="night-strip-legend" aria-hidden="true">Daily gap, kg · coloured when above or below your usual</p>
    </div>}
    {insights.gapsUnlocked && <div className="night-outlook">
      <h4>Two-week outlook</h4>
      {!fit && <p className="nutrition-hint">Unlocks after {OUTLOOK_UNLOCK_SAMPLES} comparable days: {insights.outlookSamples} so far. A day counts once its week has 4 gaps and there are morning weights for the {OUTLOOK_HORIZON_DAYS} days after it.</p>}
      {fit && !fit.linked && <p className="nutrition-hint">No clear link yet between your bedtime gap and your weight trend (r {twoDp(fit.r)} over {fit.samples} days). It keeps checking as data comes in.</p>}
      {fit?.linked && (insights.predicted !== null && insights.currentMeanGap !== null
        ? <p>This week&apos;s average gap of <strong>{kg(insights.currentMeanGap)}</strong> points to about <strong>{kg(insights.predicted)}</strong> (±{one(fit.residual)}) over the next two weeks.</p>
        : <p className="nutrition-hint">Log at least 4 bedtime weights this week to get an outlook.</p>)}
      {fit?.linked && <p className="nutrition-footnote">So far your gap has tracked your trend (r {twoDp(fit.r)}, {fit.samples} days): every extra 0.5 kg of average gap came with about {kg(fit.slope * 0.5)} two weeks later.</p>}
    </div>}
  </section>;
}

export function Nutrition({ nutrition, sessions, body, onChange }: { nutrition: NutritionData | undefined; sessions: CompletedWorkout[]; body: BodyProgressData | undefined; onChange: Update }) {
  const [today, setToday] = useState(localDay);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  // The app can stay open overnight; move "today" forward when it returns.
  useEffect(() => {
    const refresh = () => { if (!document.hidden) setToday(localDay()); };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, []);
  const date = selected && selected < today ? selected : today;
  const day = nutritionDay(nutrition, date);
  const supplements = nutrition?.settings.supplements ?? [];
  const readings = useMemo(() => combineWeightReadings(sessions, body?.weighIns ?? []), [sessions, body?.weighIns]);
  const summary = nutritionSummary(nutrition, today);
  const recent = Array.from({ length: 7 }, (_, index) => shiftDay(today, index - 6));
  const update = (edit: (previous: NutritionData | undefined) => NutritionData) => {
    try { onChange(edit); setError(""); return ""; } catch (reason) { const message = reason instanceof Error ? reason.message : "Food log could not be saved."; setError(message); return message; }
  };
  const goTo = (next: string) => setSelected(next >= today ? null : next);
  return <section className="nutrition" aria-labelledby="nutrition-title">
    <div className="section-heading"><div><h2 id="nutrition-title">Food</h2></div></div>
    <div className="nutrition-day-nav">
      <button type="button" aria-label="Previous day" onClick={() => goTo(shiftDay(date, -1))}>‹</button>
      <div><strong>{dayTitle(date, today)}</strong><span>{isLogged(day) ? "Logged" : "Nothing logged yet"}</span></div>
      <button type="button" aria-label="Next day" disabled={date >= today} onClick={() => goTo(shiftDay(date, 1))}>›</button>
    </div>
    <div className="nutrition-counters">{NUTRITION_COUNTERS.map((key) => {
      const count = day?.[key] ?? 0;
      return <article className="nutrition-counter" key={key} data-counter={key}>
        <div><h3>{counters[key].label}</h3><p>{counters[key].hint}</p></div>
        <strong aria-live="polite" aria-label={counted(count, key)}>{count}</strong>
        <div className="nutrition-counter-actions">
          <button type="button" className="counter-minus" aria-label={`Remove a ${counters[key].one}`} disabled={count === 0} onClick={() => update((previous) => changeCount(previous, date, key, -1))}>−</button>
          <button type="button" className="counter-plus" aria-label={`Add a ${counters[key].one}`} onClick={() => update((previous) => changeCount(previous, date, key, 1))}>+</button>
        </div>
      </article>;
    })}</div>
    <details className="nutrition-rules"><summary>What counts as a meal or a snack?</summary>
      <p><b>Plate or bowl = meal. In your hand = snack.</b> A banana or an oats bar at work is a snack. Two bars and a yoghurt can be two snacks or one meal; pick one and stay consistent. Being consistent matters more than being exact.</p>
      <p>Forgot to tap? Fill in the day later, or go back to a previous day with the arrows.</p>
    </details>
    {error && <p className="nutrition-error" role="alert">{error}</p>}
    <div className="nutrition-columns"><div>
    <section className="nutrition-panel" aria-labelledby="supplements-title">
      <div className="nutrition-panel-heading"><h3 id="supplements-title">Supplements</h3>{!editing && <button className="text-action" type="button" onClick={() => setEditing(true)}>{supplements.length ? "Edit list" : "Set up"}</button>}</div>
      {editing ? <SupplementEditor supplements={supplements} onSave={(next) => update((previous) => saveSupplements(previous, next))} onClose={() => setEditing(false)} />
        : supplements.length ? <div className="supplement-checklist">{supplements.map((item) => {
          const taken = day?.supplements.includes(item.id) ?? false;
          return <button type="button" key={item.id} aria-pressed={taken} onClick={() => update((previous) => toggleSupplement(previous, date, item.id))}><span aria-hidden="true">{taken ? "✓" : ""}</span>{item.name}</button>;
        })}</div>
          : <p className="nutrition-hint">Add the supplements you take once, then tick them off each day.</p>}
    </section>
    <section className="nutrition-panel" aria-labelledby="nutrition-week-title">
      <div className="nutrition-panel-heading"><h3 id="nutrition-week-title">Last 7 days</h3><span>{summary.loggedDays} of 7 days logged</span></div>
      <div className="nutrition-week">{recent.map((item) => {
        const entry = nutritionDay(nutrition, item);
        return <button type="button" key={item} aria-current={item === date ? "date" : undefined} aria-label={`${dayTitle(item, today)}: ${isLogged(entry) ? NUTRITION_COUNTERS.map((key) => counted(entry[key], key)).join(", ") : "not logged"}`} onClick={() => goTo(item)} data-logged={isLogged(entry)}>
          <span>{weekday(item, "narrow")}</span>
          <strong>{isLogged(entry) ? entry.meals : "–"}</strong>
          <small aria-hidden="true">{isLogged(entry) ? `${entry.snacks} · ${entry.shakes}` : ""}</small>
        </button>;
      })}</div>
      <p className="nutrition-week-legend" aria-hidden="true">Meals, with snacks · shakes below</p>
      {summary.loggedDays > 0 && <p className="nutrition-averages">On logged days: <b>{one(summary.meals)}</b> meals, <b>{one(summary.snacks)}</b> snacks, <b>{one(summary.shakes)}</b> shakes{summary.supplementRate !== null && <>, <b>{Math.round(summary.supplementRate * 100)}%</b> of supplements</>}.</p>}
    </section>
    </div><div>
    <NightWeight key={date} body={body} readings={readings} date={date} today={today} />
    <FoodAndWeight nutrition={nutrition} readings={readings} today={today} />
    </div></div>
  </section>;
}
