import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as X from "../app/fhir-case-explorer.js";

// Data-independent checks; they also run inside the workshop fixture. CMS108-data checks are in
// tests/fhir-case-explorer.integration.mjs (run by npm run test:regression).
const codeRoot = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, codeRoot), "utf8");
const WORKSHOP_REVISION = "e1a88935275ddf1c93c3a259c7301d1b5ba5bb5a";

function literal(source, name) {
  const value = source.match(new RegExp(`^const ${name}(?:[^=\\n]*)= *([\\s\\S]*?);$`, "m"))?.[1];
  assert.ok(value, `Missing generated data: ${name}`);
  return JSON.parse(value);
}

function objectFiles(files, id) {
  const prefix = `${id}/`;
  return { paths: Object.keys(files).filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length)), read: (path) => files[prefix + path] };
}

test("workshop KOs have no FHIR test cases, so they never get the button", () => {
  // Inside the workshop fixture (a copy without .git) the embedded data is the workshop's own;
  // elsewhere it is read from the workshop revision in Git.
  const current = read("app/generated-ko-data.ts");
  const source = current.includes('"CMS108KOf"')
    ? execFileSync("git", ["show", `${WORKSHOP_REVISION}:code/app/generated-ko-data.ts`], { cwd: codeRoot, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    : current;
  const workshop = literal(source, "objectFileOverrides");
  const ids = [...new Set(Object.keys(workshop).map((key) => key.split("/")[0]))];
  assert.ok(ids.length >= 4);
  for (const id of ids) {
    const { paths, read: readFile } = objectFiles(workshop, id);
    assert.equal(X.caseFolders(paths).size, 0, `workshop object ${id}`);
    assert.equal(X.hasFhirTestCases(paths, readFile), false, `workshop object ${id}`);
  }
});

test("discovery needs real FHIR JSON in a case folder; .madie and README.txt are ignored", () => {
  const files = { "test/cases/.madie": "{}", "test/cases/README.txt": "Case # 1 - a = A", "test/cases/a/notes.json": "{\"hello\":1}", "test/cases/b/data.txt": "x" };
  const readFile = (path) => files[path];
  assert.equal(X.hasFhirTestCases(Object.keys(files), readFile), false);
  files["test/cases/a/Patient-1.json"] = "{\"resourceType\":\"Patient\",\"id\":\"1\"}";
  assert.equal(X.hasFhirTestCases(Object.keys(files), readFile), true);
  assert.deepEqual([...X.caseFolders(Object.keys(files)).keys()], ["a"]);
});

test("the standalone carries the same module and the same wording as the server edition", () => {
  const standalone = read("outputs/Knowledge-Object-Workbench.html");
  const moduleSource = read("app/fhir-case-explorer.js").replace(/^import .*\n/gm, "").replace(/^export /gm, "").trim();
  const block = standalone.match(/\/\* FHIR_CASE_EXPLORER_START \*\/\nconst FhirCaseExplorer = \(\(\) => \{\n([\s\S]*?)\nreturn Object\.freeze\(/)?.[1];
  assert.equal(block, moduleSource, "run node scripts/sync-fhir-case-explorer.mjs");
  const view = read("app/fhir-case-explorer-view.tsx");
  for (const label of Object.keys(X.FHIR_DATA_LABELS)) {
    assert.ok(view.includes(`L.${label}`) || label === "button", `server view uses ${label}`);
    assert.ok(standalone.includes(`L.${label}`) || label === "button", `standalone view uses ${label}`);
  }
  const serverSource = `${read("app/page.tsx")}\n${view}`;
  for (const [serverText, standaloneText] of [
    ["Close FHIR test data", "Close FHIR test data"],
    ["Calendar days, start date to end date", "Calendar days, start date to end date"],
    ["Resources in this case (the expected MeasureReport is not counted)", "Resources in this case (the expected MeasureReport is not counted)"],
    ["Patient birth date", "Patient birth date"],
    ["FHIR test data`}>FHIR Data</button>", "FHIR test data\">FHIR Data</button>"],
    ['fhirData && "hasFhirData"', 'hasFhirDataStandalone(objectId)&&"has-fhir-data"'],
  ]) {
    assert.ok(serverSource.includes(serverText), `server includes ${serverText}`);
    assert.ok(standalone.includes(standaloneText), `standalone includes ${standaloneText}`);
  }
});

const counts = (ip, d, dx, n) => [["initial-population", ip], ["denominator", d], ["denominator-exclusion", dx], ["numerator", n]].map(([code, count]) => ({ code, label: code, count }));

test("expected outcome: per hospital stay, computed only from the expected counts, in the Story's words", () => {
  assert.equal(X.expectedOutcome(counts(0, 0, 0, 0)).text, "not in the measure");
  assert.equal(X.expectedOutcome(counts(1, 1, 0, 1)).text, "passed");
  assert.equal(X.expectedOutcome(counts(1, 1, 1, 0)).text, "set aside");
  assert.equal(X.expectedOutcome(counts(1, 1, 0, 0)).text, "did not pass");
  assert.equal(X.expectedOutcome(counts(2, 2, 0, 2)).text, "2 stays: 2 passed");
  assert.equal(X.expectedOutcome(counts(2, 2, 1, 1)).text, "2 stays: 1 passed, 1 set aside");
  assert.equal(X.expectedOutcome(counts(3, 3, 1, 1)).text, "3 stays: 1 passed, 1 set aside, 1 did not pass");
  assert.deepEqual(X.expectedOutcome(counts(2, 2, 0, 0)), { stays: 2, met: 0, leftOut: 0, notMet: 2, text: "2 stays: 2 did not pass" });
  // Nothing is guessed: missing or inconsistent counts give no outcome.
  for (const bad of [counts(1, 1, 0, null), counts(1, 1, 0, 1.5), counts(1, 1, 0, -1), counts(0, 1, 0, 0), counts(2, 1, 0, 1), counts(1, 1, 1, 1), []]) assert.equal(X.expectedOutcome(bad), null);
});

const item = (title, populations) => ({ id: title, number: 1, title, description: "", resourceCount: 1, populations, outcome: X.expectedOutcome(populations) });

test("title prefixes: each must agree with its case's own expected counts (the data check behind the grouped list)", () => {
  assert.deepEqual(X.titlePrefix("DENXPass SCIPGenSurgRank1Pro"), { prefix: "DENXPass", code: "denominator-exclusion", pass: true });
  assert.deepEqual(X.titlePrefix("IPFail Age"), { prefix: "IPFail", code: "initial-population", pass: false });
  assert.equal(X.titlePrefix("IPPassed"), null);
  assert.equal(X.titlePrefix("Something else"), null);
  const good = [item("IPPass A", counts(1, 1, 0, 0)), item("IPFail B", counts(0, 0, 0, 0)), item("DENEXPass C", counts(1, 1, 1, 0)), item("DENEXFail D", counts(1, 1, 0, 0)), item("NUMERPass E", counts(2, 2, 1, 1)), item("NUMERFail F", counts(1, 1, 0, 0))];
  assert.deepEqual(X.prefixDisagreements(good), []);
  // Every kind of disagreement is reported, by case, with why.
  assert.deepEqual(X.prefixDisagreements([...good, item("NUMERPass G", counts(1, 1, 0, 0))]), [{ id: "NUMERPass G", title: "NUMERPass G", why: "NUMERPass but numerator counts 0" }]);
  assert.deepEqual(X.prefixDisagreements([item("IPFail H", counts(1, 1, 0, 0))]), [{ id: "IPFail H", title: "IPFail H", why: "IPFail but initial-population counts 1" }]);
  assert.deepEqual(X.prefixDisagreements([item("Other I", counts(1, 1, 0, 0))]), [{ id: "Other I", title: "Other I", why: "no known prefix" }]);
  assert.deepEqual(X.prefixDisagreements([item("NUMERPass J", counts(1, 1, 0, null))]), [{ id: "NUMERPass J", title: "NUMERPass J", why: "no numerator count" }]);
  // The legend that used to explain prefixes is gone; the grouped list explains them in one line.
  for (const gone of ["prefixLegend", "PREFIX_NOTEBOOK"]) assert.equal(gone in X, false, gone);
  for (const gone of ["legendTitle", "legendIntro", "legendCheck", "legendPrefix", "legendPopulation", "legendCases", "legendQuotes"]) assert.equal(gone in X.FHIR_DATA_LABELS, false, gone);
  assert.equal(X.FHIR_DATA_LABELS.descriptionLine, "CMS's description:");
});

test("the standalone FHIR view inserts outcomes and legend values only through escapeHtml", () => {
  const view = read("outputs/Knowledge-Object-Workbench.html").match(/\/\* FHIR_DATA_VIEW_START[\s\S]*?\/\* FHIR_DATA_VIEW_END \*\//)[0];
  // Function results: always inside e(...), never inserted bare.
  for (const call of ["X.caseListLine(item)", "headline", "fact.label", "fact.text", "fact.tail", "expected.description", "L.descriptionLine", "L.recordsLine", "L.factsTitle", "L.showCounts", "L.showRecords", "L.whyTitle", "why.noStay", "why.intro", "stay.heading", "stay.result", "line.text", "reason.text", "reason.cite", "line.all.before", "line.all.label", "line.all.after", "group.heading", "KoStory.STORY_LABELS.legendShort", "why.answerKey", "why.known.label", "why.known.text", "why.known.source", "why.footer"]) {
    assert.ok(view.includes(`\${e(${call})}`), `${call} is shown escaped`);
    assert.ok(!view.includes(`\${${call}}`), `${call} is never shown unescaped`);
  }
  for (const value of ["selected.outcome.text", "L.outcome", "item.text", "item.cite"]) {
    const uses = [...view.matchAll(new RegExp(`\\$\\{([^{}\`]*\\b${value.replace(/\./g, "\\.")}\\b[^{}\`]*)\\}`, "g"))].map((match) => match[1]);
    assert.ok(uses.length, `${value} is shown`);
    for (const use of uses) assert.equal(use, `e(${value})`, `${value} is escaped`);
  }
});

// A small case shaped like a MADiE case: one patient, two inpatient stays, an ED visit, and records with and without names.
const caseOf = (resources) => ({ id: "c", resources: resources.map((resource) => ({ type: resource.resourceType, id: resource.id, file: `${resource.resourceType}-${resource.id}.json`, path: "", text: JSON.stringify(resource), resource })), expected: null, extraExpectedReports: [], problems: [] });
const listsOf = (entries) => new Map(entries);

test("headline: one sentence from the answer key's counts, in the Story's words", () => {
  const headline = (number, populations) => X.caseHeadline({ number, outcome: X.expectedOutcome(populations) });
  assert.equal(headline(114, counts(1, 1, 0, 0)), "Test patient #114: 1 hospital stay. CMS's answer key says it did not pass.");
  assert.equal(headline(1, counts(1, 1, 0, 1)), "Test patient #1: 1 hospital stay. CMS's answer key says it passed.");
  assert.equal(headline(2, counts(1, 1, 1, 0)), "Test patient #2: 1 hospital stay. CMS's answer key says it was set aside.");
  assert.equal(headline(97, counts(2, 2, 1, 1)), "Test patient #97: 2 hospital stays. CMS's answer key says 1 passed and 1 was set aside.");
  assert.equal(headline(3, counts(3, 3, 1, 1)), "Test patient #3: 3 hospital stays. CMS's answer key says 1 passed, 1 was set aside and 1 did not pass.");
  assert.equal(headline(7, counts(0, 0, 0, 0)), "Test patient #7: no hospital stay that this measure counts, per CMS's answer key.");
  assert.equal(headline(null, counts(1, 1, 0, 1)), "Test patient (no number): 1 hospital stay. CMS's answer key says it passed.");
  assert.equal(X.caseHeadline({ number: 5, outcome: null }), null, "no counts, no sentence");
  assert.equal(X.caseListLine({ number: 5, outcome: null, title: "IPPass X" }), "5 · no answer key · IPPass X");
});

test("facts: only what the resources hold, each naming its records; a coded fact leads with its code lists' names, its codes in a grey tail", () => {
  const patient = { resourceType: "Patient", id: "p", birthDate: "1975-01-02" };
  const stay = (id, start, end) => ({ resourceType: "Encounter", id, class: { code: "IMP", display: "inpatient encounter" }, period: { start, end } });
  const loaded = caseOf([
    patient, stay("e1", "2026-04-01T08:00:00Z", "2026-04-05T08:15:00Z"), stay("e2", "2026-11-01T08:00:00Z", "2026-11-26T08:15:00Z"),
    { resourceType: "Encounter", id: "ed", class: { code: "EMER", display: "emergency" }, period: { start: "2026-03-31T09:00:00Z" } },
    { resourceType: "Condition", id: "c1", code: { coding: [{ system: "http://snomed.info/sct", code: "1", display: "Stroke" }] } },
    { resourceType: "Claim", id: "cl", diagnosis: [{ diagnosisReference: { reference: "Condition/c1" }, type: [{ coding: [{ code: "principal" }] }] }] },
    { resourceType: "MedicationAdministration", id: "m1", status: "completed", medicationCodeableConcept: { coding: [{ system: "http://www.nlm.nih.gov/research/umls/rxnorm", code: "200" }] }, effectivePeriod: { start: "2026-11-01T09:00:00Z" } },
    { resourceType: "MedicationAdministration", id: "m2", status: "not-done", medicationCodeableConcept: { coding: [{ system: "http://www.nlm.nih.gov/research/umls/rxnorm", code: "999" }] }, statusReason: [{ coding: [{ code: "r", display: "Refused" }] }] },
    { resourceType: "ServiceRequest", id: "s1", doNotPerform: true, code: { coding: [{ code: "d", display: "Foot pump" }] }, extension: [{ url: "http://x/qicore-doNotPerformReason", valueCodeableConcept: { coding: [{ code: "r", display: "Refused" }] } }] },
    { resourceType: "Observation", id: "o1", code: { coding: [{ system: "http://loinc.org", code: "34714-6" }] }, valueQuantity: { value: 3, unit: "{INR}" }, effectiveDateTime: "2026-11-01T09:00:00Z" },
    // A real unit is kept; the file's display moves to the tail when a code list name leads.
    { resourceType: "Observation", id: "o2", code: { coding: [{ system: "http://loinc.org", code: "2160-0", display: "Creatinine [Mass/volume]" }] }, valueQuantity: { value: 1.2, unit: "mg/dL" } },
    // Several codes: every list that holds one leads (each once); a code in no list is marked in the tail.
    { resourceType: "Condition", id: "c2", code: { coding: [
      { system: "http://hl7.org/fhir/sid/icd-10-cm", code: "I48.0", display: "Paroxysmal atrial fibrillation" },
      { system: "http://snomed.info/sct", code: "5370000" },
      { system: "http://hl7.org/fhir/sid/icd-9-cm", code: "427.31" },
    ] }, onsetDateTime: "2026-10-09T08:00:00Z" },
  ]);
  const lists = listsOf([
    ["http://www.nlm.nih.gov/research/umls/rxnorm|200", ["Heparin"]], ["http://loinc.org|34714-6", ["INR"]], ["http://loinc.org|2160-0", ["Creatinine"]],
    ["http://hl7.org/fhir/sid/icd-10-cm|I48.0", ["Atrial Fibrillation or Flutter"]], ["http://snomed.info/sct|5370000", ["Atrial Fibrillation or Flutter", "Heart Rhythm"]],
  ]);
  assert.deepEqual(X.caseFacts(loaded, lists).map(({ label, text, tail, sources }) => [label, text, tail, sources]), [
    ["Age at admission", "51 at admission on 2026-04-01 and 2026-11-01 (born 1975-01-02)", null, ["Patient/p", "Encounter/e1", "Encounter/e2"]],
    ["Hospital stay in the records", "2026-04-01 to 2026-04-05, 4 calendar days", null, ["Encounter/e1"]],
    ["Hospital stay in the records", "2026-11-01 to 2026-11-26, 25 calendar days", null, ["Encounter/e2"]],
    ["Other visit", "emergency, 2026-03-31", null, ["Encounter/ed"]],
    // In no list, with a display: the display leads.
    ["Main diagnosis", "Stroke", "1 (SNOMED CT) not in the included code lists", ["Condition/c1"]],
    ["Diagnosis", "Atrial Fibrillation or Flutter; Heart Rhythm, on 2026-10-09", "Paroxysmal atrial fibrillation · I48.0 (ICD-10-CM), 5370000 (SNOMED CT) · 427.31 (http://hl7.org/fhir/sid/icd-9-cm) not in the included code lists", ["Condition/c2"]],
    // In a list, no display: the list's name leads.
    ["Medicine given", "Heparin, on 2026-11-01", "200 (RxNorm)", ["MedicationAdministration/m1"]],
    // In no list and no display: it says so.
    ["Medicine not given", "not in the included code lists; reason: Refused", "999 (RxNorm) · r not in the included code lists", ["MedicationAdministration/m2"]],
    ["Ordered not to be done", "Foot pump; reason: Refused", "d not in the included code lists · r not in the included code lists", ["ServiceRequest/s1"]],
    // A curly-brace unit is a label, not a unit: dropped.
    ["Test", "INR, result 3, on 2026-11-01", "34714-6 (LOINC)", ["Observation/o1"]],
    ["Test", "Creatinine, result 1.2 mg/dL", "Creatinine [Mass/volume] · 2160-0 (LOINC)", ["Observation/o2"]],
  ]);
});

test("facts: a missing field leaves its fact out instead of guessing", () => {
  // No birth date: no age. A stay with no start: no stay line. A condition without a principal mark is just "Diagnosis".
  const loaded = caseOf([
    { resourceType: "Patient", id: "p" },
    { resourceType: "Encounter", id: "e", class: { code: "IMP" }, period: {} },
    { resourceType: "Condition", id: "c", code: { coding: [{ code: "1", display: "Stroke" }] } },
  ]);
  assert.deepEqual(X.caseFacts(loaded).map((fact) => [fact.label, fact.text, fact.tail]), [["Diagnosis", "Stroke", "1 not in the included code lists"]]);
  assert.equal(X.ageOn("1975-01-02", "2026-01-01"), 50);
  assert.equal(X.ageOn("1975-01-02", "2026-01-02"), 51);
  assert.equal(X.ageOn("", "2026-01-02"), null);
});

// A tiny KO with a recorded per-stay run, shaped like src/cli/run_cms108.js --why output.
const whyKo = (stays, extra = {}) => {
  const files = {
    "src/cli/evaluation-config.json": JSON.stringify({ includedTerminology: { terminology: "t", declaredIn: "src/cli/known.json" }, recordedResults: [{ file: "why.json", terminology: "t" }] }),
    "src/cli/known.json": JSON.stringify({ terminologies: { t: { known_mismatches: [{ case_id: "c", reason: "A declared reason." }] } } }, null, 2),
    "why.json": JSON.stringify({ terminology: "t", parts: { setAsideBy: { parts: [{ name: "Short" }, { name: "Comfort" }] }, passedBy: { parts: [{ name: "Given" }] } }, cases: [{ case_id: "c", stays }] }),
    "docs/library-roles.json": JSON.stringify({ walkthrough: { exclusions: [{ name: "Short", plain: "The stay was short.", definedAt: "main:1-2" }] }, numeratorPaths: { paths: [{ name: "Given", plain: "Medicine was given.", definedAt: "main:3" }] } }),
    ...extra,
  };
  return X.whyIndex(Object.keys(files), (path) => files[path]);
};
const pops = (dx, n) => ({ "initial-population": true, denominator: true, "denominator-exclusion": dx, numerator: n });
const encounter = caseOf([{ resourceType: "Encounter", id: "e1", class: { code: "IMP" }, period: { start: "2026-04-01T08:00:00Z", end: "2026-04-05T08:00:00Z" } }]);
const whyItem = (populations) => ({ id: "c", outcome: X.expectedOutcome(populations) });

test("why it landed here: per stay, the named parts the run reports, in the KO's plain words", () => {
  const passed = X.caseWhy(whyKo([{ stay: "Encounter/e1", populations: pops(false, true), setAsideBy: [], passedBy: ["Given"] }]), whyItem(counts(1, 1, 0, 1)), encounter);
  assert.deepEqual(passed.stays, [{ stay: "Encounter/e1", heading: "Stay 2026-04-01 to 2026-04-05", result: "Result: passed.", lines: [{ text: "Passed, because:", reasons: [{ text: "Medicine was given.", cite: "main:3" }] }] }]);
  assert.equal(passed.answerKey, "CMS's answer key agrees.");
  assert.equal(passed.known, null);
  // A part with no plain line in the KO is shown by its own name, never reworded.
  const aside = X.caseWhy(whyKo([{ stay: "Encounter/e1", populations: pops(true, false), setAsideBy: ["Short", "Comfort"], passedBy: [] }]), whyItem(counts(1, 1, 1, 0)), encounter);
  assert.deepEqual(aside.stays[0].lines, [{ text: "Set aside, because:", reasons: [{ text: "The stay was short.", cite: "main:1-2" }, { text: "Comfort", cite: null }] }]);
  const neither = X.caseWhy(whyKo([{ stay: "Encounter/e1", populations: pops(false, false), setAsideBy: [], passedBy: [] }]), whyItem(counts(1, 1, 1, 0)), encounter);
  assert.deepEqual(neither.stays[0].lines.map((line) => line.text), ["Set aside? No: none of the 2 reasons applied.", "Passed? No: none of the 1 ways to pass applied."]);
  // "2 reasons" opens the run's own parts in the KO's plain words, so the count and the list agree; a part without a plain line keeps its name.
  assert.deepEqual(neither.stays[0].lines.map((line) => line.all), [
    { before: "Set aside? No: none of the ", label: "2 reasons", after: " applied.", items: [{ text: "The stay was short.", cite: "main:1-2" }, { text: "Comfort", cite: null }] },
    { before: "Passed? No: none of the ", label: "1 ways to pass", after: " applied.", items: [{ text: "Medicine was given.", cite: "main:3" }] },
  ]);
  for (const line of neither.stays[0].lines) assert.equal(`${line.all.before}${line.all.label}${line.all.after}`, line.text);
  assert.equal(neither.answerKey, "This run differs from CMS's answer key, which says it was set aside.");
  assert.deepEqual(neither.known, { label: "Known difference, declared by this knowledge object:", text: "A declared reason.", source: "src/cli/known.json:7" });
  const none = X.caseWhy(whyKo([]), whyItem(counts(0, 0, 0, 0)), encounter);
  assert.deepEqual(none, { intro: null, noStay: "No stay qualified for this measure in this run.", stays: [], answerKey: null, known: null, footer: null });
});

test("why it landed here is not shown when a stay is both set aside and passed, or the run disagrees with itself", () => {
  const both = whyKo([{ stay: "Encounter/e1", populations: pops(true, true), setAsideBy: ["Short"], passedBy: ["Given"] }]);
  assert.equal(X.caseWhy(both, whyItem(counts(1, 1, 1, 0)), encounter), null);
  const noParts = whyKo([{ stay: "Encounter/e1", populations: pops(true, false), setAsideBy: [], passedBy: [] }]);
  assert.equal(X.caseWhy(noParts, whyItem(counts(1, 1, 1, 0)), encounter), null);
  // No recorded per-stay run for the included code lists: no section.
  assert.equal(whyKo([], { "src/cli/evaluation-config.json": JSON.stringify({ includedTerminology: { terminology: "t", declaredIn: "src/cli/known.json" }, recordedResults: [] }) }), null);
  assert.equal(X.caseWhy(null, whyItem(counts(1, 1, 0, 1)), encounter), null);
});
