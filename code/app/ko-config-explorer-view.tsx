"use client";

// Read-only evaluation-configuration panel (server edition). Logic and wording come from
// ko-config-explorer.js, which the standalone edition shares through a synced copy. There is
// deliberately no control to select, upload, import or compare full VSAC expansions.
// Each tab opens on one plain sentence; long tables and full declarations sit under "Show details".
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  buildConfigModel, casePeriodText, caseText, CONFIG_LABELS as L, countText, engineText, lookupCode, periodText,
  resultText, sdeText, searchValueSets, settingsSummary, sourceText, terminologyTopText, truncatedText, valueSetCountText,
} from "./ko-config-explorer.js";

type Props = { objectName: string; heading?: { title: string; subtitle: string } | null; paths: string[]; read: (path: string) => string | undefined; runnerAvailable: boolean; onClose: () => void; onOpenCase: (caseId: string) => void; initialTab?: Tab };
type Tab = "overview" | "terminology" | "limitation" | "dependency";
type Source = { file: string; line: number | null };
type Mismatch = { case_id: string; case_number: number; description: string; reason: string; expected_counts: Record<string, unknown>; actual_counts?: Record<string, unknown>; source: Source };
type Library = { name: string; url: string; version: string; file: string; source: Source };
type Result = { file: string; label: string; reproducible: string; matches: number | null; rows: number | null; source: Source };
type Part = { name: string; description: string; sha256: string };
type FoundItem = { title: string; url: string; file: string };
type Caveat = { title: string; url: string; text: string };

const Src = ({ source }: { source: Source }) => <small className="cfgSource">{L.source}: <code>{sourceText(source)}</code></small>;
const Row = ({ label, children }: { label: string; children: ReactNode }) => <div><dt>{label}</dt><dd>{children}</dd></div>;

export function KoConfigExplorerView({ objectName, heading, paths, read, runnerAvailable, onClose, onOpenCase, initialTab }: Props) {
  useEffect(() => { const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); }; document.addEventListener("keydown", close); return () => document.removeEventListener("keydown", close); }, [onClose]);
  const model = useMemo(() => buildConfigModel(paths, read), [paths, read]);
  const [tab, setTab] = useState<Tab>(initialTab ?? "overview");
  const [query, setQuery] = useState("");
  const [codeInput, setCodeInput] = useState("");
  const [lookup, setLookup] = useState<ReturnType<typeof lookupCode> | null>(null);
  const visible = useMemo(() => searchValueSets(model.catalog, query), [model.catalog, query]);
  const { measurementPeriod: mp, included, notDistributed, knownLimitation, engine, knowledge } = model;
  const mismatches = knownLimitation.mismatches as Mismatch[];
  const libraries = knowledge.libraries as Library[];
  const results = model.results as Result[];
  const dependency = notDistributed.dependency;
  const tabs: [Tab, string][] = [["overview", L.tabOverview], ["terminology", L.tabTerminology], ["limitation", L.tabLimitation], ["dependency", L.tabDependency]];
  const submitLookup = (event: FormEvent) => { event.preventDefault(); setLookup(lookupCode(model.catalog, codeInput)); };
  const openCaseButtons = mismatches.map((mismatch) => <button key={mismatch.case_id} type="button" className="cfgAction" onClick={() => onOpenCase(mismatch.case_id)}>{L.openCase}: {caseText(mismatch)}</button>);

  return <div className="koOverviewBackdrop" role="presentation"><section className="koOverviewDialog cfgDialog" role="dialog" aria-modal="true" aria-labelledby="ko-config-view-title" aria-describedby={heading ? "ko-config-view-subtitle" : undefined}>
    <header><div><span>{L.dialogKicker}</span><h2 id="ko-config-view-title">{heading?.title ?? objectName}</h2>{heading && <p className="koDialogSubtitle" id="ko-config-view-subtitle">{heading.subtitle}</p>}</div><button type="button" onClick={onClose} aria-label="Close evaluation configuration">×</button></header>
    <div className="cfgTabs" role="tablist" aria-label="Configuration views">{tabs.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>)}</div>
    <div className="cfgBody" role="tabpanel">
      {tab === "overview" && <>
        <p className="cfgTop">{L.topOverview}</p>
        <dl className="cfgSummary">{settingsSummary(model).map(([label, text]) => <Row key={label} label={label}>{text}</Row>)}</dl>
        <details className="cfgDetails"><summary>{L.showDetails}</summary>
        <section aria-label={L.period}><h3>1. {L.period}</h3><dl>
          <Row label="Rule">{mp.rule || "not declared"} <Src source={mp.ruleSource} /></Row>
          {mp.casePeriods.map((item) => <Row key={`${item.start}|${item.end}`} label="Test cases">{casePeriodText(model, item)} <Src source={mp.casePeriodsSource} /></Row>)}
          <Row label="Fallback">{periodText(mp.fallback)}. {mp.fallbackNote} <Src source={mp.fallbackSource} /></Row>
          <Row label="Measure effective period">{periodText(mp.effective)} <Src source={mp.effectiveSource} /></Row>
        </dl></section>
        <section aria-label={L.included}><h3>2. {L.included}</h3><dl>
          <Row label="Folder"><code>{included.folder}/</code> — {included.name} <Src source={included.nameSource} /></Row>
          <Row label="Source and commit">{included.sourceUrl || "not declared"}{included.commit && <> (commit <code>{included.commit}</code>)</>} <Src source={included.sourceUrlSource} /></Row>
          <Row label="Value sets">{valueSetCountText(included)}</Row>
          <Row label="Truncated (declared total larger than the codes listed)"><ul>{included.truncated.map((item) => <li key={item.url}>{truncatedText(item)} <Src source={item.totalSource} /></li>)}</ul>{included.totalNotDeclared > 0 && <p>{included.totalNotDeclared} value sets do not declare a total.</p>}</Row>
        </dl></section>
        <section aria-label={L.notDistributed}><h3>3. {L.notDistributed}</h3><h4>{L.notDistributedHeading}</h4>
          <p className="cfgNotice">{notDistributed.notice} <small>({notDistributed.noticeOrigin})</small> <Src source={notDistributed.noticeSource} /></p>
          {dependency ? <dl>
            <Row label="Declared dependency">{dependency.title} <Src source={dependency.source} /></Row>
            <Row label="Release">{dependency.version || "not declared"}</Row>
            <Row label="File">{dependency.name || "not declared"}</Row>
            <Row label="Access route">{dependency.access.description || "not declared"}</Row>
            <Row label="License">{dependency.license.description || "not declared"}</Row>
            <Row label="Declaration (as written)">{dependency.description}</Row>
          </dl> : <p>No dependency is declared for {included.folder}.</p>}
        </section>
        <section aria-label={L.limitation}><h3>4. {L.limitation}</h3>
          {knownLimitation.expected && <p>Expected with the included copies: {knownLimitation.expected.match} of {knownLimitation.expected.cases} test cases match. <Src source={knownLimitation.expectedSource} /></p>}
          <ul>{mismatches.map((mismatch) => <li key={mismatch.case_id}>{caseText(mismatch)}. {mismatch.reason} <Src source={mismatch.source} /></li>)}</ul>
          {openCaseButtons}
        </section>
        <section aria-label={L.engine}><h3>5. {L.engine}</h3><dl>
          <Row label="Engine">{engineText(engine)} <Src source={engine.versionSource} />; locked at {engine.lockedVersion || "—"} <Src source={engine.lockedSource} /></Row>
          <Row label="Call">{engine.call || "not declared"}</Row>
          <Row label="Report type">{engine.reportType || "not declared"} <Src source={engine.calculationSource} /></Row>
          <Row label="Supplemental data">{sdeText(engine)}</Row>
          <Row label="Note">{engine.calculationNote}</Row>
        </dl>
          <table className="cfgTable"><caption>Knowledge versions</caption><thead><tr><th>Resource</th><th>Version</th><th>Canonical URL</th><th>{L.source}</th></tr></thead><tbody>
            <tr><td>Measure</td><td>{knowledge.measure.version}</td><td>{knowledge.measure.url}</td><td><code>{sourceText(knowledge.measure.source)}</code></td></tr>
            {libraries.map((library) => <tr key={library.file}><td>Library {library.name}</td><td>{library.version}</td><td>{library.url}</td><td><code>{sourceText(library.source)}</code></td></tr>)}
          </tbody></table>
        </section>
        <section aria-label={L.results}><h3>6. {L.results}</h3>
          {!runnerAvailable && <p><strong>{L.notRunInBench}</strong></p>}
          <ul>{results.map((result) => <li key={result.file} className="cfgResult">{resultText(result)} <small>({result.reproducible})</small> <Src source={result.source} /></li>)}</ul>
        </section>
        </details>
      </>}
      {tab === "terminology" && <section aria-label={L.tabTerminology}>
        <h3>{L.tabTerminology}</h3><p className="cfgTop">{terminologyTopText(included)}</p>
        <form className="cfgLookup" onSubmit={submitLookup}><input type="text" value={codeInput} onChange={(event) => setCodeInput(event.target.value)} placeholder="For example 0F150D3" aria-label={L.lookupCode} /><button type="submit">Look up</button></form>
        <div aria-live="polite" className="cfgLookupResult">{lookup && <>
          <p><strong>{lookup.summary}</strong></p>
          {lookup.found.length > 0 && <ul>{(lookup.found as FoundItem[]).map((item) => <li key={item.url}>{item.title} <code>{item.url}</code></li>)}</ul>}
          {lookup.truncatedMisses.length > 0 && <ul className="cfgCaveats">{(lookup.truncatedMisses as Caveat[]).map((item) => <li key={item.url}>{item.text}</li>)}</ul>}
        </>}</div>
        <details className="cfgDetails"><summary>{L.showDetails}</summary>
        <p>{valueSetCountText(included)}. Truncation is detected from each file: a copy is truncated only when its declared expansion.total is larger than the codes it lists.</p>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name or URL" aria-label={L.searchValueSets} />
        <p className="cfgCount">{visible.length} of {model.catalog.length} value sets</p>
        <table className="cfgTable"><caption>Included value sets</caption><thead><tr><th>Value set</th><th>Version</th><th>Codes listed</th><th>Declared total</th><th>Status</th><th>URL and file</th></tr></thead><tbody>
          {visible.map((item) => <tr key={item.file} className={item.status === "truncated" ? "cfgTruncated" : undefined}><td>{item.title}</td><td>{item.version}</td><td>{countText(item.listed)}</td><td>{countText(item.total)}</td><td>{item.status}</td><td><code>{item.url}</code><br /><small>{item.file}</small></td></tr>)}
        </tbody></table>
        </details>
      </section>}
      {tab === "limitation" && <section aria-label={L.tabLimitation}>
        <h3>{L.tabLimitation}</h3>
        {mismatches.map((mismatch) => <article key={mismatch.case_id}>
          <h4>{caseText(mismatch)}</h4><p>{mismatch.reason} <Src source={mismatch.source} /></p>
          <table className="cfgTable"><caption>Population counts</caption><thead><tr><th>Population</th><th>Expected (CMS)</th><th>Computed with the included copies (declared)</th></tr></thead><tbody>
            {Object.keys(mismatch.expected_counts ?? {}).map((code) => <tr key={code}><td>{code}</td><td>{String(mismatch.expected_counts[code])}</td><td>{String(mismatch.actual_counts?.[code] ?? "—")}</td></tr>)}
          </tbody></table>
        </article>)}
        <h4>Truncated value sets in the included copies</h4><ul>{included.truncated.map((item) => <li key={item.url}>{truncatedText(item)} <Src source={item.totalSource} /></li>)}</ul>
        <p className="cfgNotice">{notDistributed.notice}</p>
        {openCaseButtons}
      </section>}
      {tab === "dependency" && <section aria-label={L.tabDependency}>
        <h3>{L.tabDependency}</h3><p className="cfgTop">{L.topDependency}</p><h4>{L.notDistributedHeading}</h4>
        <p className="cfgNotice">{notDistributed.notice}</p>
        {dependency ? <><dl>
          <Row label="File">{dependency.name}</Row>
          <Row label="Release">{dependency.version}</Row>
          <Row label="Access route">{dependency.access.description}</Row>
          <Row label="License">{dependency.license.description}</Row>
        </dl>
          <details className="cfgDetails"><summary>{L.showDetails}</summary><dl>
            <Row label="Declared in"><code>{sourceText(dependency.source)}</code> (knowledge element {dependency.element})</Row>
            <Row label="Address">{dependency.id}</Row>
            <Row label="Title">{dependency.title}</Row>
            <Row label="Access route, sources"><ul>{dependency.access.sources.map((item: string) => <li key={item}>{item}</li>)}</ul></Row>
            <Row label="License, sources"><ul>{dependency.license.sources.map((item: string) => <li key={item}>{item}</li>)}</ul></Row>
            <Row label="Declaration (as written)">{dependency.description}</Row>
          </dl>
          <table className="cfgTable"><caption>Files and checksums (none of these files is in this package)</caption><thead><tr><th>File</th><th>What it is</th><th>sha256</th></tr></thead><tbody>{(dependency.parts as Part[]).map((part) => <tr key={part.sha256}><td>{part.name}</td><td>{part.description}</td><td><code>{part.sha256}</code></td></tr>)}</tbody></table>
          </details>
        </> : <p>No dependency is declared for {included.folder}.</p>}
      </section>}
    </div>
  </section></div>;
}
