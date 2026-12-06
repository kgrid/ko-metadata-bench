import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as X from "../app/ko-config-explorer.js";

// Data-independent checks; they also run inside the workshop fixture. CMS108-data checks are in
// tests/ko-config-explorer.integration.mjs (run by npm run test:regression).
const codeRoot = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, codeRoot), "utf8");
const WORKSHOP_REVISION = "e1a88935275ddf1c93c3a259c7301d1b5ba5bb5a";

function literal(source, name) {
  const value = source.match(new RegExp(`^const ${name}(?:[^=\\n]*)= *([\\s\\S]*?);$`, "m"))?.[1];
  assert.ok(value, `Missing generated data: ${name}`);
  return JSON.parse(value);
}

const valueSet = (url, title, codes, total) => JSON.stringify({
  resourceType: "ValueSet", url, title, version: "1",
  expansion: { ...(total === undefined ? {} : { total }), contains: codes.map((code) => ({ system: "http://example.org/cs", code })) },
});
const thousand = Array.from({ length: 1000 }, (_, index) => `C${index}`);
const files = {
  "vs/a.json": valueSet("http://example.org/vs/a", "Cut short", thousand, 3608),
  "vs/b.json": valueSet("http://example.org/vs/b", "Exactly a thousand", thousand, 1000),
  "vs/c.json": valueSet("http://example.org/vs/c", "No total", thousand),
  "vs/d.json": valueSet("http://example.org/vs/d", "Small", ["X1", "X2"], 2),
  "vs/notes.json": "{\"hello\":1}",
  "vs/nested/e.json": valueSet("http://example.org/vs/e", "Nested", ["N1"], 1),
};
const catalog = X.valueSetCatalog(Object.keys(files), (path) => files[path], "vs");

test("truncation is detected only by a declared total larger than the codes listed", () => {
  assert.deepEqual(catalog.map((item) => [item.title, item.listed, item.total, item.status]), [
    ["Cut short", 1000, 3608, "truncated"],
    ["Exactly a thousand", 1000, 1000, "complete"],
    ["No total", 1000, null, "total not declared"],
    ["Small", 2, 2, "complete"],
  ]);
});

test("a miss in a truncated copy is worded as not evidence of absence from the full value set", () => {
  const miss = X.lookupCode(catalog, "0F150D3");
  assert.deepEqual(miss.found, []);
  assert.equal(miss.summary, "0F150D3 is not listed in any of the 4 included value sets.");
  assert.deepEqual(miss.truncatedMisses.map((item) => item.text), [
    "Cut short: not among the 1,000 codes this copy lists of 3,608; absence here does not show the code is outside the full value set.",
  ]);
  const hit = X.lookupCode(catalog, "X2");
  assert.deepEqual(hit.found.map((item) => item.title), ["Small"]);
  assert.equal(hit.summary, "X2 is listed in 1 of the 4 included value sets.");
  assert.equal(X.lookupCode(catalog, "C5", "http://other.org").found.length, 0, "a system, when given, must match");
  assert.deepEqual(X.searchValueSets(catalog, "example.org/vs/d").map((item) => item.title), ["Small"]);
});

test("the CONFIG button needs a declared evaluation-config.json; workshop KOs have none", () => {
  const declared = { [X.CONFIG_FILE]: JSON.stringify({ calculation: { reportType: "individual" }, measurementPeriod: {} }) };
  assert.equal(X.hasEvaluationConfig(Object.keys(declared), (path) => declared[path]), true);
  const incomplete = { [X.CONFIG_FILE]: "{\"engine\":{}}" };
  assert.equal(X.hasEvaluationConfig(Object.keys(incomplete), (path) => incomplete[path]), false);
  const current = read("app/generated-ko-data.ts");
  const source = current.includes('"CMS108KOf"')
    ? execFileSync("git", ["show", `${WORKSHOP_REVISION}:code/app/generated-ko-data.ts`], { cwd: codeRoot, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    : current;
  const workshop = literal(source, "objectFileOverrides");
  const ids = [...new Set(Object.keys(workshop).map((key) => key.split("/")[0]))];
  assert.ok(ids.length >= 4);
  for (const id of ids) {
    const paths = Object.keys(workshop).filter((key) => key.startsWith(`${id}/`)).map((key) => key.slice(id.length + 1));
    assert.equal(X.hasEvaluationConfig(paths, (path) => workshop[`${id}/${path}`]), false, `workshop object ${id}`);
  }
});

test("source lines point at the line that holds the value", () => {
  const text = "{\n  \"a\": 1,\n  \"version\": \"2.0\"\n}";
  assert.equal(X.lineOf(text, /"version"\s*:\s*"2\.0"/), 3);
  assert.equal(X.lineOf(text, "\"missing\""), null);
  assert.equal(X.sourceText({ file: "x.json", line: 3 }), "x.json:3");
  assert.equal(X.sourceText({ file: "", line: null }), "not declared");
});

test("both editions carry the same module and wording, and no control for full VSAC expansions", () => {
  const standalone = read("outputs/Knowledge-Object-Workbench.html");
  const moduleSource = read("app/ko-config-explorer.js").replace(/^import .*\n/gm, "").replace(/^export /gm, "").trim();
  const block = standalone.match(/\/\* KO_CONFIG_EXPLORER_START \*\/\nconst KoConfigExplorer = \(\(\) => \{\n([\s\S]*?)\nreturn Object\.freeze\(/)?.[1];
  assert.equal(block, moduleSource, "run node scripts/sync-ko-config-explorer.mjs");
  const view = read("app/ko-config-explorer-view.tsx");
  const standaloneView = standalone.match(/\/\* KO_CONFIG_VIEW_START[\s\S]*?\/\* KO_CONFIG_VIEW_END \*\//)?.[0];
  assert.ok(standaloneView, "standalone CONFIG renderer present");
  for (const label of Object.keys(X.CONFIG_LABELS).filter((name) => name !== "button")) {
    assert.ok(view.includes(`L.${label}`), `server view uses ${label}`);
    assert.ok(standaloneView.includes(`L.${label}`), `standalone view uses ${label}`);
  }
  for (const [serverText, standaloneText] of [
    ["Close evaluation configuration", "Close evaluation configuration"],
    ["evaluation configuration`}>Config</button>", "evaluation configuration\">Config</button>"],
    ['configPanel && "hasConfig"', 'hasConfigPanelStandalone(objectId)&&"has-config"'],
    ["Truncated (declared total larger than the codes listed)", "Truncated (declared total larger than the codes listed)"],
    ["Files and checksums (none of these files is in this package)", "Files and checksums (none of these files is in this package)"],
  ]) {
    assert.ok(`${read("app/page.tsx")}\n${view}`.includes(serverText), `server includes ${serverText}`);
    assert.ok(standalone.includes(standaloneText), `standalone includes ${standaloneText}`);
  }
  const code = (source) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, ""); // comments may describe what is absent
  for (const [name, source] of [["server view", code(view)], ["standalone view", code(standaloneView)], ["module", code(moduleSource)]]) {
    assert.ok(source.length > 2000, `${name} still has its code after removing comments`);
    assert.doesNotMatch(source, /type=["']?file|<select|showOpenFilePicker|FileReader|\bupload\b|\bimport (?:VSAC|value sets)\b/i, `${name} offers no file, select, upload or import control`);
  }
});

test("each tab's top sentence and the Settings summary come from the model; a value not declared drops its line", () => {
  const model = {
    engine: { package: "engine-x", version: "2.0" },
    measurementPeriod: { caseCount: 3, casePeriods: [{ start: "2026-01-01", end: "2026-12-31", count: 3 }] },
    included: { terminology: "copies", name: "CMS's public copies", valueSetCount: 4, truncated: [{}] },
    results: [{ terminology: "other", matches: 1, rows: 3 }, { terminology: "copies", matches: 2, rows: 3 }],
  };
  assert.deepEqual(X.settingsSummary(model), [
    ["Engine", "engine-x 2.0"],
    ["Year", "each test case's own period: 2026-01-01 to 2026-12-31 (3 of 3)"],
    ["Code lists", "4 included, CMS's copies; 1 cut short"],
    ["Result", "2 of 3 test cases match CMS's answer key"],
  ]);
  const bare = { ...model, engine: { package: "" }, measurementPeriod: { caseCount: 0, casePeriods: [] }, included: { ...model.included, name: "Local copies" }, results: [] };
  assert.deepEqual(X.settingsSummary(bare), [["Code lists", "4 included; 1 cut short"]]);
  assert.equal(X.terminologyTopText({ truncated: [{}, {}, {}] }), "The lists of medical codes the rules check against; 3 are cut short.");
  assert.equal(X.terminologyTopText({ truncated: [{}] }), "The lists of medical codes the rules check against; 1 is cut short.");
  assert.equal(X.terminologyTopText({ truncated: [] }), "The lists of medical codes the rules check against; none is cut short.");
  assert.equal(X.CONFIG_LABELS.topOverview, "How our run was set up: which engine, which year, which code lists.");
  assert.equal(X.CONFIG_LABELS.topDependency, "Why the full code lists aren't included, and how to get them.");
  assert.equal(X.CONFIG_LABELS.showDetails, "Show details");
});

test("a recorded result shows a match count only when it is a table of test cases", () => {
  assert.equal(X.resultText({ label: "Run", matches: 2, rows: 3 }), "Run: 2/3");
  assert.equal(X.resultText({ label: "Per-stay results", matches: null, rows: null }), "Per-stay results");
});
