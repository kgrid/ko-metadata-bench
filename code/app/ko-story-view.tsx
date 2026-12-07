"use client";

// "Start here" story dialog (server edition). Numbers and wording come from ko-story.js, which the
// standalone edition shares through a synced copy. The fraction (77 over 110 = 70%) and the result bar
// (ko-result-bar.tsx); without the bar's counts, the row of steps. The rules line opens "What's in the box";
// under it, the KO's run line. 7, 28, 77, 33 and 110 open the list of test patients in that group, over the story; the source link opens
// the Measure's own rationale. Closing either returns to the story.
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { buildStoryModel, resultBar, STORY_LABELS as L, storyList, storyText } from "./ko-story.js";
import { storyRun } from "./fhir-case-explorer.js";
import { ResultBar, type ResultBarModel } from "./ko-result-bar";

type Props = {
  objectName: string;
  paths: string[];
  read: (path: string) => string | undefined;
  onClose: () => void;
  onOpenCases: (place: StoryPlace) => void;
  onOpenRules: () => void;
  onOpenExclusions: (() => void) | null;
  onOpenRun: (() => void) | null;
  onOpenCase: ((caseId: string, place: StoryPlace) => void) | null;
  heading?: { title: string; subtitle: string } | null;
  // Where the reader was when they left for FHIR DATA; coming back restores it.
  initialPlace?: StoryPlace | null;
};
type Bucket = "outside" | "excused" | "met" | "notMet" | "checked";
export type StoryPlace = { scroll: number; moreOpen: boolean; list: { bucket: Bucket; scroll: number; backLabel: string } | null };
type Face = { key: string; number: string; label: string; name: string; open: Bucket | "cases" | null; openLabel: string | null };
type Step = Face & { note: string | null; noteParts?: { text: string; open?: Bucket; openLabel?: string }[]; beside?: Face };
type Case = { id: string; label: string; lead: string; title: string; description: string; result: string | null; spelling: string | null; stay: string | null; also: string | null };
type Group = { key: string | null; heading: string; line: string | null; cite?: string | null; count: number; cases: Case[]; groups?: Group[] };
type List = { heading: string; backLabel: string; legend: string | null; note: string | null; descriptionsNote: string | null; walkthrough: string | null; reasons: string | null; cases: Case[]; groups: Group[] | null };
type NotePart = { text: string; open?: Bucket; openLabel?: string; linkText?: string };
type FractionPart = { number: string; label: string; name: string; open: Bucket | null; openLabel: string | null };
type Overlay = { kind: "list"; bucket: Bucket } | { kind: "rationale" } | null;

export function KoStoryView({ objectName, paths, read, onClose, onOpenCases, onOpenRules, onOpenExclusions, onOpenRun, onOpenCase, heading, initialPlace }: Props) {
  const [overlay, setOverlay] = useState<Overlay>(initialPlace?.list ? { kind: "list", bucket: initialPlace.list.bucket } : null);
  const [moreOpen, setMoreOpen] = useState(initialPlace?.moreOpen ?? false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const listBodyRef = useRef<HTMLDivElement>(null);
  // Back from FHIR DATA: the same scroll in the Story and in the list it came from (only on arrival).
  const arrival = useRef(initialPlace);
  useLayoutEffect(() => {
    const place = arrival.current;
    if (!place) return;
    if (bodyRef.current) bodyRef.current.scrollTop = place.scroll;
    if (place.list && listBodyRef.current) listBodyRef.current.scrollTop = place.list.scroll;
    arrival.current = null;
  }, []);
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key !== "Escape") return; if (overlay) setOverlay(null); else onClose(); };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [onClose, overlay]);
  const model = useMemo(() => buildStoryModel(paths, read), [paths, read]);
  // The KO's recorded per-stay run: groups the 28 and 77 lists by what held each stay.
  const run = useMemo(() => storyRun(paths, read), [paths, read]);
  const text = useMemo(() => storyText(model), [model]);
  // The fraction and the result bar; without them (a count missing, or parts that don't add up) the row of steps.
  const bar = useMemo(() => resultBar(model) as (ResultBarModel & { fraction: { top: FractionPart; bottom: FractionPart; rate: string; note: string } }) | null, [model]);
  if (!text) return null;
  const steps = text.steps as Step[];
  const list = overlay?.kind === "list" ? storyList(model, overlay.bucket, run) as List | null : null;
  const place = (): StoryPlace => ({
    scroll: bodyRef.current?.scrollTop ?? 0,
    moreOpen,
    list: overlay?.kind === "list" && list ? { bucket: overlay.bucket, scroll: listBodyRef.current?.scrollTop ?? 0, backLabel: list.backLabel } : null,
  });
  const open = (target: Face["open"]) => target === "cases" ? () => onOpenCases(place()) : target ? () => setOverlay({ kind: "list", bucket: target }) : null;
  // Clickable numbers sit in cards and say "see who"; the others (138, 110, the rate) are plain.
  const card = (face: Face, extra = "") => {
    const onClick = open(face.open);
    const inner = <><strong>{face.number}</strong>{face.label && <span>{face.label}</span>}</>;
    return onClick
      ? <button type="button" className={`storyStepCard${extra}`} onClick={onClick} aria-label={`${face.name}. ${face.openLabel}`}>{inner}<small className="storySeeWho">{L.seeWho}</small></button>
      : <div className={`storyStepCard storyStepStatic${extra}`}>{inner}</div>;
  };
  // The fraction's numbers: clickable as numbers (no link text), hover and focus as the cards had.
  const fractionPart = (part: FractionPart) => {
    const inner = <><strong>{part.number}</strong><span>{part.label}</span></>;
    return part.open
      ? <button type="button" className="storyFractionPart" onClick={() => setOverlay({ kind: "list", bucket: part.open! })} aria-label={`${part.name}. ${part.openLabel}`}>{inner}</button>
      : <span className="storyFractionPart">{inner}</span>;
  };
  // A list's rows. The whole row opens the case in FHIR DATA: the row's button stretches over it (one real control).
  // Each row leads with a plain line from the data; CMS's test name and description sit under it in grey.
  const caseRows = (cases: Case[]) => <ol className="storyCases" aria-label={L.listRows}>{cases.map((item) => <li key={`${item.id}|${item.stay ?? ""}`} className={`storyCase${onOpenCase ? " storyCaseLinked" : ""}`}>
    <div className="storyCaseText">
      <p className="storyCaseHead"><strong>{item.lead}</strong>{item.also && <> <span className="storyCaseAlso">{item.also}</span></>}</p>
      <p className="storyCaseDescription storyCaseTitle">{item.title}</p>
      {item.description && <p className="storyCaseDescription">{item.description}</p>}
      {item.spelling && <p className="storyCaseDescription storyCaseSpelling">{item.spelling}</p>}
      {item.result && <p className="storyCasePart"><span>{L.result}</span> {item.result}</p>}
    </div>
    {onOpenCase && <button type="button" className="storyLink storyCaseOpen" onClick={() => onOpenCase(item.id, place())} aria-label={`${L.openInFhirData}: ${item.label}`}>{L.openInFhirData}</button>}
  </li>)}</ol>;
  // Groups: a heading with its count, one grey line (with its cite when the line is the KO's), then the rows or
  // the groups inside it (the 110 list: passed and did not pass, each grouped as its own list).
  const caseGroups = (groups: Group[], level: 3 | 4): ReactNode => groups.map((group) => {
    const Heading = level === 3 ? "h3" : "h4";
    return <section key={group.key ?? "other"} className="storyCaseGroup" aria-label={group.heading}>
      <Heading>{group.heading}</Heading>
      {group.line && <p className="storyCaseGroupLine">{group.line}{group.cite && <> <cite>{group.cite}</cite></>}</p>}
      {group.groups ? caseGroups(group.groups, 4) : caseRows(group.cases)}
    </section>;
  });
  const why = model?.rationale;
  const notes = text.moreNotes as { excused: string | null; met: string | null; patients: NotePart[] | null };
  const parts = (items: NotePart[]) => items.map((part, index) => part.open
    ? <button key={index} type="button" className="storyLink storyNoteLink" onClick={() => setOverlay({ kind: "list", bucket: part.open! })} aria-label={part.openLabel}>{part.linkText ?? part.text}</button>
    : <span key={index}>{part.text}</span>);
  // Everything after the first view, in this order, under "More about this" (closed by default).
  const more = [
    text.windowLine && <p key="window" className="storyLine">{text.windowLine}</p>,
    notes.excused && <p key="excused" className="storyLine">{notes.excused}</p>,
    notes.met && <p key="met" className="storyLine">{notes.met}</p>,
    notes.patients && <p key="patients" className="storyLine">{parts(notes.patients)}</p>,
    text.rules && <p key="rules" className="storyLine"><button type="button" className="storyLink" onClick={onOpenRules}>{text.rules}</button></p>,
    text.runLine && <p key="run" className="storyLine storyRun">{text.runLine}</p>,
    text.answer && <p key="answer" className="storyLine">{text.answer.text}{text.answer.link && onOpenRun && <> <button type="button" className="storyLink" onClick={onOpenRun}>{text.answer.link}</button></>}</p>,
    text.footer && <p key="footer" className="storyCaution">{text.footer}</p>,
  ].filter(Boolean);
  return <div className="koOverviewBackdrop" role="presentation"><section className="koOverviewDialog storyDialog" role="dialog" aria-modal="true" aria-labelledby="ko-story-view-title" aria-describedby={heading ? "ko-story-view-subtitle" : undefined}>
    <header><div><span>{L.dialogKicker}</span><h2 id="ko-story-view-title">{heading?.title ?? objectName}</h2>{heading && <p className="koDialogSubtitle" id="ko-story-view-subtitle">{heading.subtitle}</p>}</div><button type="button" onClick={onClose} aria-label={L.close}>×</button></header>
    <div className="storyBody" ref={bodyRef}>
      {/* Why it matters, small and grey, above the question; its link opens the measure's own rationale. */}
      {text.context && <div className="storyContext"><p>{text.context.text}</p><button type="button" className="storyLink storySource" onClick={() => setOverlay({ kind: "rationale" })}>{text.context.link}</button></div>}
      {text.question && <p className="storyQuestion">{text.question}</p>}
      {text.unitLine && <div className="storyUnit"><p className="storyLine">{text.unitLine}</p></div>}
      {bar ? <>
        <div className="storyFraction">
          <div className="storyFractionStack">
            {fractionPart(bar.fraction.top)}
            <span className="storyFractionRule" aria-hidden="true" />
            {fractionPart(bar.fraction.bottom)}
          </div>
          <div className="storyFractionResult"><strong>{bar.fraction.rate}</strong><small>{bar.fraction.note}</small></div>
        </div>
        <ResultBar bar={bar} onOpen={(key) => setOverlay({ kind: "list", bucket: key as Bucket })} />
      </> : <ol className="storySteps" aria-label={L.steps}>{steps.map((step) => <li key={step.key} className={`storyStep storyStep-${step.key}`}>
        {step.beside ? <div className="storyFork">{card(step)}{step.note && <small className="storyNote storyForkNote">{step.note}</small>}{card(step.beside, " storyStepBeside")}</div> : card(step)}
        {step.beside ? null : step.noteParts ? <small className="storyNote">{parts(step.noteParts)}</small>
          : step.note && <small className="storyNote">{step.note}</small>}
      </li>)}</ol>}
      {text.firstLine && <p className="storyLine storyFirstLine">{text.firstLine}</p>}
      {more.length > 0 && <div className="storyMoreBlock">
        <button type="button" className="storyMoreToggle" aria-expanded={moreOpen} aria-controls="ko-story-more" onClick={() => setMoreOpen((open) => !open)}>{L.moreAbout} <span aria-hidden="true">{moreOpen ? "▾" : "▸"}</span></button>
        {moreOpen && <div className="storyMore" id="ko-story-more">{more}</div>}
      </div>}
    </div>
    {list && <div className="koOverviewBackdrop storyOverlay" role="presentation"><section className="koOverviewDialog storyListDialog" role="dialog" aria-modal="true" aria-labelledby="ko-story-list-title">
      <header><div><span>{L.listKicker}</span><h2 id="ko-story-list-title">{list.heading}</h2></div><button type="button" onClick={() => setOverlay(null)} aria-label={L.closeList}>×</button></header>
      <div className="storyListBody" ref={listBodyRef}>
        <p className="storyLine"><button type="button" className="storyLink storyBack" onClick={() => setOverlay(null)}>{L.backToStory}</button></p>
        {list.legend && <p className="storyLegend">{list.legend}</p>}
        {list.note && <p className="storyDescriptionsNote storyListNote">{list.note}</p>}
        {list.descriptionsNote && <p className="storyDescriptionsNote">{list.descriptionsNote}</p>}
        {list.reasons && <p className="storyReasons">{list.reasons}</p>}
        {list.walkthrough && onOpenExclusions && <p className="storyLine"><button type="button" className="storyLink" onClick={onOpenExclusions}>{list.walkthrough}</button></p>}
        {list.groups ? caseGroups(list.groups, 3) : caseRows(list.cases)}
      </div>
    </section></div>}
    {overlay?.kind === "rationale" && why && <div className="koOverviewBackdrop storyOverlay" role="presentation"><section className="koOverviewDialog storyListDialog" role="dialog" aria-modal="true" aria-labelledby="ko-story-rationale-title">
      <header><div><span>{L.rationaleKicker}</span><h2 id="ko-story-rationale-title">{text.context?.link}</h2></div><button type="button" onClick={() => setOverlay(null)} aria-label={L.closeRationale}>×</button></header>
      <div className="storyListBody">
        <p className="storySourceFile">{why.line ? `${why.file}, line ${why.line}` : why.file}</p>
        {why.brief && <>
          <h3 className="storyRationaleHeading">{why.brief.heading}</h3>
          <ul className="storyRationaleBrief">{why.brief.items.map((quote: string) => <li key={quote}>{quote}</li>)}</ul>
          <h3 className="storyRationaleHeading">{why.brief.fullHeading}</h3>
        </>}
        {why.text.split(/\n\s*\n/).map((paragraph: string, index: number) => paragraph.trim() && <p key={index} className="storyRationale">{paragraph.trim()}</p>)}
      </div>
    </section></div>}
  </section></div>;
}
