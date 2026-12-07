"use client";

// Read-only FHIR test-data explorer (server edition). All logic and wording come from
// fhir-case-explorer.js, which the standalone edition shares through a synced copy.
// A case opens on one plain sentence from the answer key, CMS's description and the facts
// the records hold; the answer-key counts and the records themselves are one click away.
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  caseFacts, caseHeadline, caseWhy, caseLabel, caseListLine, caseSummary, codeListIndex, FHIR_DATA_LABELS as L, filterCases, findResource, listCases, loadCase,
  whyIndex, readableFields, resourceInventory, resourceReferences,
} from "./fhir-case-explorer.js";
import { groupByTestName, shownGroups, STORY_LABELS } from "./ko-story.js";

type Props = { objectName: string; heading?: { title: string; subtitle: string } | null; back?: { label: string; onBack: () => void } | null; paths: string[]; read: (path: string) => string | undefined; onClose: () => void; initialCaseId?: string | null };
type Tab = "summary" | "resources" | "detail";

export function FhirCaseExplorerView({ objectName, heading, back, paths, read, onClose, initialCaseId }: Props) {
  useEffect(() => { const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); }; document.addEventListener("keydown", close); return () => document.removeEventListener("keydown", close); }, [onClose]);
  const cases = useMemo(() => listCases(paths, read, read("test/cases/README.txt") ?? ""), [paths, read]);
  // The case list, grouped by test name as the Story lists are (group sizes counted over all cases).
  type CaseItem = (typeof cases)[number];
  const groups = useMemo(() => groupByTestName(cases, (item: CaseItem) => item.title) as { key: string | null; name: string; items: CaseItem[] }[] | null, [cases]);
  const [query, setQuery] = useState("");
  const [caseId, setCaseId] = useState<string>(() => (initialCaseId && cases.some((item) => item.id === initialCaseId) ? initialCaseId : cases[0]?.id) ?? "");
  const [tab, setTab] = useState<Tab>("summary");
  const [resourceKey, setResourceKey] = useState<string | null>(null);
  const [recordsOpen, setRecordsOpen] = useState(false);
  const lists = useMemo(() => codeListIndex(paths, read), [paths, read]);
  const visible = useMemo(() => filterCases(cases, query), [cases, query]);
  const selected = cases.find((item) => item.id === caseId) ?? null;
  const loaded = useMemo(() => caseId ? loadCase(paths, read, caseId) : null, [paths, read, caseId]);
  const summary = useMemo(() => loaded ? caseSummary(loaded) : null, [loaded]);
  const facts = useMemo(() => loaded ? caseFacts(loaded, lists) : [], [loaded, lists]);
  const whyData = useMemo(() => whyIndex(paths, read), [paths, read]);
  const why = useMemo(() => caseWhy(whyData, selected, loaded), [whyData, selected, loaded]);
  const inventory = useMemo(() => loaded ? resourceInventory(loaded) : [], [loaded]);
  const entry = loaded && resourceKey ? findResource(loaded, resourceKey) : null;
  // The selected case stays in view in the list (on opening, on choosing, and while searching).
  const pickerRef = useRef<HTMLElement>(null);
  useEffect(() => { pickerRef.current?.querySelector<HTMLElement>("[aria-current=true]")?.scrollIntoView({ block: "nearest" }); }, [caseId, query]);
  const chooseCase = (id: string) => { setCaseId(id); setTab("summary"); setResourceKey(null); setRecordsOpen(false); };
  const openResource = (key: string) => { setResourceKey(key); setTab("detail"); setRecordsOpen(true); };

  const caseButtons = (items: typeof cases) => <ul>{items.map((item) => <li key={item.id}><button type="button" className={item.id === caseId ? "active" : ""} aria-current={item.id === caseId ? "true" : undefined} title={item.id} onClick={() => chooseCase(item.id)}>{caseListLine(item)}</button></li>)}</ul>;

  return <div className="koOverviewBackdrop" role="presentation"><section className="koOverviewDialog fhirDataDialog" role="dialog" aria-modal="true" aria-labelledby="fhir-data-view-title" aria-describedby={heading ? "fhir-data-view-subtitle" : undefined}>
    <header><div><span>{L.dialogKicker}</span><h2 id="fhir-data-view-title">{heading?.title ?? objectName}</h2>{heading && <p className="koDialogSubtitle" id="fhir-data-view-subtitle">{heading.subtitle}</p>}</div><button type="button" onClick={onClose} aria-label="Close FHIR test data">×</button></header>
    {back && <div className="fhirBackRow"><button type="button" className="storyLink storyBack" onClick={back.onBack}>{back.label}</button></div>}
    <div className="fhirDataBody">
      <aside className="fhirCasePicker">
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Number, title, ID or description" aria-label={L.search} />
        <p className="fhirCaseCount" aria-live="polite">{visible.length} of {cases.length} test cases</p>
        {groups && <p className="fhirCaseLegend">{STORY_LABELS.legendShort}</p>}
        <nav aria-label={L.caseList} ref={pickerRef}>{groups
          ? (shownGroups(groups, visible, Boolean(query.trim())) as { key: string | null; heading: string; items: CaseItem[] }[]).map((group) => <section key={group.key ?? "other"} className="fhirCaseGroup" aria-label={group.heading}><h4>{group.heading}</h4>{caseButtons(group.items)}</section>)
          : caseButtons(visible)}</nav>
      </aside>
      {loaded && selected ? <main className="fhirCaseMain">
        {/* The plain sentence is the heading; the test's code name and ID sit under it in small grey text. */}
        <header className="fhirCaseHeader">{caseHeadline(selected) ? <h3 className="fhirHeadline">{caseHeadline(selected)}</h3> : <h3>{caseLabel(selected)}</h3>}<p className="fhirCaseCode">{caseHeadline(selected) && <>{caseLabel(selected)} · </>}<code>{selected.id}</code></p></header>
        <section className="fhirCaseTop" aria-label="This test patient">
          {loaded.expected?.description && <p className="fhirDescriptionLine"><span>{L.descriptionLine}</span> {loaded.expected.description}</p>}
          <p className="fhirRecordsLine">{L.recordsLine}</p>
        </section>
        {facts.length > 0 && <section className="fhirCaseFacts" aria-label={L.factsTitle}><h4>{L.factsTitle}</h4>
          <ul>{facts.map((fact, index) => <li key={index}><span className="fhirFactLabel">{fact.label}:</span> {fact.text} {fact.tail && <><span className="fhirFactTail">· {fact.tail}</span> </>}{fact.sources.map((key, index) => <Fragment key={key}>{index > 0 && " "}<button type="button" className="fhirSourceLink" onClick={() => openResource(key)} aria-label={`Open ${key}`}>{`${key.split("/")[0]}/${key.split("/")[1].slice(0, 8)}`}</button></Fragment>)}</li>)}</ul>
        </section>}
        {why && <details key={`why-${caseId}`} className="fhirWhy" open><summary>{L.whyTitle}</summary><section aria-label={L.whyTitle}>
          {why.noStay && <p className="fhirWhyNoStay">{why.noStay}</p>}
          {why.intro && <p className="fhirWhyIntro">{why.intro}</p>}
          {why.stays.map((stay) => <div key={stay.stay} className="fhirWhyStay" role="group" aria-label={stay.heading}>
            <p className="fhirWhyHead"><strong>{stay.heading}</strong> <button type="button" className="fhirSourceLink" onClick={() => openResource(stay.stay)} aria-label={`Open ${stay.stay}`}>{`${stay.stay.split("/")[0]}/${stay.stay.split("/")[1].slice(0, 8)}`}</button></p>
            <p className="fhirWhyResult">{stay.result}</p>
            {stay.lines.map((line, index) => <Fragment key={index}>{line.all ? <WhyAll all={line.all} id={`fhir-why-${stay.stay.replace(/\W/g, "-")}-${index}`} /> : <p className="fhirWhyLine">{line.text}</p>}
              {line.reasons.length > 0 && <ul>{line.reasons.map((reason: { text: string; cite: string | null }, index: number) => <li key={index}>{reason.text}{reason.cite && <> <cite>{reason.cite}</cite></>}</li>)}</ul>}</Fragment>)}
          </div>)}
          {why.answerKey && <p className="fhirWhyAnswerKey">{why.answerKey}</p>}
          {why.known && <p className="fhirWhyKnown"><span>{why.known.label}</span> &ldquo;{why.known.text}&rdquo; <cite>{why.known.source}</cite></p>}
          {why.footer && <p className="fhirWhyFooter">{why.footer}</p>}
        </section></details>}
        {loaded.expected && <details key={caseId} className="fhirExpected"><summary>{L.showCounts}</summary><section aria-label="Expected test result">
          <h4>{L.expected}</h4>
          <dl>{loaded.expected.populations.map((population) => <div key={population.code}><dt>{population.label}</dt><dd>{population.count ?? "—"}</dd></div>)}</dl>
          {selected.outcome && <p className="fhirOutcome"><strong>{L.outcome}:</strong> {selected.outcome.text}</p>}
          <p>{L.expectedNote} Measurement period {loaded.expected.period.start ?? "—"} to {loaded.expected.period.end ?? "—"}. File: <code>{loaded.expected.file}</code></p>
        </section></details>}
        <details className="fhirRecords" open={recordsOpen} onToggle={(event) => setRecordsOpen((event.currentTarget as HTMLDetailsElement).open)}><summary>{L.showRecords} ({loaded.resources.length})</summary>
        <div className="fhirTabs" role="tablist" aria-label="Case views">
          {([["summary", L.tabSummary], ["resources", L.tabResources], ["detail", L.tabDetail]] as [Tab, string][]).map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} disabled={id === "detail" && !entry} onClick={() => setTab(id)}>{label}</button>)}
        </div>
        <div className="fhirTabPanel" role="tabpanel">
          {tab === "summary" && summary && <>
            <section><h4>{L.facts}</h4><p className="fhirNote">{L.datesNote}</p>
              <dl className="fhirFacts"><div><dt>Patient birth date</dt><dd>{summary.birthDate || "—"}</dd></div></dl>
              <table className="fhirTable"><caption>Encounters</caption><thead><tr><th>Encounter</th><th>Type</th><th>Class</th><th>Status</th><th>Start (as written)</th><th>End (as written)</th><th>Calendar days, start date to end date</th></tr></thead>
                <tbody>{summary.encounters.map((encounter) => <tr key={encounter.id}><td><button type="button" className="fhirLink" onClick={() => openResource(`Encounter/${encounter.id}`)}>{encounter.id.slice(0, 8)}</button></td><td>{encounter.type || "—"}</td><td>{encounter.class || "—"}</td><td>{encounter.status || "—"}</td><td>{encounter.start || "—"}</td><td>{encounter.end || "—"}</td><td>{encounter.days ?? "—"}</td></tr>)}</tbody></table>
              <table className="fhirTable"><caption>Resources in this case (the expected MeasureReport is not counted)</caption><thead><tr><th>Type</th><th>Count</th></tr></thead><tbody>{summary.typeCounts.map(([type, count]) => <tr key={type}><td>{type}</td><td>{count}</td></tr>)}</tbody></table>
            </section>
          </>}
          {tab === "resources" && <div className="fhirInventory">{inventory.map((group) => <section key={group.type}><h4>{group.type} <small>{group.entries.length}</small></h4><ul>{group.entries.map((item) => <li key={item.key}><button type="button" className="fhirLink" onClick={() => openResource(item.key)}><strong>{item.key}</strong><small>{item.headline || item.file}</small></button></li>)}</ul></section>)}</div>}
          {tab === "detail" && entry && loaded && <ResourceDetail entry={entry} references={resourceReferences(loaded, entry)} onOpen={openResource} />}
        </div>
        </details>
      </main> : <main className="fhirCaseMain"><p>No test case selected.</p></main>}
    </div>
  </section></div>;
}

type Entry = NonNullable<ReturnType<typeof findResource>>;
type Reference = ReturnType<typeof resourceReferences>[number];

function ResourceDetail({ entry, references, onOpen }: { entry: Entry; references: Reference[]; onOpen: (key: string) => void }) {
  const fields = readableFields(entry.resource);
  return <article className="fhirDetail" aria-label={`${entry.type}/${entry.id}`}>
    <header><h4>{entry.type}/{entry.id}</h4><small>{entry.file}</small></header>
    <dl className="fhirFacts">{fields.status && <div><dt>Status</dt><dd>{fields.status}</dd></div>}{fields.intent && <div><dt>Intent</dt><dd>{fields.intent}</dd></div>}</dl>
    {fields.codes.length > 0 && <table className="fhirTable"><caption>Codes</caption><thead><tr><th>Where</th><th>Code system</th><th>Code</th><th>Display</th></tr></thead><tbody>{fields.codes.map((code, index) => <tr key={`${code.path}-${index}`}><td>{code.path}</td><td title={code.systemUri}>{code.system}</td><td>{code.code}</td><td>{code.display || "—"}</td></tr>)}</tbody></table>}
    {fields.dates.length > 0 && <table className="fhirTable"><caption>Dates (as written)</caption><thead><tr><th>Where</th><th>Value</th></tr></thead><tbody>{fields.dates.map((date, index) => <tr key={`${date.path}-${index}`}><td>{date.path}</td><td>{date.value}</td></tr>)}</tbody></table>}
    {references.length > 0 && <table className="fhirTable"><caption>References</caption><thead><tr><th>Where</th><th>Points to</th></tr></thead><tbody>{references.map((reference, index) => <tr key={`${reference.path}-${index}`}><td>{reference.path}</td><td>{reference.target ? <button type="button" className="fhirLink" onClick={() => onOpen(reference.target!)}>{reference.reference}</button> : <span>{reference.reference} <em>({L.unresolved})</em></span>}</td></tr>)}</tbody></table>}
    <details className="fhirRaw"><summary>{L.rawJson}</summary><pre><code>{entry.text}</code></pre></details>
  </article>;
}

// "Set aside? No: none of the 6 reasons applied.": "6 reasons" opens the KO's plain lines, each with its CQL lines. Closed by default.
type WhyItem = { text: string; cite: string | null };
function WhyAll({ all, id }: { all: { before: string; label: string; after: string; items: WhyItem[] }; id: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <p className="fhirWhyLine">{all.before}<button type="button" className="fhirWhyAll" aria-expanded={open} aria-controls={id} onClick={() => setOpen((value) => !value)}>{all.label}</button>{all.after}</p>
    {open && <ul id={id} className="fhirWhyAllList">{all.items.map((item, index) => <li key={index}>{item.text}{item.cite && <> <cite>{item.cite}</cite></>}</li>)}</ul>}
  </>;
}
