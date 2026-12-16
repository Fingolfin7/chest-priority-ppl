import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { chartScale } from "./progressModel";
import "./linePlot.css";

export type PlotPoint = { id: string; date: string; value: number };
export type PlotMarker = { date: string; label: string };
const thisYear = (date: string) => new Date(date).getFullYear() === new Date().getFullYear();
export const shortDate = (date: string) => new Date(date).toLocaleDateString(undefined, { day: "numeric", month: "short", ...(thisYear(date) ? {} : { year: "2-digit" }) });

// One compact line: drag or use the arrow keys to read a point. Markers star the points
// at those dates, a target draws a dashed line the scale always includes, and `raw`
// draws the single readings faintly behind an averaged line.
export function LinePlot<P extends PlotPoint>({ points, selected, onSelect, label, describe, markers, target, raw }: {
  points: P[]; selected: P; onSelect: (point: P) => void; label: string; describe: (point: P) => string; markers: PlotMarker[]; target?: { value: number; label: string }; raw?: number[];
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
  const { min, max, ticks } = chartScale([...points.map((point) => point.value), ...(raw ?? []), ...(target ? [target.value] : [])], target ? 3 : 1.5);
  const tickLabels = ticks.map((tick) => tick.toLocaleString(undefined, { maximumFractionDigits: 2, notation: tick >= 10_000 ? "compact" : "standard" }));
  const top = 10, bottom = width > 560 ? 190 : 130, height = bottom + 24;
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

  return <div className="line-plot" ref={container}>
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="slider" tabIndex={0} aria-label={label} aria-valuemin={1} aria-valuemax={points.length} aria-valuenow={index + 1} aria-valuetext={describe(selected)}
      onPointerDown={pick} onPointerMove={pick} onKeyDown={step}>
      {ticks.map((tick, item) => <g className="line-plot-grid" key={tick}><line x1={grid} x2={width} y1={y(tick)} y2={y(tick)} /><text x={grid - 10} y={y(tick) + 4} textAnchor="end">{tickLabels[item]}</text></g>)}
      {start === end ? <text x={(left + right) / 2} y={height - 4} textAnchor="middle">{shortDate(points[0].date)}</text> : <>
        <text x={left - 4} y={height - 4}>{shortDate(points[0].date)}</text>
        {end - start > 4 * 86_400_000 && <text x={(left + right) / 2} y={height - 4} textAnchor="middle">{shortDate(middle)}</text>}
        <text x={width} y={height - 4} textAnchor="end">{shortDate(points.at(-1)!.date)}</text>
      </>}
      {target && <g className="line-plot-target"><line x1={grid} x2={width} y1={y(target.value)} y2={y(target.value)} /><text x={left} y={y(target.value) + (y(target.value) < top + 12 ? 14 : -6)}>{target.label}</text></g>}
      {raw && <polyline className="raw" points={points.map((point, item) => `${x(point.date)},${y(raw[item])}`).join(" ")} />}
      <polyline points={points.map((point) => `${x(point.date)},${y(point.value)}`).join(" ")} />
      {!dense && points.map((point) => <circle key={point.id} cx={x(point.date)} cy={y(point.value)} r="3" />)}
      <circle className="selected" cx={x(selected.date)} cy={y(selected.value)} r="5" />
      {stars.map(({ point, text }) => { const at = x(point.date), edge = at > right - 40 ? "end" : at < left + 40 ? "start" : "middle"; return <g className="line-plot-star" key={point.id} transform={`translate(${at} ${y(point.value)})`}>
        <path d="M0 -9l2.6 5.4 5.9.7-4.4 4 1.2 5.8-5.3-3-5.3 3 1.2-5.8-4.4-4 5.9-.7z" />
        <text x={edge === "end" ? 8 : edge === "start" ? -8 : 0} y={y(point.value) > bottom - 24 ? -13 : 21} textAnchor={edge}>{text} ✓</text>
      </g>; })}
    </svg>
  </div>;
}
