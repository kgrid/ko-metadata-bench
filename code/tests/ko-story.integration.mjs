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
    assert.deepEqual(model.fraction, { stays: sums.denominator, excused: sums["denominator-exclusion"], needed: 110, met: sums.numerator, notMet: 33, rate: 0.7 });
    const stays = reports.map((report) => report.group[0].population.find((item) => item.code.coding[0].code === "initial-population").count);
    assert.equal(stays.filter((count) => count === 0).length, 7, "7 cases are not in the measure");
    assert.equal(stays.filter((count) => count === 2).length, 5, "5 cases have 2 stays");
    assert.equal(Math.max(...stays), 2);
    assert.equal(model.outside, 7);
    assert.deepEqual(model.multiStay, { count: 5, allTwo: true });
  });

  test(`${name}: the story reads as planned for CMS108`, () => {
    const model = X.buildStoryModel(paths, readFile);
    assert.deepEqual(model.rules, { libraries: 7, main: 1, helpers: 6, codeLists: 53 });
    assert.equal(model.exclusionKinds, 6);
    assert.equal(X.hasStory(paths, readFile), true);
    const text = X.storyText(model);
    assert.deepEqual(text.context, {
      text: "Blood clots in the leg veins, which can travel to the lungs, are a known risk of being in hospital. Medicine, or devices that squeeze the legs, can lower that risk.",
      link: "From the measure's own rationale",
    });
    assert.equal(text.question, "For adult hospital stays, was clot prevention given by the day after admission, or did the chart record why not?");
    assert.equal(text.unitLine, "We count hospital stays, not people.");
    assert.equal(text.windowLine, "For stays where general, spinal or epidural anesthesia ends the day after admission, that day and the next also count.");
    assert.deepEqual(text.steps.map(({ number, label, note, name, open, openLabel }) => ({ number, label, note, name, open, openLabel })), [
      { number: "138", label: "hospital stays", note: null, name: "138 hospital stays", open: null, openLabel: null },
      { number: "− 28", label: "set aside", note: null, name: "28 set aside", open: "excused", openLabel: "Open the list" },
      { number: "110", label: "stays checked", note: null, name: "110 stays checked", open: null, openLabel: null },
      { number: "77", label: "passed", note: null, name: "77 passed", open: "met", openLabel: "Open the list" },
      { number: "= 70%", label: "", note: "77 of 110", name: "= 70%", open: null, openLabel: null },
    ]);
    // First view: under 138 only where the stays come from; the rest of each note sits under "More about this".
    assert.deepEqual(text.steps[0].noteParts, [{ text: "from 140 test patients" }]);
    assert.equal(text.firstLine, "Test patients, not real care. Click any number to see who's in it.");
    assert.deepEqual(text.moreNotes, {
      excused: "28 set aside: stay under 2 calendar days, early intensive care, comfort care only, main diagnosis of stroke or a mental health condition, certain surgeries.",
      met: "77 passed: prevention given in time, or a recorded reason why not.",
      patients: [
        { text: "Of the 140 test patients" }, { text: ": " }, { text: "7 never qualify", open: "outside", openLabel: "7 never qualify. Open the list", linkText: "7 never qualify (see who)" }, { text: ", " }, { text: "5 have two stays" }, { text: "." },
      ],
    });
    assert.deepEqual(X.storyHeading(paths, readFile, "VTE Prophylaxis DQM KO"), {
      cardSubtitle: "CMS108",
      cardLine: "How hospitals are checked on preventing blood clots during a hospital stay.",
      title: "Blood-clot prevention in hospital",
      subtitle: "CMS108 · VTE Prophylaxis DQM KO",
    });
    assert.deepEqual(text.steps[3].beside, { key: "notMet", number: "33", label: "did not pass", name: "33 did not pass", open: "notMet", openLabel: "Open the list" });
    assert.equal(text.rules, "The cover sheet, 7 rule files and 53 code lists are what the computer uses to sort each stay.");
    assert.equal(text.runLine, "To get the rate, a program runs these rules on each test patient's records and reports where each stay lands. Adding those up gives the rate.");
    assert.deepEqual(text.answer, {
      text: "CMS's answer key, on test patients: 77 of 110 = 70%. Our own run matched CMS for 139 of 140 patients; one set-aside stay is missed, so our run gives 69.4%.",
      link: "Why one differs",
    });
    assert.equal(text.footer, "These test patients come with the measure, built to check its rules. 70% describes test patients, not any hospital. The measure checks whether prevention was given, not whether anyone got a clot.");
  });

  test(`${name}: our recorded run matches 139 of the 140 cases and gives 77 of 111`, () => {
    const run = X.buildStoryModel(paths, readFile).run;
    assert.equal(run.rows, 140);
    assert.equal(run.matches, 139);
    assert.deepEqual(run.expected, { "initial-population": 138, denominator: 138, "denominator-exclusion": 28, numerator: 77 });
    assert.deepEqual(run.actual, { "initial-population": 138, denominator: 138, "denominator-exclusion": 27, numerator: 77 });
  });

  test(`${name}: the four lists, per stay, match the expected MeasureReports read directly`, () => {
    const model = X.buildStoryModel(paths, readFile);
    const titles = new Map(readFile("test/cases/README.txt").split(/\r?\n/).map((line) => /^Case # (\d+) - (\S+) = (.*)$/.exec(line.trim())).filter(Boolean).map((match) => [match[2], `#${match[1]} · ${match[3].trim()}`]));
    const expected = { outside: [], excused: [], met: [], notMet: [] };
    for (const path of paths.filter((item) => /^test\/cases\/[^/]+\/MeasureReport-[^/]+\.json$/.test(item))) {
      const report = JSON.parse(readFile(path));
      const count = (code) => report.group[0].population.find((item) => item.code.coding[0].code === code).count;
      const label = titles.get(path.split("/")[2]);
      const per = { outside: count("initial-population") === 0 ? 1 : 0, excused: count("denominator-exclusion"), met: count("numerator"), notMet: count("denominator") - count("denominator-exclusion") - count("numerator") };
      for (const bucket of Object.keys(per)) for (let index = 0; index < per[bucket]; index += 1) expected[bucket].push(label);
    }
    const lists = Object.fromEntries(X.BUCKETS.map((bucket) => [bucket, X.storyList(model, bucket)]));
    assert.deepEqual(Object.fromEntries(Object.entries(expected).map(([bucket, labels]) => [bucket, labels.length])), { outside: 7, excused: 28, met: 77, notMet: 33 });
    for (const bucket of X.BUCKETS) {
      assert.equal(lists[bucket].stays, bucket === "outside" ? 7 : expected[bucket].length, bucket);
      assert.deepEqual([...new Set(expected[bucket])].sort(), lists[bucket].cases.map((item) => item.label).sort(), bucket);
    }
    assert.deepEqual(X.BUCKETS.map((bucket) => lists[bucket].heading), ["7 test patients never qualify", "28 stays set aside (28 test patients)", "77 stays passed (76 test patients)", "33 stays did not pass (31 test patients)"]);
    // FHIR DATA's way back names the list the way its number reads on the Story.
    assert.deepEqual(X.BUCKETS.map((bucket) => lists[bucket].backLabel), ["← Back to 7 never qualify", "← Back to 28 set aside", "← Back to 77 passed", "← Back to 33 did not pass"]);
    assert.equal(lists.excused.walkthrough, "See the 6 kinds of set-aside, with the exact rules");
    assert.equal(lists.met.reasons, "Recorded reasons that also pass: low clot risk, already on certain strong hospital blood thinners, blood already thin on testing, a medical reason against both medicine and leg devices, or the patient said no.");
    assert.deepEqual(["outside", "excused", "notMet"].map((bucket) => lists[bucket].reasons), [null, null, null]);
    const result = (bucket, number) => lists[bucket].cases.find((item) => item.label.startsWith(`#${number} `))?.result;
    assert.equal(result("met", 96), "1 of 2 stays, passed (the other did not pass)");
    assert.equal(result("notMet", 96), "1 of 2 stays, did not pass (the other passed)");
    assert.equal(result("excused", 97), "1 of 2 stays, set aside (the other passed)");
    assert.equal(result("met", 97), "1 of 2 stays, passed (the other set aside)");
    // Ordinary single-stay rows carry no result line (their group says it).
    assert.equal(result("excused", 128), null);
    assert.equal(result("outside", 5), null);
    assert.equal(result("notMet", 114), null);
    // Exactly the rows with a result line: the cases with 2 stays.
    const withResult = (bucket) => lists[bucket].cases.filter((entry) => entry.result).map((entry) => entry.label.split(" · ")[0]);
    assert.deepEqual(X.BUCKETS.map(withResult), [[], ["#97"], ["#95", "#96", "#97"], ["#96", "#125", "#126"]]);
    // Grouped by test name, computed from the titles; every group line, and counts that add up to the list's patients.
    const groups = (bucket) => lists[bucket].groups.map((group) => [group.heading, group.line]);
    assert.deepEqual(groups("outside"), [["Testing who's in the measure (IPFail): 7", "Built to stay out of the measure. Never qualified."]]);
    assert.deepEqual(groups("excused"), [
      ["Testing the set-aside rules (DENEXPass): 27", "Built so a set-aside rule applies. Set aside."],
      ["Testing the ways to pass (NUMERPass): 1", "Built so a way to pass applies. 1 of its 2 stays was set aside."],
    ]);
    assert.deepEqual(groups("met"), [["Testing the ways to pass (NUMERPass): 76", "Built so a way to pass applies. Passed."]]);
    assert.deepEqual(groups("notMet"), [
      ["Testing who's in the measure (IPPass): 3", "Built to be in the measure. Checked, and didn't pass."],
      ["Testing the set-aside rules (DENEXFail): 12", "Built so a set-aside rule does not apply. Checked, and didn't pass."],
      ["Testing the ways to pass (NUMERPass): 1", "Built so a way to pass applies. 1 of its 2 stays didn't pass."],
      ["Testing the ways to pass (NUMERFail): 15", "Built so no way to pass applies. Checked, and didn't pass."],
    ]);
    for (const bucket of X.BUCKETS) {
      assert.equal(lists[bucket].groups.reduce((total, group) => total + group.count, 0), lists[bucket].cases.length, bucket);
      assert.deepEqual(lists[bucket].groups.flatMap((group) => group.cases.map((entry) => entry.id)).sort(), lists[bucket].cases.map((entry) => entry.id).sort(), bucket);
      assert.equal(lists[bucket].legend, "Test names: IP = in the measure, DENEX = set aside, NUMER = passed; Pass or Fail = whether the case should land there.");
      assert.equal(lists[bucket].descriptionsNote, "Descriptions are CMS's own words.");
    }
    // #96 sits in its own prefix's group in both lists it has a stay in; #128 is in the DENEXPass group with its title as written.
    const groupOf = (bucket, number) => lists[bucket].groups.find((group) => group.cases.some((entry) => entry.label.startsWith(`#${number} `)))?.key;
    assert.deepEqual([groupOf("met", 96), groupOf("notMet", 96), groupOf("excused", 97), groupOf("excused", 128)], ["NUMERPass", "NUMERPass", "NUMERPass", "DENEXPass"]);
    const row128 = lists.excused.cases.find((entry) => entry.label.startsWith("#128 "));
    assert.equal(row128.label, "#128 · DENXPass SCIPGenSurgRank1ProRvltDTDrgEnc");
    assert.equal(row128.spelling, "CMS's title spells it DENXPass.");
    assert.deepEqual(X.BUCKETS.map((bucket) => lists[bucket].cases.filter((entry) => entry.spelling).map((entry) => entry.label.split(" · ")[0])), [[], ["#128"], [], []]);
    // Rows in a group run by case number.
    for (const bucket of X.BUCKETS) for (const group of lists[bucket].groups) {
      const numbers = group.cases.map((entry) => Number(entry.label.slice(1).split(" ")[0]));
      assert.deepEqual(numbers, [...numbers].sort((a, b) => a - b), `${bucket} ${group.key}`);
    }
    const item = lists.notMet.cases.find((entry) => entry.label.startsWith("#114 "));
    assert.equal(item.label, "#114 · NUMERFail INR30");
    assert.equal(item.description, ">18, LOS<120 day.Lab INR=3.0", "the description FHIR DATA shows, as written");
  });

  test(`${name}: the 110 list is every checked stay (passed and did not pass), from the MeasureReports read directly`, () => {
    const model = X.buildStoryModel(paths, readFile);
    const checked = new Map();
    for (const path of paths.filter((item) => /^test\/cases\/[^/]+\/MeasureReport-[^/]+\.json$/.test(item))) {
      const report = JSON.parse(readFile(path));
      const count = (code) => report.group[0].population.find((item) => item.code.coding[0].code === code).count;
      const stays = count("denominator") - count("denominator-exclusion");
      if (stays > 0) checked.set(path.split("/")[2], stays);
    }
    const list = X.storyList(model, "checked");
    assert.equal([...checked.values()].reduce((total, value) => total + value, 0), 110);
    assert.equal(list.stays, 110);
    assert.equal(list.cases.length, checked.size);
    assert.deepEqual(list.cases.map((item) => item.id).sort(), [...checked.keys()].sort());
    assert.equal(list.heading, `110 stays checked (${checked.size} test patients)`);
    assert.equal(list.backLabel, "← Back to 110 stays checked");
    const result = (number) => list.cases.find((item) => item.label.startsWith(`#${number} `))?.result;
    assert.equal(result(114), null, "a single stay as its prefix expects: no result line");
    assert.equal(result(96), "2 stays: 1 passed, 1 did not pass");
    assert.equal(result(97), "2 stays: 1 passed, 1 set aside");
    assert.equal(result(128), undefined, "a set-aside stay is not checked");
    assert.deepEqual(list.cases.filter((item) => item.result).map((item) => item.label.split(" · ")[0]).sort(), ["#125", "#126", "#95", "#96", "#97"]);
    assert.deepEqual(list.groups.map((group) => [group.heading, group.line]), [
      ["Testing who's in the measure (IPPass): 3", "Built to be in the measure. 3 checked: 0 passed, 3 didn't pass."],
      ["Testing the set-aside rules (DENEXFail): 12", "Built so a set-aside rule does not apply. 12 checked: 0 passed, 12 didn't pass."],
      ["Testing the ways to pass (NUMERPass): 76", "Built so a way to pass applies. 78 checked: 77 passed, 1 didn't pass."],
      ["Testing the ways to pass (NUMERFail): 15", "Built so no way to pass applies. 17 checked: 0 passed, 17 didn't pass."],
    ]);
    assert.equal(list.groups.reduce((total, group) => total + group.count, 0), checked.size, "group counts add up to the list's patients");
    const checkedStays = list.groups.map((group) => Number(group.line.match(/(\d+) checked:/)[1]));
    assert.equal(checkedStays.reduce((total, value) => total + value, 0), 110, "and the stays in the group lines add up to 110");
  });

  test(`${name}: the result bar and the card sentence, from the counts; every 70% says "test patients" in the same line`, () => {
    const model = X.buildStoryModel(paths, readFile);
    const bar = X.resultBar(model);
    assert.deepEqual({ stays: bar.stays, excused: bar.excused, checked: bar.checked, met: bar.met, notMet: bar.notMet, patients: bar.patients, rate: bar.rate },
      { stays: 138, excused: 28, checked: 110, met: 77, notMet: 33, patients: 140, rate: "70%" });
    assert.equal(bar.top, "138 hospital stays, from 140 test patients");
    assert.equal(bar.bottom, "110 stays checked");
    assert.deepEqual([bar.aside, ...bar.bar].map((item) => [item.label, item.name, item.open]), [
      ["28 set aside", "28 set aside, not checked", "excused"], ["77 passed", "77 passed", "met"], ["33 did not pass", "33 did not pass", "notMet"],
    ]);
    assert.deepEqual(bar.fraction, {
      top: { number: "77", label: "passed", name: "77 passed, above the line", open: "met", openLabel: "Open the list" },
      bottom: { number: "110", label: "stays checked", name: "110 stays checked, below the line", open: "checked", openLabel: "Open the list" },
      rate: "= 70%",
      note: "CMS's answer key, on test patients",
    });
    assert.equal(bar.resultLine, "On CMS's 140 test patients: 77 of 110 checked stays passed (70%).");
    const text = X.storyText(model);
    const lines = [bar.fraction.note, bar.resultLine, text.answer.text, text.footer, ...text.steps.map((step) => step.number)].flatMap((line) => line.split(/(?<=\.) /));
    const withRate = lines.filter((line) => line.includes("70%"));
    assert.ok(withRate.length >= 3);
    for (const line of withRate.filter((line) => line !== "= 70%")) assert.match(line, /test patients/, line);
  });

  test(`${name}: the rationale is the Measure's own, on the line the file holds it`, () => {
    const model = X.buildStoryModel(paths, readFile);
    const file = "src/measure/CMS108FHIRVTEProphylaxis.json";
    const lines = readFile(file).split(/\r?\n/);
    assert.equal(model.rationale.file, file);
    assert.equal(model.rationale.line, 2064);
    assert.match(lines[2063], /^\s*"rationale"\s*:/);
    assert.equal(model.rationale.text, JSON.parse(readFile(file)).rationale);
    assert.ok(model.rationale.text.startsWith("The estimated annual incidence of deep-vein thrombosis (DVT) and pulmonary embolism (PE)"));
  });

  test(`${name}: the walkthrough button names the 6 exclusions`, () => {
    assert.equal(Roles.walkthroughButtonText(Roles.buildRolesModel(paths, readFile)), "Open the 6 exclusions");
  });
}
