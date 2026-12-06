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

test("expected outcome: per hospital stay, computed only from the expected counts", () => {
  assert.equal(X.expectedOutcome(counts(0, 0, 0, 0)).text, "not in the measure");
  assert.equal(X.expectedOutcome(counts(1, 1, 0, 1)).text, "1 stay: 1 met, 0 left out, 0 not met");
  assert.equal(X.expectedOutcome(counts(1, 1, 1, 0)).text, "1 stay: 0 met, 1 left out, 0 not met");
  assert.equal(X.expectedOutcome(counts(1, 1, 0, 0)).text, "1 stay: 0 met, 0 left out, 1 not met");
  assert.equal(X.expectedOutcome(counts(2, 2, 0, 2)).text, "2 stays: 2 met, 0 left out, 0 not met");
  assert.equal(X.expectedOutcome(counts(2, 2, 1, 1)).text, "2 stays: 1 met, 1 left out, 0 not met");
  assert.deepEqual(X.expectedOutcome(counts(2, 2, 0, 0)), { stays: 2, met: 0, leftOut: 0, notMet: 2, text: "2 stays: 0 met, 0 left out, 2 not met" });
  // Nothing is guessed: missing or inconsistent counts give no outcome.
  for (const bad of [counts(1, 1, 0, null), counts(1, 1, 0, 1.5), counts(1, 1, 0, -1), counts(0, 1, 0, 0), counts(2, 1, 0, 1), counts(1, 1, 1, 1), []]) assert.equal(X.expectedOutcome(bad), null);
});

const notebook = ["# Notebook", "", "**One part is my judgment, not CMS's data:** which part. CMS's files only give the series (for example \"NUMERPass\"), which says which population a case is about but not which part of it.", "", "\"In\" means the case expects the stay to be counted in that population, \"out\" means it expects it not to be. Having both shows the rule is tested from both sides."].join("\n");
const item = (title, populations) => ({ id: title, number: 1, title, description: "", resourceCount: 1, populations, outcome: X.expectedOutcome(populations) });

test("title prefixes: the legend appears only when every case's prefix agrees with its counts and the KO's lines can be quoted", () => {
  assert.deepEqual(X.titlePrefix("DENXPass SCIPGenSurgRank1Pro"), { prefix: "DENXPass", code: "denominator-exclusion", pass: true });
  assert.deepEqual(X.titlePrefix("IPFail Age"), { prefix: "IPFail", code: "initial-population", pass: false });
  assert.equal(X.titlePrefix("IPPassed"), null);
  assert.equal(X.titlePrefix("Something else"), null);
  const good = [item("IPPass A", counts(1, 1, 0, 0)), item("IPFail B", counts(0, 0, 0, 0)), item("DENEXPass C", counts(1, 1, 1, 0)), item("DENEXFail D", counts(1, 1, 0, 0)), item("NUMERPass E", counts(2, 2, 1, 1)), item("NUMERFail F", counts(1, 1, 0, 0))];
  const legend = X.prefixLegend(good, notebook);
  assert.deepEqual(legend.rows.map((row) => [row.prefix, row.label, row.cases]), [["IPPass", "Initial Population", 1], ["IPFail", "Initial Population", 1], ["DENEXPass", "Denominator Exclusions", 1], ["DENEXFail", "Denominator Exclusions", 1], ["NUMERPass", "Numerator", 1], ["NUMERFail", "Numerator", 1]]);
  assert.deepEqual(legend.quotes, [
    { text: "CMS's files only give the series (for example \"NUMERPass\"), which says which population a case is about but not which part of it.", cite: `${X.PREFIX_NOTEBOOK}:3` },
    { text: "\"In\" means the case expects the stay to be counted in that population, \"out\" means it expects it not to be. Having both shows the rule is tested from both sides.", cite: `${X.PREFIX_NOTEBOOK}:5` },
  ]);
  // Any disagreement, unknown prefix, missing count or missing KO wording hides the legend.
  assert.equal(X.prefixLegend([...good, item("NUMERPass G", counts(1, 1, 0, 0))], notebook), null);
  assert.equal(X.prefixLegend([...good, item("IPFail H", counts(1, 1, 0, 0))], notebook), null);
  assert.equal(X.prefixLegend([...good, item("Other I", counts(1, 1, 0, 0))], notebook), null);
  assert.equal(X.prefixLegend([...good, item("NUMERPass J", counts(1, 1, 0, null))], notebook), null);
  assert.equal(X.prefixLegend(good, notebook.replace("which says which population a case is about", "which says something")), null);
  assert.equal(X.prefixLegend(good, notebook.replace("\"In\" means", "In means")), null);
  assert.equal(X.prefixLegend(good, undefined), null);
  assert.equal(X.prefixLegend([], notebook), null);
  assert.match(X.FHIR_DATA_LABELS.legendIntro, /names the population a case tests/);
  assert.match(X.FHIR_DATA_LABELS.legendIntro, /“Pass” does not mean the care standard was met\./);
});

test("the standalone FHIR view inserts outcomes and legend values only through escapeHtml", () => {
  const view = read("outputs/Knowledge-Object-Workbench.html").match(/\/\* FHIR_DATA_VIEW_START[\s\S]*?\/\* FHIR_DATA_VIEW_END \*\//)[0];
  for (const value of ["item.outcome.text", "selected.outcome.text", "L.outcome", "L.legendTitle", "L.legendIntro", "L.legendPrefix", "L.legendPopulation", "L.legendCases", "L.legendCheck", "L.legendQuotes", "row.prefix", "row.label", "row.cases", "item.text", "item.cite"]) {
    const uses = [...view.matchAll(new RegExp(`\\$\\{([^{}\`]*\\b${value.replace(/\./g, "\\.")}\\b[^{}\`]*)\\}`, "g"))].map((match) => match[1]);
    assert.ok(uses.length, `${value} is shown`);
    for (const use of uses) assert.equal(use, `e(${value})`, `${value} is escaped`);
  }
});
