import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { inflateSync } from "fflate";
import { installEmbeddedText } from "../app/embedded-text.js";
import * as X from "../app/ko-story.js";
import * as Roles from "../app/ko-roles.js";
import { storyRun } from "../app/fhir-case-explorer.js";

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
    assert.equal(text.question, "For qualifying adult hospital stays, was clot prevention given by the day after admission, or did the chart record why not?");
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
      cardLine: "How hospitals are graded on preventing blood clots during hospital stays.",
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
      assert.equal(lists[bucket].descriptionsNote, "Under each patient, in grey: CMS's test name and description, in CMS's own words.");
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

  test(`${name}: with the KO's recorded run, 28 and 77 are grouped by what held each stay; the counts reconcile`, () => {
    const model = X.buildStoryModel(paths, readFile), run = storyRun(paths, readFile);
    const why = JSON.parse(readFile(run.file));
    const roles = JSON.parse(readFile(paths.find((path) => /(^|\/)library-roles\.json$/.test(path))));
    // Each short label is keyed by the part's name in the recorded run, and each part has the KO's own plain line.
    const labels = X.MEASURE_WORDING.CMS108FHIRVTEProphylaxis.partLabels;
    const plainOf = new Map([...roles.walkthrough.exclusions, ...roles.numeratorPaths.paths].map((part) => [part.name, part]));
    const LABELS = {
      setAsideBy: [["Encounter Less Than 2 Days", "Stay under 2 calendar days"], ["Encounter With ICU Location Stay 1 Day Or More", "Early intensive care"], ["Encounter With Principal Diagnosis Of Mental Disorder Or Stroke", "Main diagnosis of stroke or a mental health condition"], ["Encounter With Principal Procedure Of Selected Surgery", "Certain surgeries"], ["Encounter With Intervention Comfort Measures From Day Of Start Of Hospitalization To Day After Admission", "Comfort care by the day after admission"], ["Encounter With Intervention Comfort Measures On Day Of Or Day After Procedure", "Comfort care after anesthesia"]],
      passedBy: [["Encounter With VTE Prophylaxis Received From Day Of Start Of Hospitalization To Day After Admission Or Procedure", "Prevention given in time"], [why.parts.passedBy.parts[1].name, "Oral factor Xa blood thinner with a qualifying condition"], ["Encounter With Low Risk For VTE Or Anticoagulant Administered", "Low clot risk, INR above 3.0, or certain strong blood thinners"], ["Encounter With No VTE Prophylaxis Due To Medical Reason", "Medical reason recorded"], ["Encounter With No VTE Prophylaxis Due To Patient Refusal", "Patient refused"]],
    };
    assert.match(why.parts.passedBy.parts[1].name, /^"Encounter With Medication Oral Factor Xa Inhibitor Administered On Day Of Or Day After Admission Or Procedure" intersect /);
    for (const [key, pairs] of Object.entries(LABELS)) {
      assert.deepEqual(why.parts[key].parts.map((part) => part.name), pairs.map(([part]) => part), key);
      for (const [part, label] of pairs) { assert.equal(labels[part], label, part); assert.ok(plainOf.get(part)?.plain, `${part} has the KO's plain line`); }
    }
    assert.equal(Object.keys(labels).length, 11);
    const excused = X.storyList(model, "excused", run), met = X.storyList(model, "met", run);
    const cite = (part) => plainOf.get(part).definedAt;
    assert.deepEqual(excused.groups.map((group) => [group.heading, group.cite]), [
      ["Stay under 2 calendar days: 2", "main:83-85"], ["Early intensive care: 2", "main:87-94"], ["Main diagnosis of stroke or a mental health condition: 3", "main:96-100"],
      ["Certain surgeries: 9", "main:102-110"], ["Comfort care by the day after admission: 10", "main:131-134"], ["Comfort care after anesthesia: 3", "main:121-129"],
      ["Set aside in CMS's answer key; missed by our run: 1", "src/cli/known-limitations.json:18"],
    ]);
    assert.deepEqual(met.groups.map((group) => [group.heading, group.cite]), [
      ["Prevention given in time: 21", "main:170-185"], ["Oral factor Xa blood thinner with a qualifying condition: 10", "main:138-142"],
      ["Low clot risk, INR above 3.0, or certain strong blood thinners: 19", "main:236-238"], ["Medical reason recorded: 10", "main:284-290"], ["Patient refused: 18", "main:404-406"],
    ]);
    for (const [group, [part]] of excused.groups.slice(0, 6).map((group, index) => [group, LABELS.setAsideBy[index]])) assert.deepEqual([group.line, group.cite], [plainOf.get(part).plain, cite(part)]);
    for (const [group, [part]] of met.groups.map((group, index) => [group, LABELS.passedBy[index]])) assert.deepEqual([group.line, group.cite], [plainOf.get(part).plain, cite(part)]);
    // #128: the answer key sets it aside, the run doesn't; its line is the KO's declared reason, quoted.
    const known = JSON.parse(readFile("src/cli/known-limitations.json")).terminologies["cms-cutoff"].known_mismatches;
    assert.deepEqual(excused.groups.at(-1).cases.map((row) => row.number), [128]);
    assert.equal(excused.groups.at(-1).line, known.find((item) => item.case_number === 128).reason);
    assert.ok(readFile("src/cli/known-limitations.json").split("\n")[17].includes(JSON.stringify(excused.groups.at(-1).line)), "line 18 holds the reason");
    // The counts reconcile: 29 under the reasons = 27 stays + 2 under two; with #128, 28. 78 under the ways = 77 + 1.
    assert.equal(excused.note, "Grouped by which of the 6 reasons set each stay aside, as the run recorded it. 2 stays set aside by more than one reason appear under each, so the counts below add up to 29 for 27 stays. The last group holds 1 more stay: 28 in all.");
    assert.equal(met.note, "Grouped by which of the 5 ways to pass each stay met, as the run recorded it. 1 stay that passed more than one way appears under each, so the counts below add up to 78 for 77 stays.");
    assert.equal(excused.cases.length, 28);
    assert.equal(met.cases.length, 77);
    assert.equal(excused.groups.slice(0, 6).reduce((total, group) => total + group.count, 0), 29);
    assert.equal(met.groups.reduce((total, group) => total + group.count, 0), 78);
    // Every row is a stay the recorded run names, under each part it lists, and nowhere else; "also" names the others.
    const recorded = new Map(why.cases.flatMap((entry) => entry.stays.map((stay) => [stay.stay, { ...stay, case_id: entry.case_id }])));
    for (const [list, key, pairs, groups] of [[excused, "setAsideBy", LABELS.setAsideBy, excused.groups.slice(0, 6)], [met, "passedBy", LABELS.passedBy, met.groups]]) {
      groups.forEach((group, index) => {
        const part = pairs[index][0];
        for (const row of group.cases) {
          const stay = recorded.get(row.stay);
          assert.equal(stay.case_id, row.id, row.lead);
          assert.ok(stay[key].includes(part), `${row.lead} is held by ${part}`);
          const others = stay[key].filter((other) => other !== part).map((other) => labels[other]);
          assert.equal(row.also, others.length ? `also: ${others.join("; ")}` : null, row.lead);
        }
        const expected = [...recorded.values()].filter((stay) => stay[key].includes(part) && (key === "setAsideBy" || !stay.populations["denominator-exclusion"])).map((stay) => stay.stay).sort();
        assert.deepEqual(group.cases.map((row) => row.stay).sort(), expected, group.heading);
      });
      assert.equal(new Set(list.cases.map((row) => row.stay).filter(Boolean)).size, list.cases.filter((row) => row.stay).length);
    }
    const alsoRows = (list) => list.groups.flatMap((group) => group.cases.filter((row) => row.also).map((row) => `${group.label} | ${row.lead} | ${row.also}`));
    assert.deepEqual(alsoRows(excused), [
      "Comfort care by the day after admission | Test patient #32 · 1 stay | also: Comfort care after anesthesia",
      "Comfort care by the day after admission | Test patient #136 · 1 stay | also: Comfort care after anesthesia",
      "Comfort care after anesthesia | Test patient #32 · 1 stay | also: Comfort care by the day after admission",
      "Comfort care after anesthesia | Test patient #136 · 1 stay | also: Comfort care by the day after admission",
    ]);
    assert.deepEqual(alsoRows(met), [
      "Prevention given in time | Test patient #96 · stay 2 of 2, 2026-11-01 to 2026-11-26 | also: Low clot risk, INR above 3.0, or certain strong blood thinners",
      "Low clot risk, INR above 3.0, or certain strong blood thinners | Test patient #96 · stay 2 of 2, 2026-11-01 to 2026-11-26 | also: Prevention given in time",
    ]);
    // Patients with two stays say which stay, by its dates in the records.
    const twoStays = [excused, met].flatMap((list) => list.cases.filter((row) => /stay \d of/.test(row.lead)).map((row) => row.lead)).sort();
    assert.deepEqual(twoStays, ["Test patient #95 · stay 1 of 2, 2026-04-01 to 2026-04-05", "Test patient #95 · stay 2 of 2, 2026-11-01 to 2026-11-26", "Test patient #96 · stay 2 of 2, 2026-11-01 to 2026-11-26", "Test patient #97 · stay 1 of 2, 2026-04-01 to 2026-04-05", "Test patient #97 · stay 2 of 2, 2026-11-01 to 2026-11-26"]);
    // Did not pass and never qualify keep their test-name groups, with the line about what the run can't show.
    for (const bucket of ["notMet", "outside"]) {
      const list = X.storyList(model, bucket, run), plain = X.storyList(model, bucket);
      assert.equal(list.note, "The run shows which rules held, not why the others didn't.");
      assert.deepEqual(list.groups.map((group) => group.heading), plain.groups.map((group) => group.heading));
    }
    assert.deepEqual(X.storyList(model, "notMet", run).groups.map((group) => group.heading), ["Testing who's in the measure (IPPass): 3", "Testing the set-aside rules (DENEXFail): 12", "Testing the ways to pass (NUMERPass): 1", "Testing the ways to pass (NUMERFail): 15"]);
    // The 7 that never qualify: numbers read straight from the MeasureReports (initial population 0).
    const neverIn = paths.filter((path) => /^test\/cases\/[^/]+\/MeasureReport-[^/]+\.json$/.test(path)).map((path) => [path.split("/")[2], JSON.parse(readFile(path))])
      .filter(([, report]) => report.group[0].population.find((item) => item.code.coding[0].code === "initial-population").count === 0).map(([id]) => model.buckets.find((item) => item.id === id).number).sort((a, b) => a - b);
    assert.equal(neverIn.length, 7);
    assert.deepEqual(X.storyList(model, "outside", run).cases.map((row) => row.lead), neverIn.map((number) => `Test patient #${number} · no stay in the measure`));
    // 110: passed (grouped as the 77 list) and did not pass (grouped as the 33 list).
    const checked = X.storyList(model, "checked", run);
    assert.deepEqual(checked.groups.map((group) => [group.heading, group.groups.map((inner) => inner.heading)]), [
      ["Passed: 77", met.groups.map((group) => group.heading)],
      ["Did not pass: 33", X.storyList(model, "notMet", run).groups.map((group) => group.heading)],
    ]);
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
    // "In brief": 4 sentences, each found word for word in Measure.rationale as the file holds it, in the text's own order.
    const measureRationale = JSON.parse(readFile(file)).rationale;
    assert.deepEqual(model.rationale.brief, {
      heading: "In brief",
      items: [
        "The estimated annual incidence of deep-vein thrombosis (DVT) and pulmonary embolism (PE), known collectively as venous thromboembolism (VTE), ranges from 350,000 to 600,000 (Maynard, 2016).",
        "VTE is a known complication of hospitalization, frequently extending the length of stay and increasing hospital mortality (Maynard, 2016).",
        "The majority of fatal events occur as sudden or abrupt death, underscoring the importance of prevention as the most critical action step for reducing death from PE (Geerts et al., 2008).",
        "Despite its proven effectiveness, VTE prophylaxis remains underused or inappropriately used in both medical and surgical patients (Kahn et al., 2018).",
      ],
      fullHeading: "Full text, as written by CMS",
    });
    for (const quote of model.rationale.brief.items) assert.ok(measureRationale.includes(quote), quote);
    const at = model.rationale.brief.items.map((quote) => measureRationale.indexOf(quote));
    assert.deepEqual(at, [...at].sort((a, b) => a - b));
    // Each is a whole sentence: it starts the text or a paragraph, or follows the end of another sentence; it ends with ".".
    for (const [index, quote] of model.rationale.brief.items.entries()) {
      assert.match(measureRationale.slice(0, at[index]), /(^|[.)]\s+)$/, quote);
      assert.ok(quote.endsWith("."), quote);
    }
  });

  test(`${name}: the walkthrough button names the 6 exclusions`, () => {
    assert.equal(Roles.walkthroughButtonText(Roles.buildRolesModel(paths, readFile)), "Open the 6 exclusions");
  });
}
