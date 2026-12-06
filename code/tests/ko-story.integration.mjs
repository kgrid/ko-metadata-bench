import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { inflateSync } from "fflate";
import { installEmbeddedText } from "../app/embedded-text.js";
import * as X from "../app/ko-story.js";
import * as Roles from "../app/ko-roles.js";

// CMS108-data checks for the "Start here" story (run by npm run test:regression, not inside the workshop fixture).
// The totals are recomputed here straight from the embedded files, independently of app/ko-story.js.
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function literal(source, name) {
  const value = source.match(new RegExp(`^const ${name}(?:[^=\\n]*)= *([\\s\\S]*?);$`, "m"))?.[1];
  assert.ok(value, `Missing generated data: ${name}`);
  return JSON.parse(value);
}

function edition(source, filesName) {
  const files = literal(source, filesName);
  installEmbeddedText(files, literal(source, "compressedTextOverrides"), inflateSync);
  const paths = Object.keys(files).filter((key) => key.startsWith("1/")).map((key) => key.slice(2));
  return { paths, read: (path) => files[`1/${path}`] };
}

const editions = {
  server: edition(read("app/generated-ko-data.ts"), "objectFileOverrides"),
  standalone: edition(read("outputs/Knowledge-Object-Workbench.html"), "overrides"),
};
const POPULATIONS = ["initial-population", "denominator", "denominator-exclusion", "numerator"];

for (const [name, { paths, read: readFile }] of Object.entries(editions)) {
  test(`${name}: the sums equal the expected MeasureReports added up directly`, () => {
    const reports = paths.filter((path) => /^test\/cases\/[^/]+\/MeasureReport-[^/]+\.json$/.test(path)).map((path) => JSON.parse(readFile(path)));
    const sums = Object.fromEntries(POPULATIONS.map((code) => [code, reports.reduce((total, report) => total + report.group[0].population.find((item) => item.code.coding[0].code === code).count, 0)]));
    assert.equal(reports.length, 140);
    assert.deepEqual(sums, { "initial-population": 138, denominator: 138, "denominator-exclusion": 28, numerator: 77 });
    const model = X.buildStoryModel(paths, readFile);
    assert.equal(model.cases, reports.length);
    assert.deepEqual(model.fraction, { stays: sums.denominator, excused: sums["denominator-exclusion"], needed: 110, met: sums.numerator, rate: 0.7 });
    const stays = reports.map((report) => report.group[0].population.find((item) => item.code.coding[0].code === "initial-population").count);
    assert.equal(stays.filter((count) => count === 0).length, 7, "7 cases are not in the measure");
    assert.equal(stays.filter((count) => count === 2).length, 5, "5 cases have 2 stays");
    assert.equal(Math.max(...stays), 2);
    assert.equal(model.outside, 7);
    assert.deepEqual(model.multiStay, { count: 5, allTwo: true });
  });

  test(`${name}: the story reads as planned for CMS108`, () => {
    const model = X.buildStoryModel(paths, readFile);
    assert.deepEqual(model.rules, { libraries: 7, main: 1, helpers: 6 });
    assert.equal(model.exclusionKinds, 6);
    assert.equal(X.hasStory(paths, readFile), true);
    const text = X.storyText(model);
    assert.equal(text.question, "Of hospital patients who needed blood-clot prevention, how many got it?");
    assert.deepEqual(text.steps.map(({ number, label, note, name, open, openLabel }) => ({ number, label, note, name, open, openLabel })), [
      { number: "140", label: "test patients", note: "7 aren't in the measure; 5 have two stays", name: "140 test patients", open: "cases", openLabel: "Open the test patients" },
      { number: "138", label: "hospital stays", note: null, name: "138 hospital stays", open: null, openLabel: null },
      { number: "\u2212 28", label: "excused", note: null, name: "28 excused", open: "exclusions", openLabel: "Open the 6 exclusions" },
      { number: "110", label: "needed prevention", note: null, name: "110 needed prevention", open: "rules", openLabel: "Open the rules" },
      { number: "77", label: "got it", note: "or a documented reason it wasn't needed or given", name: "77 got it", open: "rules", openLabel: "Open the rules" },
      { number: "= 70%", label: "", note: "77 of 110", name: "= 70%", open: null, openLabel: null },
    ]);
    assert.equal(text.rules, "The rules (1 measure file + 6 shared helpers + code lists) decide where each stay lands.");
    assert.deepEqual(text.run, { text: "We ran the rules ourselves: same answer for 139 of 140 patients.", link: "Why one differs" });
    assert.equal(text.caution, "These are test patients, so 70% says nothing about real care.");
  });

  test(`${name}: our recorded run matches 139 of the 140 cases`, () => {
    assert.deepEqual(X.buildStoryModel(paths, readFile).run, { rows: 140, matches: 139 });
  });

  test(`${name}: the walkthrough button names the 6 exclusions`, () => {
    assert.equal(Roles.walkthroughButtonText(Roles.buildRolesModel(paths, readFile)), "Open the 6 exclusions");
  });
}
