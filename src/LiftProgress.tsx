import { useMemo, useRef, useState } from "react";
import type { HistoryMap } from "./historyMigration";
import type { TrainingPhase } from "./planModel";
import { activeLiftGoals, liftGoalProgress, type LiftGoalsData } from "./liftGoalModel";
import { LiftGoals } from "./LiftGoals";
import { LinePlot, shortDate, type PlotMarker } from "./LinePlot";
import { liftOverviews, liftPoints, setsSummary, type LiftPoint } from "./progressModel";
import "./liftProgress.css";

type Unit = "kg" | "volume" | "reps";
const number = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 2 });
const thisYear = (date: string) => new Date(date).getFullYear() === new Date().getFullYear();
const longDate = (date: string) => new Date(date).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", ...(thisYear(date) ? {} : { year: "numeric" }) });

function change(point: LiftPoint, first: LiftPoint, unit: Unit) {
  if (point === first) return "";
  const delta = point.value - first.value;
  const suffix = unit === "reps" ? ` rep${Math.abs(delta) === 1 ? "" : "s"}` : " kg";
  return delta ? `${delta > 0 ? "+" : "−"}${number(Math.abs(delta))}${suffix} since ${shortDate(first.date)}` : `no change since ${shortDate(first.date)}`;
}

function Sparkline({ points }: { points: LiftPoint[] }) {
  const values = points.map((point) => point.value), low = Math.min(...values), high = Math.max(...values);
  // Small wobbles stay small: the full height is worth at least 8% of the load.
  const span = Math.max(high - low, high * .08), middle = (high + low) / 2;
  const at = (value: number, index: number) => `${points.length > 1 ? 2 + index / (points.length - 1) * 64 : 34},${(11 - (value - middle) / span * 16).toFixed(1)}`;
  return <svg className="lift-spark" width="68" height="22" viewBox="0 0 68 22" aria-hidden="true">
    {points.length > 1 ? <polyline points={values.map(at).join(" ")} /> : points.length === 1 && <circle cx="34" cy="11" r="2" />}
  </svg>;
}

export function LiftProgress({ history, liftGoals, phase, selected, onSelect, onGoalsChange }: {
  history: HistoryMap; liftGoals?: LiftGoalsData; phase: TrainingPhase; selected: string; onSelect: (exercise: string) => void; onGoalsChange: (data: LiftGoalsData) => void;
}) {
  const [metric, setMetric] = useState<"load" | "volume">("load");
  const [reading, setReading] = useState<{ lift: string; id: string } | null>(null);
  const card = useRef<HTMLElement>(null);
  const lifts = useMemo(() => liftOverviews(history), [history]);
  const current = lifts.find((lift) => lift.name === selected) ?? lifts[0];
  const name = current?.name ?? "";
  const unit: Unit = !current?.loaded ? "reps" : metric === "volume" ? "volume" : "kg";
  const points = !current ? [] : unit === "volume" ? liftPoints(history[name], "volume") : current.points;
  const point = points.find((item) => reading?.lift === name && item.id === reading.id) ?? points.at(-1);
  // Stars mark only the steps and goals you set; the line shows the next one.
  const goals = unit === "kg" ? (liftGoals?.goals ?? []).filter((goal) => !goal.deleted && goal.exercise === name).map((goal) => liftGoalProgress(goal, history)) : [];
  const markers: PlotMarker[] = goals.flatMap((progress) => progress.marks.filter((mark) => mark.reachedOn).map((mark) => ({ date: mark.reachedOn!, label: `${mark.load} × ${mark.reps}` })));
  const next = goals.find((progress) => !progress.reached)?.next;
  const goalTags = new Map(activeLiftGoals(liftGoals, history).map((goal) => [goal.exercise, `Goal ${goal.load} × ${goal.reps}`]));
  const result = (item: LiftPoint) => `${unit === "volume" ? `${number(item.value)} kg · ` : ""}${setsSummary(item.sets)}`;

  function choose(lift: string) {
    onSelect(lift);
    card.current?.scrollIntoView({ block: "nearest" });
  }

  return <div className="lift-analysis">
    <div className="lift-main">
    <article className="chart-card lift-chart" ref={card}>
      {!current || !point ? <div className="empty-chart"><strong>No lifts logged yet</strong><span>Finish a workout and its lifts show up here.</span></div> : <>
        <div className="lift-chart-heading">
          <div className="lift-picker"><h3>{name}</h3><svg width="10" height="6" viewBox="0 0 10 6" aria-hidden="true"><path d="M0 0h10L5 6z" /></svg>
            <select aria-label="Choose a lift to chart" value={name} onChange={(event) => onSelect(event.target.value)}>{lifts.map((lift) => <option key={lift.name} value={lift.name}>{lift.name}</option>)}</select></div>
          {current.loaded ? <div className="lift-metric" role="group" aria-label="Lift chart measure">
            <button type="button" aria-pressed={metric === "load"} onClick={() => setMetric("load")}>Weight</button>
            <button type="button" aria-pressed={metric === "volume"} onClick={() => setMetric("volume")}>Volume</button>
          </div> : <span className="lift-chart-unit">Most reps in a set</span>}
        </div>
        <LinePlot points={points} selected={point} onSelect={(item) => setReading({ lift: name, id: item.id })} markers={markers}
          label={`${unit === "kg" ? "Heaviest set" : unit === "volume" ? "Training volume" : "Most reps in a set"} by session for ${name}`}
          describe={(item) => `${longDate(item.date)}, ${result(item)}`}
          target={next ? { value: next.load, label: `${next.final ? "Goal" : "Next step"} · ${next.load} × ${next.reps}` } : undefined} />
        <p className="lift-readout"><strong>{longDate(point.date)} · {result(point)}</strong>{change(point, points[0], unit) && <> · {change(point, points[0], unit)}</>}</p>
      </>}
    </article>
    <LiftGoals data={liftGoals} history={history} phase={phase} selected={name} onChange={onGoalsChange} onSelectLift={onSelect} />
    </div>
    {lifts.length > 0 && <section className="lift-list" aria-labelledby="lift-list-title">
      <h3 id="lift-list-title">All lifts · best set</h3>
      <ul>{lifts.map((lift) => <li key={lift.name}><button type="button" aria-current={lift.name === name ? "true" : undefined} onClick={() => choose(lift.name)}>
        <span>{lift.name}{goalTags.has(lift.name) && <small>{goalTags.get(lift.name)}</small>}</span>
        <Sparkline points={lift.points} />
        <b>{setsSummary([lift.best])}</b>
      </button></li>)}</ul>
    </section>}
  </div>;
}
