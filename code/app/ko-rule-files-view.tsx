"use client";

// "What's in the box" panel (server edition). Words come from the KO's library-roles.json through
// ko-rule-files.js, which the standalone edition shares through a synced copy. Each row's
// "see the exact lines" opens the existing Role in the measure dialog on that file's lines; the
// code lists row's "see the code lists" opens CONFIG on its Value sets tab.
import { useEffect, useMemo } from "react";
import { buildRuleFilesModel, RULE_FILES_LABELS as L } from "./ko-rule-files.js";
import type { RolesTarget } from "./ko-roles-view";

type Props = {
  objectName: string;
  heading?: { title: string; subtitle: string } | null;
  paths: string[];
  read: (path: string) => string | undefined;
  onClose: () => void;
  onOpenLines: ((target: RolesTarget) => void) | null;
  onOpenCodeLists: (() => void) | null;
};
type Row = { kind: "cover" | "library" | "codeLists"; key: string; name: string; library: string | null; label: string; usesFor: string | null; withoutIt: string | null; target: RolesTarget | null; codeLists: boolean; main: boolean; counted: boolean; number: number };

export function KoRuleFilesView({ objectName, heading, paths, read, onClose, onOpenLines, onOpenCodeLists }: Props) {
  useEffect(() => { const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); }; document.addEventListener("keydown", close); return () => document.removeEventListener("keydown", close); }, [onClose]);
  const model = useMemo(() => buildRuleFilesModel(paths, read), [paths, read]);
  if (!model) return null;
  const rows = model.rows as Row[];
  const item = (row: Row) => <li key={row.key} className={`ruleFilesRow ruleFiles-${row.kind}${row.main ? " ruleFilesMain" : ""}`} aria-label={`${row.label} (${row.name})`}>
    <div className="ruleFilesText">
      <p className="ruleFilesHead"><span className="ruleFilesNumber">{row.number}.</span> <strong>{row.label}</strong> <small>{row.name}</small></p>
      {row.usesFor && <p className="ruleFilesPart"><span>{model.usesForLabel}</span> {row.usesFor}</p>}
      {row.withoutIt && <p className="ruleFilesPart"><span>{L.withoutIt}</span> {row.withoutIt}</p>}
    </div>
    {row.target && onOpenLines && <button type="button" className="ruleFilesLink" onClick={() => onOpenLines(row.target!)} aria-label={`${L.seeLines}: ${row.name}`}>{L.seeLines}</button>}
    {row.codeLists && onOpenCodeLists && <button type="button" className="ruleFilesLink" onClick={onOpenCodeLists}>{L.seeCodeLists}</button>}
  </li>;
  return <div className="koOverviewBackdrop" role="presentation"><section className="koOverviewDialog ruleFilesDialog" role="dialog" aria-modal="true" aria-labelledby="ko-rule-files-title" aria-describedby={heading ? "ko-rule-files-subtitle" : undefined}>
    <header><div><span>{L.dialogKicker}</span><h2 id="ko-rule-files-title">{heading?.title ?? objectName}</h2>{heading && <p className="koDialogSubtitle" id="ko-rule-files-subtitle">{heading.subtitle}</p>}</div><button type="button" onClick={onClose} aria-label={L.close}>×</button></header>
    <div className="ruleFilesBody">
      {model.intro && <p className="ruleFilesIntro">{model.intro}</p>}
      <p className="ruleFilesNumbersNote">{L.numbersNote}</p>
      {model.split && <p className="ruleFilesNote">{model.split}</p>}
      {model.removeAnyFile && <p className="ruleFilesNote">{model.removeAnyFile}</p>}
      <ol className="ruleFilesRows" aria-label={L.rows}>{rows.filter((row) => row.counted).map(item)}</ol>
      {rows.some((row) => !row.counted) && <>
        <p className="ruleFilesDivider" id="ko-rule-files-not-counted">{L.notCounted}</p>
        <ol className="ruleFilesRows ruleFilesNotCounted" aria-labelledby="ko-rule-files-not-counted">{rows.filter((row) => !row.counted).map(item)}</ol>
      </>}
      {model.runLine && <p className="ruleFilesRun">{model.runLine}</p>}
    </div>
  </section></div>;
}
