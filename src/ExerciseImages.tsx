import { createContext, useContext, useState } from "react";
import { demoCreator, exerciseImageSources } from "./exerciseLibrary";

export const PlanImageViewer = createContext<((image: { src: string; alt: string }) => void) | undefined>(undefined);

function Credit({ creator }: { creator: string }) {
  if (creator === "Rolling Strength") return <small className="pose-credit">3D illustration · Rolling Strength</small>;
  const yourMove = creator === "Your Move";
  const text = yourMove ? "Exercise video by Your Move" : creator === "Open Exercise Illustrations"
    ? "AI illustration · Open Exercise Illustrations" : `Video stills · ${creator} · CC BY-SA 4.0`;
  const href = yourMove ? "https://ymove.app/exercise-api" : "https://github.com/Fingolfin7/chest-priority-ppl/blob/main/docs/exercise-media.md";
  return <a className="pose-credit" href={href} target="_blank" rel="noreferrer">{text}</a>;
}

export function ExerciseImages({ slug, label, onOpen }: { slug: string; label: string; onOpen?: (image: { src: string; alt: string }) => void }) {
  const [failed, setFailed] = useState<string[]>([]);
  const sources = exerciseImageSources(slug);
  const viewer = useContext(PlanImageViewer);
  onOpen ??= viewer;
  const creator = demoCreator(slug);
  const supplemental = creator !== "Free Exercise DB";
  return <><div className={supplemental ? "poses supplemental" : "poses"}>{sources.map((src, index) => {
    const alt = `${label}: ${index ? "second" : "first"} position`;
    return <span className="exercise-pose" key={src}>{index > 0 && <span className="pose-arrow" aria-hidden="true">→</span>}{failed.includes(src) ? <span className="exercise-image-unavailable">Image unavailable. Connect to load it, then reopen the exercise.</span> : onOpen ? <button className="image-button" type="button" onClick={() => onOpen({ src, alt })} aria-label={`Enlarge ${alt}`}><img src={src} alt={alt} crossOrigin="anonymous" loading="lazy" onError={() => setFailed((previous) => [...previous, src])} /></button> : <img src={src} alt={alt} crossOrigin="anonymous" loading="lazy" onError={() => setFailed((previous) => [...previous, src])} />}</span>;
  })}</div>{supplemental && <Credit creator={creator} />}</>;
}
