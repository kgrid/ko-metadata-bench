"use client";

// "Role in the measure" for the K view (server edition): a card section and a walkthrough/lines dialog.
// All logic and wording come from ko-roles.js, which the standalone edition shares through a synced copy.
// Every statement is the KO's own (library-roles.json) or the KO's own file lines.
import { Fragment, useEffect, useMemo, useState } from "react";
import { asideSegments, buildRolesModel, callsText, lineRangeText, ROLE_LABELS as L, targetView, walkthroughButtonText } from "./ko-roles.js";

type Citation = { ref: string; short: string; file: string; from: number; to: number };
type Definition = { name: string; plainMeaning: string; definedAt: Citation | null; calls: number[]; via: Citation | null; how: string; kind: string };
type Population = { name: string; plain: string; definedAt: Citation | null };
type Library = {
  index: number; library: string; version: string; roleLabel: string; roleLabelNote: string; roleSentence: string; roleSentenceSources: Citation[];
  whyIncluded: string[]; notUsedHere: string[]; populations: Population[]; definitions: Definition[];
  status: Array<{ key: string; label: string; value: string }>; translatorOnly: boolean; element: { id: string; title: string } | null;
};
type Other = { id: string; title: string; implementations: string[]; kind: string };
type Hop = { plain: string; at: Citation | null; to: Citation | null; library: string; roleLabel: string };
type Exclusion = { name: string; plain: string; definedAt: Citation | null; hops: Hop[] };
export type RolesModel = {
  file: string; title: string; evidence: string[]; files: Record<string, string>; mainFile: string; libraries: Library[]; others: Other[];
  walkthrough: { title: string; start: { name: string; plain: string; definedAt: Citation | null }; exclusions: Exclusion[]; note: string };
};
export type RolesTarget =
  | { kind: "definition"; library: number; definition: number } | { kind: "population"; library: number; population: number }
  | { kind: "citation"; citation: Citation } | { kind: "start" } | { kind: "exclusion"; exclusion: number } | { kind: "hop"; exclusion: number; hop: number };
export type Passage = { title: string; selector: { exact: string | null; prefix: string | null; suffix: string | null } } | null;
type Block = { label: string; citation: Citation; missing: boolean; lines: Array<{ n: number; text: string; highlight: boolean }>; passage: Passage };
type View = { title: string; subtitle: string; plain: string; note: string; blocks: Block[]; calls: { label: string; file: string; lines: Array<{ n: number; text: string | null }> } | null };
type Read = (path: string) => string | undefined;

export const rolesModelFor = (paths: string[], read: Read) => buildRolesModel(paths, read) as RolesModel | null;

type Segment = { text: string; citation?: Citation };
type AsideSegment = Segment | { aside: { open: string; parts: Segment[]; close: string } };

// Citation-only parentheticals are wrapped in .rolesSource, which the section hides until "Show file and line numbers" is on.
function Statement({ text, files, onSelect }: { text: string; files: Record<string, string>; onSelect: (target: RolesTarget) => void }) {
  const part = (segment: Segment, index: number) => segment.citation
    ? <button key={index} type="button" className="rolesCite" title={lineRangeText(segment.citation)} onClick={() => onSelect({ kind: "citation", citation: segment.citation! })}>{segment.text}</button>
    : <Fragment key={index}>{segment.text}</Fragment>;
  return <>{(asideSegments(text, files) as AsideSegment[]).map((segment, index) => "aside" in segment
    ? <span key={index} className="rolesSource">{segment.aside.open}{segment.aside.parts.map(part)}{segment.aside.close}</span>
    : part(segment, index))}</>;
}

export function KoRolesSection({ model, configAvailable, onSelect, onOpenWalkthrough, onOpenConfig }: {
  model: RolesModel; configAvailable: boolean; onSelect: (target: RolesTarget) => void; onOpenWalkthrough: () => void; onOpenConfig: () => void;
}) {
  const [showSources, setShowSources] = useState(false);
  const say = (text: string) => <Statement text={text} files={model.files} onSelect={onSelect} />;
  const cite = (citation: Citation | null) => citation ? <button type="button" className="rolesCite" title={lineRangeText(citation)} onClick={() => onSelect({ kind: "citation", citation })}>{citation.ref}</button> : <span>not declared</span>;
  return <section className={`knowledgeRoles${showSources ? " showSources" : ""}`} aria-label={L.section}>
    <header className="knowledgeRolesHead"><h3>{L.section}</h3><span className="knowledgeRolesActions"><button type="button" className="knowledgeRolesWalk knowledgeRolesSources" aria-pressed={showSources} onClick={() => setShowSources((value) => !value)}>{L.showSources}</button><button type="button" className="knowledgeRolesWalk" onClick={onOpenWalkthrough}>{walkthroughButtonText(model)}</button></span></header>
    <p className="knowledgeRolesNote">{L.sectionNote} <small>{L.sourceFile}: <code>{model.file}</code></small></p>
    <ol className="knowledgeRoleList">{model.libraries.map((library) => <li key={library.library}><article className="knowledgeRoleCard" aria-label={`${library.library} role`}>
      <header><strong className="knowledgeRoleLabel">{library.roleLabel}</strong><span>{library.library} {library.version}</span><small>{library.element ? library.element.title : L.noElement}</small></header>
      {library.roleLabelNote && <p className="knowledgeRoleLabelNote">{say(library.roleLabelNote)}</p>}
      <p className="knowledgeRoleSentence">{library.roleSentence}<span className="rolesSource"> {library.roleSentenceSources.map((citation, index) => <Fragment key={index}>{cite(citation)} </Fragment>)}</span></p>
      <dl className="knowledgeRoleStatus">{library.status.map((item) => <div key={item.key}><dt>{item.label}</dt><dd>{say(item.value)}</dd></div>)}</dl>
      <details className="knowledgeRoleMore"><summary>{L.whyIncluded}</summary><ul>{library.whyIncluded.map((item, index) => <li key={index}>{say(item)}</li>)}</ul>
        {library.notUsedHere.length > 0 && <><h4>{L.notUsedHere}</h4><ul>{library.notUsedHere.map((item, index) => <li key={index}>{say(item)}</li>)}</ul></>}</details>
      {library.populations.length > 0 && <details className="knowledgeRoleMore"><summary>{L.populations}</summary><table className="knowledgeRoleTable"><thead><tr><th>Population</th><th>Plain meaning</th><th className="rolesSourceCol">{L.definedAt}</th><th /></tr></thead>
        <tbody>{library.populations.map((population, index) => <tr key={population.name}><td>{population.name}</td><td>{say(population.plain)}</td><td className="rolesSourceCol">{cite(population.definedAt)}</td><td><button type="button" className="knowledgeRoleSee" onClick={() => onSelect({ kind: "population", library: library.index, population: index })}>{L.whereSee}</button></td></tr>)}</tbody></table></details>}
      {library.definitions.length > 0 && <details className="knowledgeRoleMore"><summary>{L.definitions}</summary>
        {library.translatorOnly && <p className="knowledgeRoleTranslator">{L.translatorNote}</p>}
        <table className="knowledgeRoleTable"><thead><tr><th>Definition</th><th>Plain meaning</th><th className="rolesSourceCol">{L.calledAt}</th><th className="rolesSourceCol">{L.definedAt}</th><th /></tr></thead>
          <tbody>{library.definitions.map((definition, index) => <tr key={`${definition.name}-${index}`}><td>{definition.name}</td><td>{say(definition.plainMeaning)}</td>
            <td className="rolesSourceCol">{definition.via ? <>{L.usedVia} {cite(definition.via)}</> : <>main: {callsText(definition)}</>}</td><td className="rolesSourceCol">{cite(definition.definedAt)}</td>
            <td><button type="button" className="knowledgeRoleSee" onClick={() => onSelect({ kind: "definition", library: library.index, definition: index })}>{L.whereSee}</button></td></tr>)}</tbody></table></details>}
    </article></li>)}</ol>
    {model.others.map((other) => <article key={other.id} className="knowledgeRoleCard knowledgeRoleOther" aria-label={`${other.title} role`}>
      <header><strong className="knowledgeRoleLabel">{other.title}</strong>{other.implementations.map((path) => <code key={path}>{path}</code>)}</header>
      {other.kind === "value-sets"
        ? <p className="knowledgeRoleSentence">{L.valueSets} {configAvailable && <button type="button" className="knowledgeRoleSee" onClick={onOpenConfig}>{L.valueSetsButton}</button>}</p>
        : <p className="knowledgeRoleSentence">{L.noRoleEntry}</p>}
    </article>)}
    {model.evidence.length > 0 && <details className="knowledgeRoleMore knowledgeRolesChecked"><summary>{L.howChecked}</summary><ul>{model.evidence.map((item, index) => <li key={index}>{say(item)}</li>)}</ul></details>}
  </section>;
}

export function KoRolesDialog({ objectName, model, read, initialTarget, onClose, onOpenFile }: {
  objectName: string; model: RolesModel; read: Read; initialTarget: RolesTarget | null; onClose: () => void; onOpenFile: (file: string, passage: Passage) => void;
}) {
  const [target, setTarget] = useState<RolesTarget | null>(initialTarget);
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape" && !document.querySelector(".knowledgeImplementationDialog")) onClose(); };
    document.addEventListener("keydown", close); return () => document.removeEventListener("keydown", close);
  }, [onClose]);
  const view = useMemo(() => targetView(model, read, target) as View | null, [model, read, target]);
  const walk = model.walkthrough;
  const selectedExclusion = target && (target.kind === "exclusion" || target.kind === "hop") ? target.exclusion : null;
  const onPath = target !== null && (target.kind === "start" || selectedExclusion !== null);
  const say = (text: string) => <Statement text={text} files={model.files} onSelect={setTarget} />;
  return <div className="koOverviewBackdrop" role="presentation"><section className="koOverviewDialog rolesDialog" role="dialog" aria-modal="true" aria-labelledby="ko-roles-title">
    <header><div><span>{L.dialogKicker}</span><h2 id="ko-roles-title">{objectName}</h2></div><button type="button" onClick={onClose} aria-label={L.close}>×</button></header>
    <div className="rolesBody">
      <nav className="rolesWalk" aria-label={L.walkthrough}>
        <h3>{walk.title}</h3>
        <button type="button" className={`rolesStep rolesStart${onPath ? " onPath" : ""}`} aria-pressed={target?.kind === "start"} onClick={() => setTarget({ kind: "start" })}><strong>{walk.start.name}</strong><small>{walk.start.plain}</small></button>
        <ol className="rolesExclusions">{walk.exclusions.map((exclusion, index) => <li key={exclusion.name} className={selectedExclusion === index ? "onPath" : selectedExclusion !== null ? "offPath" : ""}>
          <button type="button" className="rolesStep" aria-pressed={target?.kind === "exclusion" && target.exclusion === index} aria-expanded={selectedExclusion === index} onClick={() => setTarget({ kind: "exclusion", exclusion: index })}><strong>{index + 1}. {exclusion.name}</strong><small>{exclusion.plain}</small></button>
          {selectedExclusion === index && <ol className="rolesHops">{exclusion.hops.map((hop, hopIndex) => <li key={hopIndex}>
            <button type="button" className="rolesStep rolesHop" aria-pressed={target?.kind === "hop" && target.hop === hopIndex} onClick={() => setTarget({ kind: "hop", exclusion: index, hop: hopIndex })}>
              <span>{hop.plain}</span><small>{hop.at?.ref} → {hop.to?.ref} · {hop.library}{hop.roleLabel ? ` (${hop.roleLabel})` : ""}</small></button></li>)}</ol>}
        </li>)}</ol>
        {walk.note && <p className="rolesWalkNote">{say(walk.note)}</p>}
      </nav>
      <section className="rolesLines" aria-label={L.linesHeading} aria-live="polite">
        {view ? <>
          <h3>{view.title}</h3><p className="rolesSubtitle">{view.subtitle}</p>
          {view.plain && <p>{say(view.plain)}</p>}
          {view.note && <p className="knowledgeRoleTranslator">{view.note}</p>}
          {view.blocks.map((block, index) => <section key={index} className="rolesExcerpt" aria-label={`${block.label}: ${lineRangeText(block.citation)}`}>
            <h4>{block.label}: <code>{lineRangeText(block.citation)}</code></h4>
            {block.missing ? <p>These lines are not in the embedded file.</p> : <pre><code>{block.lines.map((line) => <span key={line.n} className={line.highlight ? "rolesLine rolesHighlight" : "rolesLine"} data-line={line.n}><span className="rolesLineNo">{line.n}</span>{line.text}{"\n"}</span>)}</code></pre>}
            <div className="rolesFileAction"><button type="button" className="knowledgeRoleSee" onClick={() => onOpenFile(block.citation.file, block.passage)}>{L.openFullFile}</button>{!block.passage && !block.missing && <small>{L.fullFileNoHighlight}</small>}</div>
          </section>)}
          {view.calls && <section className="rolesExcerpt rolesCalls" aria-label={view.calls.label}>
            <h4>{view.calls.label}: <code>{view.calls.file}</code></h4>
            <pre><code>{view.calls.lines.map((line) => <span key={line.n} className="rolesLine rolesHighlight" data-line={line.n}><span className="rolesLineNo">{line.n}</span>{line.text ?? "(line not in the embedded file)"}{"\n"}</span>)}</code></pre>
            <div className="rolesFileAction"><button type="button" className="knowledgeRoleSee" onClick={() => onOpenFile(view.calls!.file, null)}>{L.openFullFile}</button></div>
          </section>}
        </> : <p className="rolesHint">{L.selectHint}</p>}
      </section>
    </div>
  </section></div>;
}
