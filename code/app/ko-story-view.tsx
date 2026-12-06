"use client";

// "Start here" story dialog (server edition). Numbers and wording come from ko-story.js, which the
// standalone edition shares through a synced copy. One row of steps, test patients to the rate;
// the clickable steps and the two lines under the row open the view that holds the detail.
import { useEffect, useMemo } from "react";
import { buildStoryModel, STORY_LABELS as L, storyText } from "./ko-story.js";

type Props = {
  objectName: string;
  paths: string[];
  read: (path: string) => string | undefined;
  onClose: () => void;
  onOpenCases: () => void;
  onOpenRules: () => void;
  onOpenExclusions: (() => void) | null;
  onOpenRun: (() => void) | null;
};
type Step = { key: string; number: string; label: string; name: string; note: string | null; open: "cases" | "exclusions" | "rules" | null; openLabel: string | null };

export function KoStoryView({ objectName, paths, read, onClose, onOpenCases, onOpenRules, onOpenExclusions, onOpenRun }: Props) {
  useEffect(() => { const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); }; document.addEventListener("keydown", close); return () => document.removeEventListener("keydown", close); }, [onClose]);
  const text = useMemo(() => storyText(buildStoryModel(paths, read)), [paths, read]);
  if (!text) return null;
  const handlers = { cases: onOpenCases, exclusions: onOpenExclusions, rules: onOpenRules };
  const steps = text.steps as Step[];
  return <div className="koOverviewBackdrop" role="presentation"><section className="koOverviewDialog storyDialog" role="dialog" aria-modal="true" aria-labelledby="ko-story-view-title">
    <header><div><span>{L.dialogKicker}</span><h2 id="ko-story-view-title">{objectName}</h2></div><button type="button" onClick={onClose} aria-label={L.close}>×</button></header>
    <div className="storyBody">
      {text.question && <p className="storyQuestion">{text.question}</p>}
      <ol className="storySteps" aria-label={L.steps}>{steps.map((step) => {
        const open = step.open ? handlers[step.open] : null;
        const face = <><strong>{step.number}</strong>{step.label && <span>{step.label}</span>}</>;
        return <li key={step.key} className={`storyStep storyStep-${step.key}`}>
          {open ? <button type="button" className="storyStepCard" onClick={open} aria-label={`${step.name}. ${step.openLabel}`}>{face}</button> : <div className="storyStepCard">{face}</div>}
          {step.note && <small className="storyNote">{step.note}</small>}
        </li>;
      })}</ol>
      {text.rules && <p className="storyLine"><button type="button" className="storyLink" onClick={onOpenRules}>{text.rules}</button></p>}
      {text.run && <p className="storyLine">{text.run.text}{text.run.link && onOpenRun && <> <button type="button" className="storyLink" onClick={onOpenRun}>{text.run.link}</button></>}</p>}
      {text.caution && <p className="storyCaution">{text.caution}</p>}
    </div>
  </section></div>;
}
