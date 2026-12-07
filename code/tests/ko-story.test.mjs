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

const report = ([ip, d, dx, n], description) => JSON.stringify({
  resourceType: "MeasureReport",
  ...(description ? { extension: [{ url: "http://hl7.org/fhir/us/cqfmeasures/StructureDefinition/cqfm-testCaseDescription", valueMarkdown: description }] } : {}),
  group: [{ population: [["initial-population", ip], ["denominator", d], ["denominator-exclusion", dx], ["numerator", n]].map(([code, count]) => ({ code: { coding: [{ code }] }, count })) }],
});
const csvRow = (id, exp, act) => `"${id}","a, ""quoted"" description","ok","2026-01-01..2026-12-31",${exp.flatMap((value, index) => [`"${value}"`, `"${act[index]}"`]).join(",")},"${exp.every((value, index) => value === act[index]) ? "yes" : "no"}"`;
const CSV_HEADER = "case_id,description,status,period,exp_initial-population,act_initial-population,exp_denominator,act_denominator,exp_denominator-exclusion,act_denominator-exclusion,exp_numerator,act_numerator,match";

// A small measure KO: 4 cases, one of them with 2 stays.
function fixture({ cutoffRows, vsacRows, known = ["c3"], roles = true, missingCount = false, codeLists = true } = {}) {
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
    "src/cli/known.json": JSON.stringify({ terminologies: { cut: { ...(codeLists ? { path: "vs/cut" } : {}), known_mismatches: known.map((case_id) => ({ case_id })) } } }),
    // 2 code lists in the included folder; the README and the nested copy are not counted.
    "vs/cut/a.json": JSON.stringify({ resourceType: "ValueSet", url: "http://example.org/ValueSet/a" }),
    "vs/cut/b.json": JSON.stringify({ resourceType: "ValueSet", url: "http://example.org/ValueSet/b" }),
    "vs/cut/README.md": "notes",
    "vs/cut/old/c.json": JSON.stringify({ resourceType: "ValueSet", url: "http://example.org/ValueSet/c" }),
  };
  for (const [id, value] of Object.entries(counts)) {
    files[`test/cases/${id}/Patient-${id}.json`] = JSON.stringify({ resourceType: "Patient", id });
    files[`test/cases/${id}/MeasureReport-${id}.json`] = report(value, id === "c1" ? "Case one, as CMS wrote it" : null);
  }
  if (missingCount) files["test/cases/c4/MeasureReport-c4.json"] = JSON.stringify({ resourceType: "MeasureReport", group: [{ population: [] }] });
  if (roles) files["docs/library-roles.json"] = JSON.stringify({ walkthrough: { exclusions: [{ name: "A" }, { name: "B" }, { name: "C" }] }, rulesPanel: { runLine: "A program runs the rules on each patient." } });
  if (cutoffRows) files["runs/cut.csv"] = [CSV_HEADER, ...cutoffRows].join("\n");
  if (vsacRows) files["runs/vsac.csv"] = [CSV_HEADER, ...vsacRows].join("\r\n");
  return { paths: Object.keys(files), read: (path) => files[path] };
}
const exact = [csvRow("c1", [1, 1, 0, 1], [1, 1, 0, 1]), csvRow("c2", [2, 2, 0, 1], [2, 2, 0, 1]), csvRow("c3", [1, 1, 1, 0], [1, 1, 1, 0]), csvRow("c4", [0, 0, 0, 0], [0, 0, 0, 0])];
const missedExclusion = [exact[0], exact[1], csvRow("c3", [1, 1, 1, 0], [1, 1, 0, 0]), exact[3]];
const build = (options) => { const { paths, read: readFile } = fixture(options); return X.buildStoryModel(paths, readFile); };
const withMeasureName = (name, extra = {}, fields = {}) => {
  const { paths, read: readFile } = fixture(extra);
  const measure = JSON.stringify({ resourceType: "Measure", name, library: ["http://example.org/Library/Main|1.0.0"], ...fields }, null, 2);
  return X.buildStoryModel(paths, (path) => path === "src/measure/M.json" ? measure : readFile(path));
};
const stepText = (steps) => steps.map((step) => [step.number, step.label, step.note].filter(Boolean).join(" | "));

test("one row of steps, each stay counted (a 2-stay case adds 2); 33-style 'did not pass' sits beside 'passed'", () => {
  const model = build();
  assert.equal(model.cases, 4);
  assert.deepEqual(model.fraction, { stays: 4, excused: 1, needed: 3, met: 2, notMet: 1, rate: 2 / 3 });
  const text = X.storyText(model);
  assert.deepEqual(stepText(text.steps), ["4 | counted", "− 1 | set aside", "3 | checked", "2 | passed", "= 67% | 2 of 3"]);
  assert.deepEqual(text.steps.map((step) => step.open), [null, "excused", null, "met", null]);
  assert.deepEqual(text.steps[3].beside, { key: "notMet", number: "1", label: "did not pass", name: "1 did not pass", open: "notMet", openLabel: "Open the list" });
  assert.equal(text.steps[1].name, "1 set aside", "the spoken name has no minus sign");
  assert.equal(text.steps[1].openLabel, "Open the list");
  // First view: only where the stays come from; who never qualifies and who has two stays sit under "More about this".
  assert.deepEqual(text.steps[0].noteParts, [{ text: "from 4 test patients" }]);
  assert.deepEqual(text.moreNotes.patients.map((part) => part.text).join(""), "Of the 4 test patients: 1 never qualifies, 1 has two stays.");
  assert.deepEqual(text.moreNotes.patients.filter((part) => part.open), [{ text: "1 never qualifies", open: "outside", openLabel: "1 never qualifies. Open the list", linkText: "1 never qualifies (see who)" }]);
  assert.equal(text.moreNotes.excused, null, "no measure-specific note without the wording table");
  assert.equal(text.moreNotes.met, null);
  assert.equal(text.firstLine, null);
  assert.equal(text.footer, "67% describes test patients, not any hospital.");
});

test("measure-specific words come only from the wording table, keyed by the Measure's name", () => {
  const generic = X.storyText(build());
  assert.equal(generic.question, null);
  assert.equal(generic.context, null);
  assert.equal(generic.unitLine, null);
  const cms108 = X.storyText(withMeasureName("CMS108FHIRVTEProphylaxis"));
  assert.equal(cms108.question, "For qualifying adult hospital stays, was clot prevention given by the day after admission, or did the chart record why not?");
  assert.equal(cms108.unitLine, "We count hospital stays, not people.");
  assert.equal(cms108.windowLine, "For stays where general, spinal or epidural anesthesia ends the day after admission, that day and the next also count.");
  assert.deepEqual(stepText(cms108.steps).slice(0, 4).map((line) => line.split(" | ").slice(0, 2).join(" | ")), ["4 | hospital stays", "− 1 | set aside", "3 | stays checked", "2 | passed"]);
  assert.equal(cms108.steps[3].note, null, "the note under 77 moved under \"More about this\"");
  assert.equal(cms108.steps[1].note, null, "the note under 28 moved under \"More about this\"");
  assert.deepEqual(cms108.moreNotes.met, "2 passed: prevention given in time, or a recorded reason why not.");
  assert.deepEqual(cms108.moreNotes.excused, "1 set aside: stay under 2 calendar days, early intensive care, comfort care only, main diagnosis of stroke or a mental health condition, certain surgeries.");
  assert.equal(cms108.firstLine, "Test patients, not real care. Click any number to see who's in it.");
  assert.equal(cms108.steps[3].beside.note, undefined, "nothing under 33");
  assert.equal(cms108.footer, "These test patients come with the measure, built to check its rules. 67% describes test patients, not any hospital. The measure checks whether prevention was given, not whether anyone got a clot.");
  assert.equal(X.storyText(withMeasureName("SomeOtherMeasure")).question, null);
  assert.equal(X.storyText(withMeasureName("constructor")).question, null, "only the table's own keys count");
});

test("the context lines and their source appear only when the Measure has a rationale", () => {
  assert.equal(X.storyText(withMeasureName("CMS108FHIRVTEProphylaxis")).context, null);
  const model = withMeasureName("CMS108FHIRVTEProphylaxis", {}, { rationale: "First paragraph.\n\nSecond paragraph." });
  assert.deepEqual(X.storyText(model).context, { text: X.MEASURE_WORDING.CMS108FHIRVTEProphylaxis.context, link: "From the measure's own rationale" });
  assert.deepEqual(model.rationale, { text: "First paragraph.\n\nSecond paragraph.", file: "src/measure/M.json", line: 7, brief: null }, "the line \"rationale\" is written on, counting the pretty-printed library array; no \"In brief\" when its sentences aren't in the text");
});

test("\"In brief\" shows the wording table's sentences only when every one is in the rationale, word for word", () => {
  const quotes = X.MEASURE_WORDING.CMS108FHIRVTEProphylaxis.rationaleBrief;
  assert.equal(quotes.length, 4);
  const full = `Opening. ${quotes[0]} ${quotes[1]}\n\nMiddle. ${quotes[2]}\n\n${quotes[3]} Close.`;
  assert.deepEqual(withMeasureName("CMS108FHIRVTEProphylaxis", {}, { rationale: full }).rationale.brief, { heading: "In brief", items: [...quotes], fullHeading: "Full text, as written by CMS" });
  // One sentence changed by a single character in the Measure: no "In brief" at all, nothing paraphrased.
  const edited = full.replace("(Maynard, 2016).", "(Maynard 2016).");
  assert.equal(withMeasureName("CMS108FHIRVTEProphylaxis", {}, { rationale: edited }).rationale.brief, null);
  assert.equal(withMeasureName("CMS108FHIRVTEProphylaxis", {}, { rationale: full.replace(quotes[3], "") }).rationale.brief, null);
  // Other measures have no "In brief".
  assert.equal(withMeasureName("SomeOtherMeasure", {}, { rationale: full }).rationale.brief, null);
});

test("the note under the stays counts outside cases and multi-stay cases", () => {
  const note = (outside, count, allTwo) => X.staysNote({ cases: 140, outside, multiStay: { count, allTwo } }).map((part) => part.text).join("");
  assert.equal(note(7, 5, true), "from 140 test patients: 7 never qualify, 5 have two stays");
  assert.equal(note(0, 2, false), "from 140 test patients: 2 have more than one stay");
  assert.equal(note(1, 0, true), "from 140 test patients: 1 never qualifies");
  assert.equal(note(0, 0, true), "from 140 test patients");
  assert.deepEqual(X.sumExpected([JSON.parse(report([3, 3, 0, 2])), JSON.parse(report([0, 0, 0, 0]))]), { totals: { "initial-population": 3, denominator: 3, "denominator-exclusion": 0, numerator: 2 }, outside: 1, multiStay: 1, maxStays: 3 });
});

test("each list holds the cases with a stay in that group, per stay, with case number, title and CMS description", () => {
  const model = build();
  const list = (bucket) => X.storyList(model, bucket);
  assert.deepEqual(["outside", "excused", "met", "notMet"].map((bucket) => list(bucket).heading), [
    "1 test patient never qualifies", "1 stay set aside (1 test patient)", "2 stays passed (2 test patients)", "1 stay did not pass (1 test patient)",
  ]);
  // "Result" only where it adds something: a case with 2 stays, or a stay that landed against its test-name prefix.
  assert.deepEqual(list("met").cases.map((item) => [item.label, item.result]), [["#11 · NUMERPass one", null], ["#12 · NUMERPass two stays", "1 of 2 stays, passed (the other did not pass)"]]);
  assert.deepEqual(list("notMet").cases.map((item) => [item.label, item.result]), [["#12 · NUMERPass two stays", "1 of 2 stays, did not pass (the other passed)"]]);
  assert.deepEqual(list("outside").cases.map((item) => [item.label, item.result]), [["#14 · IPFail", null]]);
  // The wording a single-stay row would carry, still computed the same way.
  const one = model.buckets.find((item) => item.title === "NUMERPass one");
  assert.deepEqual([X.caseResult(one, "met"), X.caseResult(one, "checked"), X.caseResult(model.buckets.find((item) => item.title === "IPFail"), "outside")], ["1 stay, passed", "1 stay, passed", "not in the measure"]);
  assert.deepEqual(["outside", "excused", "met", "notMet"].map((bucket) => list(bucket).backLabel), ["← Back to 1 never qualifies", "← Back to 1 set aside", "← Back to 2 passed", "← Back to 1 did not pass"]);
  assert.equal(list("met").cases[0].description, "Case one, as CMS wrote it");
  // Every title here has a test-name prefix, so the lists are grouped and the legend is one line.
  assert.equal(list("met").legend, "Test names: IP = in the measure, DENEX = set aside, NUMER = passed; Pass or Fail = whether the case should land there.");
  assert.equal(list("met").descriptionsNote, "Under each patient, in grey: the test case's name and description, in its own words.");
  assert.equal(list("outside").descriptionsNote, null, "no description in the list, no note");
  assert.equal(list("excused").walkthrough, "See the 3 kinds of set-aside, with the exact rules");
  assert.equal(list("met").walkthrough, null);
  assert.equal(X.storyList(build({ roles: false }), "excused").walkthrough, null);
  assert.deepEqual(X.BUCKETS.map((bucket) => list(bucket).reasons), [null, null, null, null], "generic words have no reasons line");
  assert.equal(X.storyList(model, "nope"), null);
});

test("each list is grouped by the test-name prefix of its titles, computed, with counts that add up to its patients", () => {
  // Spellings: IPP for IP and DENX for DENEX; a title without a known prefix goes last, under "Other tests".
  const { paths, read: readFile } = fixture();
  const readme = "Case # 11 - c1 = NUMERFail one\nCase # 12 - c2 = NUMERPass two stays\nCase # 13 - c3 = DENXPass spelled\nCase # 14 - c4 = IPPFail\nCase # 15 - c5 = Something else\n";
  const extra = { "test/cases/c5/Patient-c5.json": JSON.stringify({ resourceType: "Patient", id: "c5" }), "test/cases/c5/MeasureReport-c5.json": report([1, 1, 0, 0]) };
  const model = X.buildStoryModel([...paths, ...Object.keys(extra)], (path) => path === "test/cases/README.txt" ? readme : extra[path] ?? readFile(path));
  assert.deepEqual(["IPPass", "IPPFail", "DENXPass", "DENEXFail", "NUMERPass", "Something", "NUMERpass", ""].map((title) => X.testPrefix(title)?.key ?? null), ["IPPass", "IPFail", "DENEXPass", "DENEXFail", "NUMERPass", null, null, null]);
  const groups = (bucket) => X.storyList(model, bucket).groups.map((group) => [group.heading, group.line, group.cases.map((item) => item.label)]);
  assert.deepEqual(groups("outside"), [["Testing who's in the measure (IPFail): 1", "Built to stay out of the measure. Never qualified.", ["#14 · IPPFail"]]]);
  assert.deepEqual(groups("excused"), [["Testing the set-aside rules (DENEXPass): 1", "Built so a set-aside rule applies. Set aside.", ["#13 · DENXPass spelled"]]]);
  // c1 (NUMERFail) passed: against its prefix, so its group line counts what landed here and the row shows its result.
  assert.deepEqual(groups("met"), [
    ["Testing the ways to pass (NUMERPass): 1", "Built so a way to pass applies. Passed.", ["#12 · NUMERPass two stays"]],
    ["Testing the ways to pass (NUMERFail): 1", "Built so no way to pass applies. 1 of its 1 stays passed.", ["#11 · NUMERFail one"]],
  ]);
  assert.deepEqual(groups("notMet"), [
    ["Testing the ways to pass (NUMERPass): 1", "Built so a way to pass applies. 1 of its 2 stays didn't pass.", ["#12 · NUMERPass two stays"]],
    ["Other tests: 1", null, ["#15 · Something else"]],
  ]);
  const met = X.storyList(model, "met");
  assert.equal(met.cases.find((item) => item.label.startsWith("#11 ")).result, "1 stay, passed", "landed against its prefix: the result is shown");
  const notMet = X.storyList(model, "notMet");
  assert.equal(notMet.cases.find((item) => item.label.startsWith("#15 ")).result, "1 stay, did not pass", "no prefix to compare with: the result is shown");
  // Spelled another way: a note on that row only, in the generic words (CMS108's own words are checked on its data).
  assert.deepEqual(X.storyList(model, "excused").cases.map((item) => item.spelling), ["The title spells it DENXPass."]);
  assert.deepEqual(X.storyList(model, "outside").cases.map((item) => item.spelling), ["The title spells it IPPFail."]);
  assert.deepEqual(met.cases.map((item) => item.spelling), [null, null]);
  // Counts add up to each list's patients; every row is in exactly one group.
  for (const bucket of X.LISTS) {
    const list = X.storyList(model, bucket);
    assert.equal(list.groups.reduce((total, group) => total + group.count, 0), list.cases.length, bucket);
    assert.deepEqual(list.groups.flatMap((group) => group.cases.map((item) => item.id)).sort(), list.cases.map((item) => item.id).sort(), bucket);
  }
  // No title with a prefix: no groups, and the full legend.
  const plain = X.buildStoryModel(paths, (path) => path === "test/cases/README.txt" ? "Case # 11 - c1 = one\nCase # 12 - c2 = two\n" : readFile(path));
  assert.equal(X.storyList(plain, "met").groups, null);
  assert.match(X.storyList(plain, "met").legend, /^A test name's first part says what it tests/);
  assert.deepEqual(X.storyList(plain, "met").cases.map((item) => item.result), ["1 stay, passed", "1 of 2 stays, passed (the other did not pass)"]);
});

test("the checked list holds passed and did not pass together, per stay", () => {
  const list = X.storyList(build(), "checked");
  assert.equal(list.heading, "3 checked (2 test patients)");
  assert.equal(list.backLabel, "← Back to 3 checked");
  assert.equal(list.stays, 3);
  assert.deepEqual(list.cases.map((item) => [item.label, item.result]), [["#11 · NUMERPass one", null], ["#12 · NUMERPass two stays", "2 stays: 1 passed, 1 did not pass"]]);
  assert.deepEqual(list.groups.map((group) => [group.heading, group.line]), [["Testing the ways to pass (NUMERPass): 2", "Built so a way to pass applies. 3 checked: 2 passed, 1 didn't pass."]]);
  assert.deepEqual(X.LISTS, [...X.BUCKETS, "checked"]);
});

test("the result bar comes from the counts: the bar is the checked stays, set aside apart; the card sentence names test patients", () => {
  const bar = X.resultBar(build());
  assert.deepEqual(bar, {
    stays: 4, excused: 1, checked: 3, met: 2, notMet: 1, patients: 4, rate: "67%",
    top: "4 counted, from 4 test patients",
    bottom: "3 checked",
    aside: { key: "excused", count: 1, label: "1 set aside", name: "1 set aside, not checked", open: "excused", openLabel: "Open the list" },
    bar: [
      { key: "met", count: 2, label: "2 passed", name: "2 passed", open: "met", openLabel: "Open the list" },
      { key: "notMet", count: 1, label: "1 did not pass", name: "1 did not pass", open: "notMet", openLabel: "Open the list" },
    ],
    fraction: {
      top: { number: "2", label: "passed", name: "2 passed, above the line", open: "met", openLabel: "Open the list" },
      bottom: { number: "3", label: "checked", name: "3 checked, below the line", open: "checked", openLabel: "Open the list" },
      rate: "= 67%",
      note: "The answer key, on test patients",
    },
    resultLine: "On 4 test patients: 2 of 3 checked passed (67%).",
  });
  assert.equal(bar.excused + bar.met + bar.notMet, bar.stays);
  assert.equal(bar.met + bar.notMet, bar.checked);
});

test("the result bar is hidden when a count is missing or the parts don't add up", () => {
  const model = build();
  const fraction = model.fraction;
  assert.equal(X.resultBar(null), null);
  assert.equal(X.resultBar(build({ missingCount: true })), null, "a missing count");
  const { paths, read: readFile } = fixture();
  assert.equal(X.resultBar(X.buildStoryModel(paths, (path) => path === "test/cases/c1/MeasureReport-c1.json" ? report([2, 1, 0, 1]) : readFile(path))), null, "initial population and denominator differ");
  const changed = (change) => X.resultBar({ ...model, fraction: { ...fraction, ...change } });
  assert.notEqual(changed({}), null);
  assert.equal(changed({ excused: fraction.excused + 1 }), null, "set aside + passed + did not pass must equal the stays");
  assert.equal(changed({ stays: fraction.stays + 1 }), null, "the stays must equal the three parts");
  assert.equal(changed({ notMet: fraction.notMet + 1 }), null, "passed + did not pass must equal the checked stays");
  assert.equal(changed({ met: fraction.met - 1, notMet: fraction.notMet + 1, needed: fraction.needed }) === null, false, "a different split that still adds up is shown");
  assert.equal(changed({ needed: 0, met: 0, notMet: 0, excused: fraction.stays }), null, "no checked stays");
  assert.equal(changed({ met: 1.5, notMet: 1.5 }), null, "counts are whole numbers");
  assert.equal(changed({ met: undefined }), null, "a count is missing");
  assert.equal(X.resultBar({ ...model, cases: null }), null, "the test patient count is missing");
  // Without the lists, the parts show but open nothing.
  const noLists = X.resultBar({ ...model, buckets: null });
  assert.deepEqual([noLists.aside, ...noLists.bar, noLists.fraction.top, noLists.fraction.bottom].map((item) => [item.open, item.openLabel]), Array(5).fill([null, null]));
});

test("every line with the rate says test patients", () => {
  const model = build({ cutoffRows: missedExclusion });
  const bar = X.resultBar(model), text = X.storyText(model);
  const lines = [bar.fraction.note, bar.resultLine, text.answer.text, text.footer].flatMap((line) => line.split(/(?<=\.) /)).filter((line) => line.includes(bar.rate));
  assert.equal(lines.length, 3);
  for (const line of lines) assert.match(line, /test patients/, line);
});

test("a case's result reads per stay", () => {
  const item = (stays, counts) => ({ stays, counts: { outside: 0, excused: 0, met: 0, notMet: 0, ...counts } });
  assert.equal(X.caseResult(item(1, { excused: 1 }), "excused"), "1 stay, set aside");
  assert.equal(X.caseResult(item(2, { notMet: 2 }), "notMet"), "2 stays, both did not pass");
  assert.equal(X.caseResult(item(2, { excused: 1, met: 1 }), "met"), "1 of 2 stays, passed (the other set aside)");
  assert.equal(X.caseResult(item(3, { excused: 1, met: 1, notMet: 1 }), "met"), "1 of 3 stays, passed (also 1 set aside, 1 did not pass)");
  assert.equal(X.caseResult(item(3, { met: 3 }), "met"), "3 stays, all passed");
  assert.equal(X.caseResult(item(1, { notMet: 1 }), "checked"), "1 stay, did not pass");
  assert.equal(X.caseResult(item(3, { excused: 1, met: 1, notMet: 1 }), "checked"), "3 stays: 1 passed, 1 did not pass, 1 set aside");
});

test("the rules line counts the rule files and the included code lists; the run line is the KO's own", () => {
  assert.deepEqual(build().rules, { libraries: 3, main: 1, helpers: 2, codeLists: 2 });
  assert.equal(X.storyText(build()).rules, "The cover sheet, 3 rule files and 2 code lists are what the computer uses to sort each stay.");
  assert.equal(X.storyText(build()).runLine, "A program runs the rules on each patient.");
  assert.equal(X.storyText(build({ codeLists: false })).rules, "The cover sheet, 3 rule files and code lists are what the computer uses to sort each stay.", "no count when the folder is not declared");
  assert.equal(X.storyText(build({ roles: false })).runLine, null);
});

test("a missing count leaves only the test patients step, and hides the answer line, footer and lists", () => {
  const model = build({ missingCount: true });
  const text = X.storyText(model);
  assert.deepEqual(text.steps.map((step) => step.key), ["cases"]);
  assert.equal(text.steps[0].open, "cases");
  assert.equal(text.answer, null);
  assert.equal(text.footer, null);
  assert.equal(X.storyList(model, "met"), null);
});

test("when the initial population and the denominator differ, the row is not shown", () => {
  const { paths, read: readFile } = fixture();
  const text = X.storyText(X.buildStoryModel(paths, (path) => path === "test/cases/c1/MeasureReport-c1.json" ? report([2, 1, 0, 1]) : readFile(path)));
  assert.deepEqual(text.steps.map((step) => step.key), ["cases"]);
});

test("answer line: the key, then our run; a run that only misses set-aside stays says so and gives its own rate", () => {
  assert.deepEqual(X.storyText(build({ cutoffRows: missedExclusion })).answer, {
    text: "The answer key, on test patients: 2 of 3 = 67%. Our own run matched CMS for 3 of 4 patients; one set-aside stay is missed, so our run gives 50%.",
    link: "Why one differs",
  });
  const two = [csvRow("c1", [1, 1, 0, 1], [1, 1, 0, 0]), exact[1], csvRow("c3", [1, 1, 1, 0], [1, 1, 0, 0]), exact[3]];
  assert.deepEqual(X.storyText(build({ cutoffRows: two })).answer, { text: "The answer key, on test patients: 2 of 3 = 67%. Our own run matched CMS for 2 of 4 patients.", link: "Why 2 differ" });
  assert.deepEqual(X.storyText(build({ cutoffRows: exact })).answer, { text: "The answer key, on test patients: 2 of 3 = 67%. Our own run matched CMS for all 4 patients.", link: null });
  assert.equal(X.storyText(withMeasureName("CMS108FHIRVTEProphylaxis", { cutoffRows: exact })).answer.text.startsWith("CMS's answer key, on test patients: 2 of 3 = 67%."), true);
  assert.equal(X.shortPercent(77 / 111), "69.4%");
  assert.equal(X.shortPercent(0.7), "70%");
});

test("without the included terminology's result, the answer line gives the key only", () => {
  assert.deepEqual(X.storyText(build()).answer, { text: "The answer key, on test patients: 2 of 3 = 67%.", link: null });
  assert.deepEqual(X.storyText(build({ vsacRows: exact })).answer, { text: "The answer key, on test patients: 2 of 3 = 67%.", link: null }, "a result for another terminology does not stand in");
});

test("quoted CSV cells, doubled quotes and CRLF line ends are read correctly", () => {
  const rows = X.parseCsv(`a,b\r\n"x, ""y""","line\nbreak"\r\n`);
  assert.deepEqual(rows, [{ a: 'x, "y"', b: "line\nbreak" }]);
});

test("the story uses plain words only", () => {
  const model = withMeasureName("CMS108FHIRVTEProphylaxis", { cutoffRows: missedExclusion }, { rationale: "Clots are a risk." });
  const text = X.storyText(model);
  // Only what is shown: string values, never object keys (the wording table is keyed by the Measure's name).
  // Exempt, as agreed: CMS's case titles and descriptions (shown as written), the "Open in FHIR DATA" label,
  // and the rationale dialog's file line.
  const shown = (value) => typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(shown) : [];
  const lists = X.BUCKETS.map((bucket) => X.storyList(model, bucket)).map(({ cases, ...rest }) => ({ ...rest, results: cases.map((item) => item.result) }));
  const { openInFhirData, ...labels } = X.STORY_LABELS;
  assert.equal(openInFhirData, "Open in FHIR DATA");
  const all = shown([text, lists, labels, X.MEASURE_WORDING, X.GENERIC_WORDING]).join("\n");
  assert.ok(all.includes("did not pass"));
  assert.doesNotMatch(all, /\bCQL\b|\bELM\b|FHIR|MeasureReport|populationBasis|VSAC/);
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
    assert.equal(X.resultBar(X.buildStoryModel(paths, (path) => workshop[`${id}/${path}`])), null, `no result bar for workshop object ${id}`);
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

test("the card line and dialog title come only from the wording table, keyed by the Measure's name", () => {
  const heading = (name) => {
    const { paths, read: readFile } = fixture();
    const measure = JSON.stringify({ resourceType: "Measure", name, library: ["http://example.org/Library/Main|1.0.0"] });
    return X.storyHeading(paths, (path) => path === "src/measure/M.json" ? measure : readFile(path), "Some <KO> name");
  };
  assert.deepEqual(heading("CMS108FHIRVTEProphylaxis"), {
    cardSubtitle: "CMS108",
    cardLine: "How hospitals are graded on preventing blood clots during hospital stays.",
    title: "Blood-clot prevention in hospital",
    subtitle: "CMS108 · Some <KO> name",
  });
  assert.equal(heading("SomeOtherMeasure"), null);
  assert.equal(heading("constructor"), null, "only the table's own keys count");
  assert.equal(X.storyHeading([], () => undefined, "x"), null, "no Measure, no heading");
});

test("cases group by test name (shared by the Story lists and FHIR DATA's case list); while searching a heading reads k of N", () => {
  const titles = ["NUMERFail a", "Something b", "IPPass c", "DENXPass d", "NUMERPass e", "DENEXPass f", "IPFail g", "NUMERPass h"];
  const items = titles.map((title) => ({ title }));
  const groups = X.groupByTestName(items, (item) => item.title);
  // IP, DENEX, NUMER, Pass before Fail; "Other tests" last; CMS's own spelling DENXPass joins DENEXPass.
  assert.deepEqual(groups.map((group) => [group.key, group.name, group.items.map((item) => item.title)]), [
    ["IPPass", "Testing who's in the measure (IPPass)", ["IPPass c"]],
    ["IPFail", "Testing who's in the measure (IPFail)", ["IPFail g"]],
    ["DENEXPass", "Testing the set-aside rules (DENEXPass)", ["DENXPass d", "DENEXPass f"]],
    ["NUMERPass", "Testing the ways to pass (NUMERPass)", ["NUMERPass e", "NUMERPass h"]],
    ["NUMERFail", "Testing the ways to pass (NUMERFail)", ["NUMERFail a"]],
    [null, "Other tests", ["Something b"]],
  ]);
  assert.equal(groups.reduce((sum, group) => sum + group.items.length, 0), items.length);
  assert.equal(X.groupByTestName([{ title: "Plain" }], (item) => item.title), null, "no prefixes, no groups");
  // Not searching: the group's size. Searching: shown of size; empty groups are left out.
  assert.deepEqual(X.shownGroups(groups, items, false).map((group) => group.heading), [
    "Testing who's in the measure (IPPass): 1", "Testing who's in the measure (IPFail): 1", "Testing the set-aside rules (DENEXPass): 2",
    "Testing the ways to pass (NUMERPass): 2", "Testing the ways to pass (NUMERFail): 1", "Other tests: 1",
  ]);
  const shown = items.filter((item) => /NUMERPass e|DENXPass d|Something/.test(item.title));
  assert.deepEqual(X.shownGroups(groups, shown, true).map((group) => [group.heading, group.items.map((item) => item.title)]), [
    ["Testing the set-aside rules (DENEXPass): 1 of 2", ["DENXPass d"]],
    ["Testing the ways to pass (NUMERPass): 1 of 2", ["NUMERPass e"]],
    ["Other tests: 1 of 1", ["Something b"]],
  ]);
  assert.deepEqual(X.shownGroups(groups, [], true), []);
});

test("with the KO's recorded run, 'set aside' and 'passed' group stays by what held them; overlaps reconcile; nothing guessed", () => {
  const model = withMeasureName("CMS108FHIRVTEProphylaxis");
  const labels = X.MEASURE_WORDING.CMS108FHIRVTEProphylaxis.partLabels;
  const [short, icu] = ["Encounter Less Than 2 Days", "Encounter With ICU Location Stay 1 Day Or More"];
  const [medical, refused] = ["Encounter With No VTE Prophylaxis Due To Medical Reason", "Encounter With No VTE Prophylaxis Due To Patient Refusal"];
  const pops = (aside, passed) => ({ "initial-population": true, denominator: true, "denominator-exclusion": aside, numerator: passed });
  const byCase = new Map([
    ["c1", [{ stay: "Encounter/e1", populations: pops(false, true), setAsideBy: [], passedBy: [medical, refused] }]],
    ["c2", [{ stay: "Encounter/a", populations: pops(false, true), setAsideBy: [], passedBy: [refused] }, { stay: "Encounter/b", populations: pops(false, false), setAsideBy: [], passedBy: [] }]],
    ["c3", [{ stay: "Encounter/e3", populations: pops(true, false), setAsideBy: [short], passedBy: [] }]],
    ["c4", []],
  ]);
  const run = (extra = {}) => ({
    setAsideParts: [short, icu], passedParts: [medical, refused], byCase, knownMisses: new Map(),
    label: (name) => ({ text: `Plain line for ${name}.`, cite: "main:1-2" }),
    // #12's second stay in the run started first in the records: the run's first stay is "stay 2 of 2".
    dates: (id) => id === "c2" ? new Map([["Encounter/a", { start: "2026-02-01", end: "2026-02-03" }], ["Encounter/b", { start: "2026-01-01", end: "2026-01-02" }]]) : null,
    ...extra,
  });
  const met = X.storyList(model, "met", run());
  // Labels come from the wording table by part name; the KO's plain line and cite sit under each.
  assert.deepEqual(met.groups.map((group) => [group.heading, group.line, group.cite, group.cases.map((row) => [row.lead, row.also])]), [
    [`${labels[medical]}: 1`, `Plain line for ${medical}.`, "main:1-2", [["Test patient #11 · 1 stay", `also: ${labels[refused]}`]]],
    [`${labels[refused]}: 2`, `Plain line for ${refused}.`, "main:1-2", [["Test patient #11 · 1 stay", `also: ${labels[medical]}`], ["Test patient #12 · stay 2 of 2, 2026-02-01 to 2026-02-03", null]]],
  ]);
  assert.equal(met.note, "Grouped by which of the 2 ways to pass each stay met, as the run recorded it. 1 stay that passed more than one way appears under each, so the counts below add up to 3 for 2 stays.");
  assert.equal(met.legend, null, "grouped by what held, the test-name legend is not needed");
  assert.equal(met.cases.length, 2, "each stay once in the list's own rows");
  assert.deepEqual(met.cases.map((row) => [row.title, row.description]), [["NUMERPass one", "Case one, as CMS wrote it"], ["NUMERPass two stays", met.cases[1].description]]);
  // An empty part still shows, with 0; set aside works the same way.
  assert.deepEqual(X.storyList(model, "excused", run()).groups.map((group) => group.heading), [`${labels[short]}: 1`, `${labels[icu]}: 0`]);
  // A stay the answer key sets aside but the run does not: its own last group, with the KO's declared reason.
  const missed = new Map(byCase); missed.set("c3", [{ stay: "Encounter/e3", populations: pops(false, false), setAsideBy: [], passedBy: [] }]);
  const known = new Map([["c3", { reason: "A declared reason.", source: "src/cli/known.json:7" }]]);
  const aside = X.storyList(model, "excused", run({ byCase: missed, knownMisses: known }));
  assert.deepEqual(aside.groups.map((group) => [group.heading, group.line, group.cite]), [[`${labels[short]}: 0`, `Plain line for ${short}.`, "main:1-2"], [`${labels[icu]}: 0`, `Plain line for ${icu}.`, "main:1-2"], ["Set aside in CMS's answer key; missed by our run: 1", "A declared reason.", "src/cli/known.json:7"]]);
  assert.equal(aside.note, "Grouped by which of the 2 reasons set each stay aside, as the run recorded it. The last group holds 1 more stay: 1 in all.");
  // Nothing guessed: no declared reason, a part without a short label, or a part without a plain line keeps the test-name groups.
  // (A missing reason only affects the list that stay is in.)
  for (const [bad, buckets] of [[run({ byCase: missed }), ["excused"]], [run({ passedParts: [medical, "Unlabelled Part"], setAsideParts: [short, "Unlabelled Part"] }), ["excused", "met"]], [run({ label: (name) => ({ text: name, cite: null }) }), ["excused", "met"]]]) {
    for (const bucket of buckets) assert.deepEqual(X.storyList(model, bucket, bad).groups.map((group) => group.key), X.storyList(model, bucket).groups.map((group) => group.key), bucket);
  }
  assert.equal(X.storyList(model, "met", run({ byCase: missed })).groups[0].key, medical, "the passed list is still fully named by the run");
  // Did not pass and never qualify keep their test-name groups and say what the run can't show.
  assert.equal(X.storyList(model, "notMet", run()).note, "The run shows which rules held, not why the others didn't.");
  assert.equal(X.storyList(model, "notMet").note, null, "without a run, nothing is said about it");
  assert.deepEqual(X.storyList(model, "outside", run()).cases.map((row) => row.lead), ["Test patient #14 · no stay in the measure"]);
  // 110 checked: passed and did not pass, each grouped as its own list is.
  const checked = X.storyList(model, "checked", run());
  assert.deepEqual(checked.groups.map((group) => [group.heading, group.line, group.groups.map((inner) => inner.heading)]), [
    ["Passed: 2", met.note, met.groups.map((group) => group.heading)],
    ["Did not pass: 1", "The run shows which rules held, not why the others didn't.", X.storyList(model, "notMet").groups.map((group) => group.heading)],
  ]);
  // Without the run, the lists are as before.
  assert.equal(X.storyList(model, "met").note, null);
  assert.ok(X.storyList(model, "checked").groups.every((group) => !group.groups));
});
