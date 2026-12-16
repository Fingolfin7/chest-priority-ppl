import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { HistoryMap } from "./historyMigration";
import type { TrainingPhase } from "./planModel";
import { activeLiftGoals, liftGoalProgress, type LiftGoalsData } from "./liftGoalModel";
import { LiftGoals } from "./LiftGoals";
import { chartScale, liftOverviews, liftPoints, setsSummary, type LiftPoint } from "./progressModel";
import "./liftProgress.css";

type Unit = "kg" | "volume" | "reps";
type Marker = { date: string; label: string };
const number = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 2 });
const thisYear = (date: string) => new Date(date).getFullYear() === new Date().getFullYear();
const shortDate = (date: string) => new Date(date).toLocaleDateString(undefined, { day: "numeric", month: "short", ...(thisYear(date) ? {} : { year: "2-digit" }) });
const longDate = (date: string) => new Date(date).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", ...(thisYear(date) ? {} : { year: "numeric" }) });

function change(point: LiftPoint, first: LiftPoint, unit: Unit) {
  if (point === first) return "";
  const delta = point.value - first.value;
  const suffix = unit === "reps" ? ` rep${Math.abs(delta) === 1 ? "" : "s"}` : " kg";
  return delta ? `${delta > 0 ? "+" : "−"}${number(Math.abs(delta))}${suffix} since ${shortDate(first.date)}` : `no change since ${shortDate(first.date)}`;
}

function LiftPlot({ points, selected, onSelect, label, describe, markers, target }: {
  points: LiftPoint[]; selected: LiftPoint; onSelect: (point: LiftPoint) => void; label: string; describe: (point: LiftPoint) => string; markers: Marker[]; target?: { value: number; label: string };
}) {
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(340);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(220, Math.round(entry.contentRect.width))));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const { min, max, ticks } = chartScale([...points.map((point) => point.value), ...(target ? [target.value] : [])], 1.5);
  const tickLabels = ticks.map((tick) => tick.toLocaleString(undefined, { maximumFractionDigits: 2, notation: tick >= 10_000 ? "compact" : "standard" }));
  const top = 10, bottom = width > 560 ? 190 : 120, height = bottom + 24;
  const grid = Math.max(...tickLabels.map((text) => text.length)) * 7 + 10;
  // Inset so the emphasised first and last points are never clipped.
  const left = grid + 8, right = width - 8;
  const start = Date.parse(points[0].date), end = Date.parse(points.at(-1)!.date);
  const x = (date: string) => start === end ? (left + right) / 2 : left + (Date.parse(date) - start) / (end - start) * (right - left);
  const y = (value: number) => bottom - (value - min) / (max - min) * (bottom - top);
  const middle = new Date((start + end) / 2).toISOString();
  const dense = (right - left) / points.length < 12;
  const index = points.indexOf(selected);
  const stars = points.flatMap((point) => {
    const labels = markers.filter((marker) => marker.date === point.date).map((marker) => marker.label);
    return labels.length ? [{ point, text: labels.join(" · ") }] : [];
  });

  function pick(event: PointerEvent<SVGSVGElement>) {
    const at = event.clientX - event.currentTarget.getBoundingClientRect().left;
    onSelect(points.reduce((near, point) => Math.abs(x(point.date) - at) < Math.abs(x(near.date) - at) ? point : near));
  }
  function step(event: KeyboardEvent) {
    const next = { ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1, ArrowUp: index + 1, Home: 0, End: points.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    if (points[next]) onSelect(points[next]);
  }

  return <div className="lift-plot" ref={container}>
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="slider" tabIndex={0} aria-label={label} aria-valuemin={1} aria-valuemax={points.length} aria-valuenow={index + 1} aria-valuetext={describe(selected)}
      onPointerDown={pick} onPointerMove={pick} onKeyDown={step}>
      {ticks.map((tick, item) => <g className="lift-plot-grid" key={tick}><line x1={grid} x2={width} y1={y(tick)} y2={y(tick)} /><text x={grid - 10} y={y(tick) + 4} textAnchor="end">{tickLabels[item]}</text></g>)}
      {start === end ? <text x={(left + right) / 2} y={height - 4} textAnchor="middle">{shortDate(points[0].date)}</text> : <>
        <text x={left - 4} y={height - 4}>{shortDate(points[0].date)}</text>
        {end - start > 4 * 86_400_000 && <text x={(left + right) / 2} y={height - 4} textAnchor="middle">{shortDate(middle)}</text>}
        <text x={width} y={height - 4} textAnchor="end">{shortDate(points.at(-1)!.date)}</text>
      </>}
      {target && <g className="lift-plot-target"><line x1={grid} x2={width} y1={y(target.value)} y2={y(target.value)} /><text x={left} y={y(target.value) + (y(target.value) < top + 12 ? 14 : -6)}>{target.label}</text></g>}
      <polyline points={points.map((point) => `${x(point.date)},${y(point.value)}`).join(" ")} />
      {!dense && points.map((point) => <circle key={point.id} cx={x(point.date)} cy={y(point.value)} r="3" />)}
      {stars.map(({ point, text }) => { const at = x(point.date), edge = at > right - 40 ? "end" : at < left + 40 ? "start" : "middle"; return <g className="lift-plot-star" key={point.id} transform={`translate(${at} ${y(point.value)})`}>
        <path d="M0 -9l2.6 5.4 5.9.7-4.4 4 1.2 5.8-5.3-3-5.3 3 1.2-5.8-4.4-4 5.9-.7z" />
        <text x={edge === "end" ? 8 : edge === "start" ? -8 : 0} y={y(point.value) > bottom - 24 ? -13 : 21} textAnchor={edge}>{text} ✓</text>
      </g>; })}
      <circle className="selected" cx={x(selected.date)} cy={y(selected.value)} r="5" />
    </svg>
  </div>;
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
  const markers = goals.flatMap((progress) => progress.marks.filter((mark) => mark.reachedOn).map((mark) => ({ date: mark.reachedOn!, label: `${mark.load} × ${mark.reps}` })));
  const next = goals.find((progress) => !progress.reached)?.next;
  const goalTags = new Map(activeLiftGoals(liftGoals, history).map((goal) => [goal.exercise, `Goal ${goal.load} × ${goal.reps}`]));
  const result = (item: LiftPoint) => `${unit === "volume" ? `${number(item.value)} kg · ` : ""}${setsSummary(item.sets)}`;

  function choose(lift: string) {
    onSelect(lift);
    card.current?.scrollIntoView({ block: "nearest" });
  }

  return <div className="lift-analysis">
    <article className="chart-card lift-chart" ref={card}>
      {!current || !point ? <div className="empty-chart"><strong>No recorded lifts yet.</strong><span>Finish a workout to begin the record.</span></div> : <>
        <div className="lift-chart-heading">
          <div className="lift-picker"><h3>{name}</h3><svg width="10" height="6" viewBox="0 0 10 6" aria-hidden="true"><path d="M0 0h10L5 6z" /></svg>
            <select aria-label="Choose a lift to chart" value={name} onChange={(event) => onSelect(event.target.value)}>{lifts.map((lift) => <option key={lift.name} value={lift.name}>{lift.name}</option>)}</select></div>
          {current.loaded ? <div className="lift-metric" role="group" aria-label="Lift chart measure">
            <button type="button" aria-pressed={metric === "load"} onClick={() => setMetric("load")}>Weight</button>
            <button type="button" aria-pressed={metric === "volume"} onClick={() => setMetric("volume")}>Volume</button>
          </div> : <span className="lift-chart-unit">Most reps in a set</span>}
        </div>
        <LiftPlot points={points} selected={point} onSelect={(item) => setReading({ lift: name, id: item.id })} markers={markers}
          label={`${unit === "kg" ? "Heaviest set" : unit === "volume" ? "Training volume" : "Most reps in a set"} by session for ${name}`}
          describe={(item) => `${longDate(item.date)}, ${result(item)}`}
          target={next ? { value: next.load, label: `${next.final ? "Goal" : "Next step"} · ${next.load} × ${next.reps}` } : undefined} />
        <p className="lift-readout"><strong>{longDate(point.date)} · {result(point)}</strong>{change(point, points[0], unit) && <> · {change(point, points[0], unit)}</>}</p>
      </>}
    </article>
    {lifts.length > 0 && <section className="lift-list" aria-labelledby="lift-list-title">
      <h3 id="lift-list-title">All lifts · best set</h3>
      <ul>{lifts.map((lift) => <li key={lift.name}><button type="button" aria-current={lift.name === name ? "true" : undefined} onClick={() => choose(lift.name)}>
        <span>{lift.name}{goalTags.has(lift.name) && <small>{goalTags.get(lift.name)}</small>}</span>
        <Sparkline points={lift.points} />
        <b>{setsSummary([lift.best])}</b>
      </button></li>)}</ul>
    </section>}
    <LiftGoals data={liftGoals} history={history} phase={phase} selected={name} onChange={onGoalsChange} onSelectLift={onSelect} />
  </div>;
}
