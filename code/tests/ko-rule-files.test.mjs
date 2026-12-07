import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as X from "../app/ko-rule-files.js";

// Data-independent checks; they also run inside the workshop fixture. CMS108-data checks are in
// tests/ko-rule-files.integration.mjs (run by npm run test:regression).
const codeRoot = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, codeRoot), "utf8");
const WORKSHOP_REVISION = "e1a88935275ddf1c93c3a259c7301d1b5ba5bb5a";

function literal(source, name) {
  const value = source.match(new RegExp(`^const ${name}(?:[^=\\n]*)= *([\\s\\S]*?);$`, "m"))?.[1];
  assert.ok(value, `Missing generated data: ${name}`);
  return JSON.parse(value);
}

const base64 = (text) => Buffer.from(text, "utf8").toString("base64");
const library = (name, includes, elm = null) => JSON.stringify({
  resourceType: "Library", name, url: `http://example.org/Library/${name}`,
  content: [
    { contentType: "text/cql", data: base64(`library ${name} version '1'\r\n\r\n${includes.map((item) => `include ${item} version '1' called ${item === "Report" ? "R" : item}`).join("\r\n")}\r\n`) },
    ...(elm ? [{ contentType: "application/elm+json", data: base64(JSON.stringify(elm)) }] : []),
  ],
});
// The main library's ELM: 3 FHIRHelpers references, one nested; one inside an annotation, which does not count.
const mainElm = { library: {
  includes: { def: [{ localIdentifier: "FHIRHelpers", path: "FHIRHelpers" }, { localIdentifier: "R", path: "Report" }] },
  statements: { def: [
    { name: "A", expression: { type: "FunctionRef", libraryName: "FHIRHelpers", name: "ToConcept", operand: [{ type: "FunctionRef", libraryName: "FHIRHelpers", name: "ToValue" }] } },
    { name: "B", expression: { type: "ExpressionRef", libraryName: "R", name: "SDE Sex" }, annotation: [{ type: "FunctionRef", libraryName: "FHIRHelpers", name: "ToString" }] },
    { name: "C", expression: { type: "FunctionRef", libraryName: "FHIRHelpers", name: "ToInterval" } },
  ] },
} };
const panel = (label, extra = {}) => ({ label, usesFor: `${label} uses`, withoutIt: `${label} gone.`, sources: ["main:1"], ...extra });
const entry = (name, extra = {}) => ({ library: name, panel: panel(name), definitionsUsed: [{ name: `${name}Def` }], ...extra });

// Shaped like CMS108: the main library includes all 6; the shared ones include each other down to FHIRHelpers.
function fixture({ declared = ["Main", "Topic", "Steward", "Hospital", "Helpers", "FHIRHelpers", "Report"], rulesPanel = {}, walkthrough = true, cmsId = "108FHIR", status = {}, box = false } = {}) {
  const tree = {
    Main: ["Hospital", "Helpers", "FHIRHelpers", "Report", "Steward", "Topic"],
    Topic: ["FHIRHelpers", "Helpers", "Hospital"],
    Steward: ["FHIRHelpers", "Hospital", "Helpers", "Report"],
    Hospital: ["FHIRHelpers", "Helpers"],
    Helpers: ["FHIRHelpers"],
    Report: ["FHIRHelpers"],
    FHIRHelpers: [],
  };
  const files = {
    "src/measure/M.json": JSON.stringify({ resourceType: "Measure", library: ["http://example.org/Library/Main|1"], identifier: cmsId ? [{ system: "https://madie.cms.gov/measure/cmsId", value: cmsId }] : [] }),
    "docs/library-roles.json": JSON.stringify({
      libraries: declared.map((name) => name === "Main"
        ? entry(name, { populationMap: [{ name: "Initial Population" }], panel: panel("Main", { usesFor: "the {exclusionCount} exclusions" }) })
        : name === "FHIRHelpers" ? entry(name, { panel: panel("Readers", { usesFor: "added {translatorConversions} times" }) }) : entry(name, status[name] ? { status: { usedByAPopulation: status[name] } } : {})),
      ...(walkthrough ? { walkthrough: { exclusions: [{}, {}, {}] } } : {}),
      rulesPanel: { intro: "1 file has its own rules. The other {sharedFiles} are shared.", splitReason: null, splitReasonNote: "No reason is documented.", removeAnyFile: "Remove one and it won't run; it loads all {sharedFiles}.", ...rulesPanel },
    }),
  };
  for (const [name, includes] of Object.entries(tree)) files[`src/library/${name}.json`] = library(name, includes, name === "Main" ? mainElm : null);
  if (box) {
    // The included terminology: 3 value sets, 1 of them listing fewer codes than its declared total; a README and a nested file are not counted.
    files["src/cli/evaluation-config.json"] = JSON.stringify({ includedTerminology: { terminology: "copies", declaredIn: "src/cli/known.json" } });
    files["src/cli/known.json"] = JSON.stringify({ terminologies: { copies: { path: "vs/copies" } } });
    const valueSet = (id, total, listed) => JSON.stringify({ resourceType: "ValueSet", url: `http://example.org/ValueSet/${id}`, expansion: { total, contains: Array.from({ length: listed }, (_, n) => ({ code: String(n) })) } });
    files["vs/copies/a.json"] = valueSet("a", 2, 2);
    files["vs/copies/b.json"] = valueSet("b", 5, 3);
    files["vs/copies/c.json"] = valueSet("c", 1, 1);
    files["vs/copies/README.md"] = "notes";
    files["vs/copies/old/d.json"] = valueSet("d", 1, 1);
    const roles = JSON.parse(files["docs/library-roles.json"]);
    roles.files = { measure: "src/measure/M.json" };
    Object.assign(roles.rulesPanel, {
      coverSheet: { file: "src/measure/M.json", label: "Cover sheet", usesFor: "which rule file to start from", withoutIt: "nothing runs.", lines: "measure:1-3", sources: ["measure:1"] },
      codeLists: { label: "Code lists", usesFor: "{codeListCount} lists; {cutShortCount} cut short", withoutIt: "no code is recognised.", sources: [] },
      runLine: "A program runs the {ruleFileCount} files on each patient.",
    });
    files["docs/library-roles.json"] = JSON.stringify(roles);
  }
  return { paths: Object.keys(files), read: (path) => files[path] };
}
const build = (options) => { const { paths, read: readFile } = fixture(options); return X.buildRuleFilesModel(paths, readFile); };

test("rows go from the measure's own file to the most general, by the include statements", () => {
  const model = build();
  assert.deepEqual(model.rows.map((row) => row.library), ["Main", "Topic", "Steward", "Hospital", "Report", "Helpers", "FHIRHelpers"]);
  assert.equal(model.rows[0].main, true);
  assert.ok(model.rows.slice(1).every((row) => !row.main));
  assert.ok(model.rows.every((row) => row.counted), "without a KO \"no\", every file is in the counting line");
});

test("a file the KO marks as used by no population goes last, below the others, which keep their order", () => {
  const model = build({ status: { Topic: "no, only by the Measure's supplemental data entries", Hospital: "yes" } });
  assert.deepEqual(model.rows.map((row) => row.library), ["Main", "Steward", "Hospital", "Report", "Helpers", "FHIRHelpers", "Topic"]);
  assert.deepEqual(model.rows.map((row) => row.counted), [true, true, true, true, true, true, false]);
  assert.equal(X.RULE_FILES_LABELS.notCounted, "Packaged, but not used for counting");
});

test("the cover sheet comes first and the code lists after the files that count, before the ones that do not", () => {
  const model = build({ box: true, status: { Topic: "no, only reporting" } });
  assert.deepEqual(model.rows.map((row) => row.key), ["coverSheet", "Main", "Steward", "Hospital", "Report", "Helpers", "FHIRHelpers", "codeLists", "Topic"]);
  assert.deepEqual(model.rows.map((row) => row.kind), ["cover", "library", "library", "library", "library", "library", "library", "codeLists", "library"]);
  assert.deepEqual(model.rows.map((row) => row.counted), [true, true, true, true, true, true, true, true, false]);
  // Numbered in the order shown, the row not used for counting last.
  assert.deepEqual(model.rows.map((row) => row.number), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(X.RULE_FILES_LABELS.numbersNote, "Numbers are for reference, not the order the computer runs them.");
  const [cover] = model.rows;
  assert.equal(cover.name, "M.json (Measure)");
  assert.deepEqual(cover.target, { kind: "citation", citation: { ref: "measure:1-3", short: "measure", file: "src/measure/M.json", from: 1, to: 3 } });
  const lists = model.rows.find((row) => row.kind === "codeLists");
  assert.equal(lists.name, "vs/copies");
  assert.equal(lists.target, null);
  assert.equal(lists.codeLists, true);
});

test("code lists are counted from the included terminology's folder; the run line is filled in", () => {
  const model = build({ box: true });
  assert.deepEqual([model.numbers.codeListCount, model.numbers.cutShortCount, model.numbers.ruleFileCount], [3, 1, 7]);
  assert.equal(model.rows.find((row) => row.kind === "codeLists").usesFor, "3 lists; 1 cut short");
  assert.equal(model.runLine, "A program runs the 7 files on each patient.");
  assert.equal(X.RULE_FILES_LABELS.dialogKicker, "What's in the box");
  assert.equal(X.RULE_FILES_LABELS.seeCodeLists, "see the code lists");
});

test("without a declared included terminology there is no code lists row; without the KO's text, no cover sheet row", () => {
  const { paths, read: readFile } = fixture({ box: true });
  const without = (drop) => X.buildRuleFilesModel(paths.filter((path) => path !== drop), readFile);
  const noConfig = without("src/cli/evaluation-config.json");
  assert.equal(noConfig.rows.some((row) => row.kind === "codeLists"), false);
  assert.equal(noConfig.numbers.codeListCount, null);
  assert.equal(noConfig.rows[0].kind, "cover");
  const plain = build();
  assert.equal(plain.rows.some((row) => row.kind !== "library"), false);
  assert.equal(plain.runLine, null);
});

test("ties: fewer includers first, then the order library-roles.json lists them", () => {
  // Report and Helpers sit at the same depth; Report is included by 2 libraries here, Helpers by 4.
  const reversed = build({ declared: ["Main", "Steward", "Topic", "Hospital", "Helpers", "FHIRHelpers", "Report"] });
  assert.deepEqual(reversed.rows.map((row) => row.library).slice(1, 3), ["Steward", "Topic"], "same depth and includers: the declared order decides");
  assert.deepEqual(reversed.rows.map((row) => row.library).slice(4, 6), ["Report", "Helpers"]);
});

test("numbers are computed and filled in; annotations do not count as references", () => {
  const model = build();
  assert.deepEqual(model.numbers, { sharedFiles: 6, exclusionCount: 3, translatorConversions: 3, codeListCount: null, cutShortCount: null, ruleFileCount: 7 });
  assert.equal(model.intro, "1 file has its own rules. The other 6 are shared.");
  assert.equal(model.removeAnyFile, "Remove one and it won't run; it loads all 6.");
  assert.equal(model.rows[0].usesFor, "the 3 exclusions");
  assert.equal(model.rows.find((row) => row.library === "FHIRHelpers").usesFor, "added 3 times");
});

test("a number that cannot be computed hides only the text that needs it", () => {
  const model = build({ walkthrough: false });
  assert.equal(model.numbers.exclusionCount, null);
  assert.equal(model.rows[0].usesFor, null);
  assert.equal(model.rows[0].label, "Main");
  assert.equal(model.rows[0].withoutIt, "Main gone.");
  assert.equal(X.fillPlaceholders("{unknown} files", {}), null);
  assert.equal(X.fillPlaceholders("no numbers", {}), "no numbers");
});

test("a reason for the split is shown only when the KO states one", () => {
  assert.equal(build().split, "No reason is documented.");
  assert.equal(build({ rulesPanel: { splitReason: "Stated reason." } }).split, "Stated reason.");
});

test("the 'uses it for' label names the measure from its CMS identifier", () => {
  assert.equal(build().usesForLabel, "CMS108 uses it for:");
  assert.equal(build({ cmsId: null }).usesForLabel, "This measure uses it for:");
});

test("each row links to its lines: the measure's first population, otherwise its first definition", () => {
  const model = build();
  const declared = ["Main", "Topic", "Steward", "Hospital", "Helpers", "FHIRHelpers", "Report"];
  assert.deepEqual(model.rows[0].target, { kind: "population", library: 0, population: 0 });
  for (const row of model.rows.slice(1)) assert.deepEqual(row.target, { kind: "definition", library: declared.indexOf(row.library), definition: 0 }, row.library);
});

test("ELM references are counted per included library", () => {
  assert.equal(X.countElmReferences(mainElm, "FHIRHelpers"), 3);
  assert.equal(X.countElmReferences(mainElm, "Report"), 1, "found through its alias R");
  assert.equal(X.countElmReferences(mainElm, "NotIncluded"), null);
});

test("no panel without rulesPanel text, and none for the workshop objects", () => {
  assert.equal(X.buildRuleFilesModel([], () => undefined), null);
  const { paths, read: readFile } = fixture();
  const withoutPanel = (path) => path === "docs/library-roles.json" ? JSON.stringify({ ...JSON.parse(readFile(path)), rulesPanel: undefined }) : readFile(path);
  assert.equal(X.buildRuleFilesModel(paths, withoutPanel), null);
  const current = read("app/generated-ko-data.ts");
  const source = current.includes('"CMS108KOf"')
    ? execFileSync("git", ["show", `${WORKSHOP_REVISION}:code/app/generated-ko-data.ts`], { cwd: codeRoot, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    : current;
  const workshop = literal(source, "objectFileOverrides");
  const ids = [...new Set(Object.keys(workshop).map((key) => key.split("/")[0]))];
  assert.ok(ids.length >= 4);
  for (const id of ids) {
    const objectPaths = Object.keys(workshop).filter((key) => key.startsWith(`${id}/`)).map((key) => key.slice(id.length + 1));
    assert.equal(X.buildRuleFilesModel(objectPaths, (path) => workshop[`${id}/${path}`]), null, `workshop object ${id}`);
  }
});

test("the standalone carries an identical copy of app/ko-rule-files.js", () => {
  const html = read("outputs/Knowledge-Object-Workbench.html");
  const block = html.slice(html.indexOf("/* KO_RULE_FILES_START */"), html.indexOf("/* KO_RULE_FILES_END */"));
  const source = read("app/ko-rule-files.js").replace(/^import .*\n/gm, "").replace(/^export /gm, "").trim();
  assert.ok(block.includes(source));
});
