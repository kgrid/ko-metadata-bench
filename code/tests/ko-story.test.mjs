import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as X from "../app/ko-story.js";
import * as Roles from "../app/ko-roles.js";

// Data-independent checks; they also run inside the workshop fixture. CMS108-data checks are in
// tests/ko-story.integration.mjs (run by npm run test:regression).
const codeRoot = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, codeRoot), "utf8");
const WORKSHOP_REVISION = "e1a88935275ddf1c93c3a259c7301d1b5ba5bb5a";

function literal(source, name) {
  const value = source.match(new RegExp(`^const ${name}(?:[^=\\n]*)= *([\\s\\S]*?);$`, "m"))?.[1];
  assert.ok(value, `Missing generated data: ${name}`);
  return JSON.parse(value);
}

const report = ([ip, d, dx, n]) => JSON.stringify({
  resourceType: "MeasureReport",
  group: [{ population: [["initial-population", ip], ["denominator", d], ["denominator-exclusion", dx], ["numerator", n]].map(([code, count]) => ({ code: { coding: [{ code }] }, count })) }],
});
const csvRow = (id, exp, act) => `"${id}","a, ""quoted"" description","ok","2026-01-01..2026-12-31",${exp.flatMap((value, index) => [`"${value}"`, `"${act[index]}"`]).join(",")},"${exp.every((value, index) => value === act[index]) ? "yes" : "no"}"`;
const CSV_HEADER = "case_id,description,status,period,exp_initial-population,act_initial-population,exp_denominator,act_denominator,exp_denominator-exclusion,act_denominator-exclusion,exp_numerator,act_numerator,match";

// A small measure KO: 4 cases, one of them with 2 stays.
function fixture({ cutoffRows, vsacRows, known = ["c3"], roles = true, missingCount = false } = {}) {
  const counts = { c1: [1, 1, 0, 1], c2: [2, 2, 0, 1], c3: [1, 1, 1, 0], c4: [0, 0, 0, 0] };
  const files = {
    "test/cases/README.txt": "Case # 11 - c1 = NUMERPass one\nCase # 12 - c2 = NUMERPass two stays\nCase # 13 - c3 = DENEXPass\nCase # 14 - c4 = IPFail\n",
    "src/measure/M.json": JSON.stringify({ resourceType: "Measure", library: ["http://example.org/Library/Main|1.0.0"] }),
    "src/library/Main.json": JSON.stringify({ resourceType: "Library", url: "http://example.org/Library/Main" }),
    "src/library/HelperA.json": JSON.stringify({ resourceType: "Library", url: "http://example.org/Library/HelperA" }),
    "src/library/HelperB.json": JSON.stringify({ resourceType: "Library", url: "http://example.org/Library/HelperB" }),
    "src/cli/evaluation-config.json": JSON.stringify({
      includedTerminology: { terminology: "cut", declaredIn: "src/cli/known.json" },
      recordedResults: [
        ...(cutoffRows ? [{ file: "runs/cut.csv", terminology: "cut" }] : []),
        ...(vsacRows ? [{ file: "runs/vsac.csv", terminology: "external VSAC release" }] : []),
      ],
    }),
    "src/cli/known.json": JSON.stringify({ terminologies: { cut: { known_mismatches: known.map((case_id) => ({ case_id })) } } }),
  };
  for (const [id, value] of Object.entries(counts)) {
    files[`test/cases/${id}/Patient-${id}.json`] = JSON.stringify({ resourceType: "Patient", id });
    files[`test/cases/${id}/MeasureReport-${id}.json`] = report(value);
  }
  if (missingCount) files["test/cases/c4/MeasureReport-c4.json"] = JSON.stringify({ resourceType: "MeasureReport", group: [{ population: [] }] });
  if (roles) files["docs/library-roles.json"] = JSON.stringify({ walkthrough: { exclusions: [{ name: "A" }, { name: "B" }, { name: "C" }] } });
  if (cutoffRows) files["runs/cut.csv"] = [CSV_HEADER, ...cutoffRows].join("\n");
  if (vsacRows) files["runs/vsac.csv"] = [CSV_HEADER, ...vsacRows].join("\r\n");
  return { paths: Object.keys(files), read: (path) => files[path] };
}
const exact = [csvRow("c1", [1, 1, 0, 1], [1, 1, 0, 1]), csvRow("c2", [2, 2, 0, 1], [2, 2, 0, 1]), csvRow("c3", [1, 1, 1, 0], [1, 1, 1, 0]), csvRow("c4", [0, 0, 0, 0], [0, 0, 0, 0])];
const missedExclusion = [exact[0], exact[1], csvRow("c3", [1, 1, 1, 0], [1, 1, 0, 0]), exact[3]];
const build = (options) => { const { paths, read: readFile } = fixture(options); return X.buildStoryModel(paths, readFile); };
const withMeasureName = (name, extra = {}) => {
  const { paths, read: readFile } = fixture(extra);
  const measure = JSON.stringify({ resourceType: "Measure", name, library: ["http://example.org/Library/Main|1.0.0"] });
  return X.buildStoryModel(paths, (path) => path === "src/measure/M.json" ? measure : readFile(path));
};
const stepText = (steps) => steps.map((step) => [step.number, step.label, step.note].filter(Boolean).join(" | "));

test("one row of steps, each stay counted (a 2-stay case adds 2)", () => {
  const model = build();
  assert.equal(model.cases, 4);
  assert.deepEqual(model.fraction, { stays: 4, excused: 1, needed: 3, met: 2, rate: 2 / 3 });
  const text = X.storyText(model);
  assert.deepEqual(stepText(text.steps), [
    "4 | test patients | 1 isn't in the measure; 1 has two stays",
    "4 | hospital stays",
    "− 1 | excused",
    "3 | needed it",
    "2 | met",
    "= 67% | 2 of 3",
  ]);
  assert.deepEqual(text.steps.map((step) => step.open), ["cases", null, "exclusions", "rules", "rules", null]);
  assert.equal(text.steps[2].name, "1 excused", "the spoken name has no minus sign");
  assert.equal(text.steps[2].openLabel, "Open the 3 exclusions");
  assert.equal(text.caution, "These are test patients, so 67% says nothing about real care.");
});

test("measure-specific words come only from the wording table, keyed by the Measure's name", () => {
  const generic = X.storyText(build());
  assert.equal(generic.question, null);
  const cms108 = X.storyText(withMeasureName("CMS108FHIRVTEProphylaxis"));
  assert.equal(cms108.question, "Of hospital patients who needed blood-clot prevention, how many got it?");
  assert.deepEqual(stepText(cms108.steps).slice(3, 5), ["3 | needed prevention", "2 | got it | or a documented reason it wasn't needed or given"]);
  assert.equal(X.storyText(withMeasureName("SomeOtherMeasure")).question, null);
  assert.equal(X.storyText(withMeasureName("constructor")).question, null, "only the table's own keys count");
});

test("the note under the test patients counts outside cases and multi-stay cases", () => {
  assert.equal(X.casesNote({ outside: 7, multiStay: { count: 5, allTwo: true } }), "7 aren't in the measure; 5 have two stays");
  assert.equal(X.casesNote({ outside: 0, multiStay: { count: 2, allTwo: false } }), "2 have more than one stay");
  assert.equal(X.casesNote({ outside: 1, multiStay: { count: 0, allTwo: true } }), "1 isn't in the measure");
  assert.equal(X.casesNote({ outside: 0, multiStay: { count: 0, allTwo: true } }), null);
  assert.deepEqual(X.sumExpected([JSON.parse(report([3, 3, 0, 2])), JSON.parse(report([0, 0, 0, 0]))]), { totals: { "initial-population": 3, denominator: 3, "denominator-exclusion": 0, numerator: 2 }, outside: 1, multiStay: 1, maxStays: 3 });
});

test("the rules line counts the measure file and its shared helpers", () => {
  assert.deepEqual(build().rules, { libraries: 3, main: 1, helpers: 2 });
  assert.equal(X.storyText(build()).rules, "The rules (1 measure file + 2 shared helpers + code lists) decide where each stay lands.");
});

test("a missing count leaves only the test patients step, and hides the caution", () => {
  const text = X.storyText(build({ missingCount: true }));
  assert.deepEqual(text.steps.map((step) => step.key), ["cases"]);
  assert.equal(text.steps[0].note, null);
  assert.equal(text.caution, null);
});

test("when the initial population and the denominator differ, the row is not shown", () => {
  const { paths, read: readFile } = fixture();
  const text = X.storyText(X.buildStoryModel(paths, (path) => path === "test/cases/c1/MeasureReport-c1.json" ? report([2, 1, 0, 1]) : readFile(path)));
  assert.deepEqual(text.steps.map((step) => step.key), ["cases"]);
});

test("without the walkthrough the excused step still names what it would open", () => {
  assert.equal(X.storyText(build({ roles: false })).steps[2].openLabel, "Open the exclusions");
});

test("run line: matches out of all test cases, with a link only when some differ", () => {
  assert.deepEqual(X.storyText(build({ cutoffRows: missedExclusion })).run, { text: "We ran the rules ourselves: same answer for 3 of 4 patients.", link: "Why one differs" });
  const two = [csvRow("c1", [1, 1, 0, 1], [1, 1, 0, 0]), exact[1], csvRow("c3", [1, 1, 1, 0], [1, 1, 0, 0]), exact[3]];
  assert.deepEqual(X.storyText(build({ cutoffRows: two })).run, { text: "We ran the rules ourselves: same answer for 2 of 4 patients.", link: "Why 2 differ" });
  assert.deepEqual(X.storyText(build({ cutoffRows: exact })).run, { text: "We ran the rules ourselves: same answer for all 4 patients.", link: null });
});

test("the run line is hidden when the included terminology's result is missing", () => {
  assert.equal(X.storyText(build()).run, null);
  assert.equal(X.storyText(build({ vsacRows: exact })).run, null, "a result for another terminology does not stand in");
});

test("quoted CSV cells, doubled quotes and CRLF line ends are read correctly", () => {
  const rows = X.parseCsv(`a,b\r\n"x, ""y""","line\nbreak"\r\n`);
  assert.deepEqual(rows, [{ a: 'x, "y"', b: "line\nbreak" }]);
});

test("the story uses plain words only", () => {
  const text = X.storyText(withMeasureName("CMS108FHIRVTEProphylaxis", { cutoffRows: missedExclusion }));
  // Only what is shown: string values, never object keys (the wording table is keyed by the Measure's name).
  const shown = (value) => typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(shown) : [];
  const all = shown([text, X.STORY_LABELS, X.MEASURE_WORDING, X.GENERIC_WORDING]).join("\n");
  assert.ok(all.includes("got it"));
  assert.doesNotMatch(all, /\bCQL\b|\bELM\b|FHIR|MeasureReport|populationBasis/);
});

test("no story without expected MeasureReports, and none for the workshop objects", () => {
  assert.equal(X.buildStoryModel([], () => undefined), null);
  assert.equal(X.storyText(null), null);
  const onlyPatients = { "test/cases/c1/Patient-c1.json": JSON.stringify({ resourceType: "Patient" }) };
  assert.equal(X.hasStory(Object.keys(onlyPatients), (path) => onlyPatients[path]), false);
  const current = read("app/generated-ko-data.ts");
  const source = current.includes('"CMS108KOf"')
    ? execFileSync("git", ["show", `${WORKSHOP_REVISION}:code/app/generated-ko-data.ts`], { cwd: codeRoot, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    : current;
  const workshop = literal(source, "objectFileOverrides");
  const ids = [...new Set(Object.keys(workshop).map((key) => key.split("/")[0]))];
  assert.ok(ids.length >= 4);
  for (const id of ids) {
    const paths = Object.keys(workshop).filter((key) => key.startsWith(`${id}/`)).map((key) => key.slice(id.length + 1));
    assert.equal(X.hasStory(paths, (path) => workshop[`${id}/${path}`]), false, `workshop object ${id}`);
  }
});

test("the walkthrough button says what it opens", () => {
  assert.equal(Roles.walkthroughButtonText({ walkthrough: { exclusions: [1, 2, 3, 4, 5, 6] } }), "Open the 6 exclusions");
  assert.equal(Roles.walkthroughButtonText({ walkthrough: { exclusions: [] } }), "Open the exclusions");
  assert.equal(Roles.walkthroughButtonText(null), "Open the exclusions");
});

test("the standalone carries an identical copy of app/ko-story.js", () => {
  const html = read("outputs/Knowledge-Object-Workbench.html");
  const block = html.slice(html.indexOf("/* KO_STORY_START */"), html.indexOf("/* KO_STORY_END */"));
  const source = read("app/ko-story.js").replace(/^import .*\n/gm, "").replace(/^export /gm, "").trim();
  assert.ok(block.includes(source));
});
