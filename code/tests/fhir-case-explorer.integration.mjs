import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { deflateRawSync } from "node:zlib";
import { readFileSync } from "node:fs";
import test from "node:test";
import { inflateSync } from "fflate";
import { installEmbeddedText } from "../app/embedded-text.js";
import * as X from "../app/fhir-case-explorer.js";
import * as Story from "../app/ko-story.js";

// CMS108-data checks for the FHIR test-data explorer (run by npm run test:regression, not inside the workshop fixture).

const codeRoot = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, codeRoot), "utf8");
const B0932 = "b0932ba4-4dfc-43ad-aa67-fbaee9638d3b";

function literal(source, name) {
  const value = source.match(new RegExp(`^const ${name}(?:[^=\\n]*)= *([\\s\\S]*?);$`, "m"))?.[1];
  assert.ok(value, `Missing generated data: ${name}`);
  return JSON.parse(value);
}

function objectFiles(files, id) {
  const prefix = `${id}/`;
  return { paths: Object.keys(files).filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length)), read: (path) => files[prefix + path] };
}

const server = read("app/generated-ko-data.ts");
const embedded = literal(server, "objectFileOverrides");
installEmbeddedText(embedded, literal(server, "compressedTextOverrides"), inflateSync);
const cms108 = objectFiles(embedded, 1);
const readme = cms108.read("test/cases/README.txt");
const cases = X.listCases(cms108.paths, cms108.read, readme);

test("CMS108 has FHIR test cases: 140 cases discovered", () => {
  assert.equal(X.hasFhirTestCases(cms108.paths, cms108.read), true);
  assert.equal(X.caseFolders(cms108.paths).size, 140);
  assert.equal(cases.length, 140);
});

test("case list uses MADiE numbers and titles from README.txt; the entry without a folder is skipped", () => {
  const index = X.parseCaseIndex(readme);
  assert.equal(index.size, 141);
  assert.equal(index.get("eacabf8a-bf5b-4bcf-b83d-825fec8440df")?.number, 4);
  assert.ok(!cases.some((item) => item.id === "eacabf8a-bf5b-4bcf-b83d-825fec8440df"));
  const item = cases.find((entry) => entry.id === B0932);
  assert.deepEqual([item.number, item.title], [128, "DENXPass SCIPGenSurgRank1ProRvltDTDrgEnc"]);
  assert.equal(X.caseLabel(item), "128 · DENXPass SCIPGenSurgRank1ProRvltDTDrgEnc");
  assert.deepEqual(cases.map((entry) => entry.number), [...cases.map((entry) => entry.number)].sort((a, b) => a - b));
  assert.deepEqual(X.filterCases(cases, "b0932ba4").map((entry) => entry.id), [B0932]);
  assert.deepEqual(X.filterCases(cases, "128 GenSurg").map((entry) => entry.id), [B0932]);
});

test("the expected MeasureReport is never in the inventory, and its counts are the file's", () => {
  for (const item of cases) {
    const loaded = X.loadCase(cms108.paths, cms108.read, item.id);
    assert.ok(loaded.resources.every((entry) => entry.type !== "MeasureReport"), item.id);
    assert.ok(X.resourceInventory(loaded).every((group) => group.type !== "MeasureReport"), item.id);
    assert.deepEqual(loaded.problems, [], item.id);
    const file = X.caseFolders(cms108.paths).get(item.id).find((name) => name.startsWith("MeasureReport-"));
    const report = JSON.parse(cms108.read(`test/cases/${item.id}/${file}`));
    const fileCounts = Object.fromEntries(report.group[0].population.map((population) => [population.code.coding[0].code, population.count]));
    for (const population of loaded.expected.populations) assert.equal(population.count, fileCounts[population.code], `${item.id} ${population.code}`);
  }
  const loaded = X.loadCase(cms108.paths, cms108.read, B0932);
  assert.deepEqual(loaded.expected.populations.map((population) => population.count), [1, 1, 1, 0]);
  assert.equal(loaded.expected.description, "SCIP_ principal GenSurg with procedure datetime DuringEnc");
});

test("references resolve inside the case: 761 resolve, the 24 dangling ones in CMS's data stay unresolved", () => {
  let resolved = 0, unresolved = 0;
  for (const item of cases) {
    const loaded = X.loadCase(cms108.paths, cms108.read, item.id);
    const keys = new Set(loaded.resources.map(X.resourceKey));
    for (const entry of loaded.resources) {
      for (const reference of X.resourceReferences(loaded, entry)) {
        if (reference.target) { resolved += 1; assert.ok(keys.has(reference.target)); assert.equal(reference.target, reference.reference); }
        else unresolved += 1;
      }
    }
  }
  assert.equal(resolved, 761);
  assert.equal(unresolved, 24);
});

test("case summary and detail show only facts as written in the files (b0932ba4)", () => {
  const loaded = X.loadCase(cms108.paths, cms108.read, B0932);
  const summary = X.caseSummary(loaded);
  const encounterFile = JSON.parse(cms108.read(`test/cases/${B0932}/Encounter-b361588d-c4e6-4511-9d40-4e8b2aaa703c.json`));
  assert.equal(summary.birthDate, "2001-09-01");
  assert.equal(summary.encounters.length, 1);
  assert.equal(summary.encounters[0].start, encounterFile.period.start);
  assert.equal(summary.encounters[0].end, encounterFile.period.end);
  assert.equal(summary.encounters[0].days, 120);
  assert.deepEqual(summary.typeCounts, [["Patient", 1], ["Encounter", 1], ["Procedure", 1], ["Claim", 1], ["Coverage", 1], ["Organization", 1], ["Practitioner", 1]]);
  const procedure = loaded.resources.find((entry) => entry.type === "Procedure");
  const fields = X.readableFields(procedure.resource);
  assert.deepEqual(fields.codes.map((code) => [code.path, code.code]), [["code", "0F150D3"]]);
  assert.ok(fields.dates.some((date) => date.path === "performedDateTime" && date.value === "2026-09-02T09:00:00.000+00:00"));
  assert.equal(procedure.text, cms108.read(`test/cases/${B0932}/${procedure.file}`), "raw JSON is the file's own text");
  assert.deepEqual(X.resourceReferences(loaded, procedure).map((reference) => reference.target), [`Patient/${B0932}`]);
});

test("summaries are identical in different time zones (no conversion)", () => {
  const script = `import * as X from ${JSON.stringify(new URL("../app/fhir-case-explorer.js", import.meta.url).href)};
    const files = JSON.parse(process.argv[1]); const read = (p) => files[p];
    console.log(JSON.stringify(X.caseSummary(X.loadCase(Object.keys(files), read, ${JSON.stringify(B0932)}))));`;
  const files = Object.fromEntries(cms108.paths.filter((path) => path.startsWith(`test/cases/${B0932}/`)).map((path) => [path, cms108.read(path)]));
  const run = (tz) => spawnSync(process.execPath, ["--input-type=module", "-e", script, JSON.stringify(files)], { env: { ...process.env, TZ: tz }, encoding: "utf8" });
  const utc = run("UTC"), detroit = run("America/Detroit"), tokyo = run("Asia/Tokyo");
  assert.equal(utc.status, 0, utc.stderr);
  assert.equal(detroit.stdout, utc.stdout);
  assert.equal(tokyo.stdout, utc.stdout);
});

test("a case file stored compressed reads exactly like a plain one", () => {
  const plainFiles = Object.fromEntries(cms108.paths.filter((path) => path.startsWith(`test/cases/${B0932}/`)).map((path) => [path, cms108.read(path)]));
  const [compressedPath] = Object.keys(plainFiles).filter((path) => path.includes("/Procedure-"));
  const compressedFiles = { ...plainFiles };
  delete compressedFiles[compressedPath];
  const bytes = Buffer.from(plainFiles[compressedPath], "utf8");
  installEmbeddedText(compressedFiles, { [compressedPath]: { base64: deflateRawSync(bytes).toString("base64"), byteLength: bytes.byteLength } }, inflateSync);
  const loadPlain = X.loadCase(Object.keys(plainFiles), (path) => plainFiles[path], B0932);
  const loadCompressed = X.loadCase(Object.keys(compressedFiles), (path) => compressedFiles[path], B0932);
  assert.deepEqual(loadCompressed, loadPlain);
});

const standaloneHtml = read("outputs/Knowledge-Object-Workbench.html");
const standaloneFiles = literal(standaloneHtml, "overrides");
installEmbeddedText(standaloneFiles, literal(standaloneHtml, "compressedTextOverrides"), inflateSync);
const standalone108 = objectFiles(standaloneFiles, 1);
const editions = {
  server: cases,
  standalone: X.listCases(standalone108.paths, standalone108.read, standalone108.read("test/cases/README.txt")),
};

test("all 140 expected outcomes, per stay, match each MeasureReport file's own counts in both editions", () => {
  for (const [name, list] of Object.entries(editions)) {
    assert.equal(list.length, 140, name);
    const tally = new Map();
    for (const item of list) {
      // Re-read the counts straight from the MeasureReport file, independently of the module.
      const folder = cms108.paths.filter((path) => path.startsWith(`test/cases/${item.id}/`));
      const report = folder.map((path) => JSON.parse(cms108.read(path))).find((resource) => resource.resourceType === "MeasureReport");
      const raw = Object.fromEntries(report.group[0].population.map((population) => [population.code.coding[0].code, population.count]));
      const [ip, d, dx, n] = ["initial-population", "denominator", "denominator-exclusion", "numerator"].map((code) => raw[code]);
      const parts = [[n, "passed"], [dx, "set aside"], [d - dx - n, "did not pass"]].filter(([count]) => count > 0);
      const expected = ip === 0 ? "not in the measure" : ip === 1 ? parts[0][1] : `${ip} stays: ${parts.map(([count, word]) => `${count} ${word}`).join(", ")}`;
      assert.equal(item.outcome?.text, expected, `${name} case ${item.number}`);
      tally.set(item.outcome.text, (tally.get(item.outcome.text) ?? 0) + 1);
    }
    assert.deepEqual(Object.fromEntries([...tally].sort()), {
      "2 stays: 1 passed, 1 did not pass": 1,
      "2 stays: 1 passed, 1 set aside": 1,
      "2 stays: 2 did not pass": 2,
      "2 stays: 2 passed": 1,
      "did not pass": 28,
      "not in the measure": 7,
      "passed": 73,
      "set aside": 27,
    }, name);
    const byNumber = (number) => list.find((item) => item.number === number);
    assert.equal(byNumber(95).outcome.text, "2 stays: 2 passed");
    assert.equal(byNumber(96).outcome.text, "2 stays: 1 passed, 1 did not pass");
    assert.equal(byNumber(97).outcome.text, "2 stays: 1 passed, 1 set aside");
    assert.equal(byNumber(125).outcome.text, "2 stays: 2 did not pass");
    assert.equal(byNumber(126).outcome.text, "2 stays: 2 did not pass");
    assert.equal(X.caseListLine(byNumber(114)), "114 · did not pass · NUMERFail INR30");
    assert.equal(X.caseListLine(byNumber(97)), "97 · 2 stays: 1 passed, 1 set aside · NUMERPass TestMultipleOccur1inExcl1inNum");
  }
  assert.deepEqual(editions.standalone, editions.server);
});

// [case number, headline, [label, text, grey tail] facts]. Each fact restates fields of the case's own resources;
// a coded fact leads with the names of the included code lists that hold its codes.
const TOPS = [
  [114, "Test patient #114: 1 hospital stay. CMS's answer key says it did not pass.", [
    ["Age at admission", "51 at admission on 2026-11-01 (born 1975-01-02)", null],
    ["Hospital stay in the records", "2026-11-01 to 2026-11-26, 25 calendar days", null],
    ["Test", "INR, result 3, on 2026-11-01", "34714-6 (LOINC)"],
  ]],
  [97, "Test patient #97: 2 hospital stays. CMS's answer key says 1 passed and 1 was set aside.", [
    ["Age at admission", "51 at admission on 2026-04-01 and 2026-11-01 (born 1975-01-02)", null],
    ["Hospital stay in the records", "2026-04-01 to 2026-04-05, 4 calendar days", null],
    ["Hospital stay in the records", "2026-11-01 to 2026-11-26, 25 calendar days", null],
    ["Procedure done", "Comfort Measures, on 2026-04-01", "133918004 (SNOMED CT)"],
    ["Medicine given", "Warfarin, on 2026-11-01", "warfarin sodium 1 MG Oral Tablet · 855288 (RxNorm)"],
  ]],
  [52, "Test patient #52: 1 hospital stay. CMS's answer key says it passed.", [
    ["Age at admission", "51 at admission on 2026-11-01 (born 1975-01-02)", null],
    ["Hospital stay in the records", "2026-11-01 to 2026-11-26, 25 calendar days", null],
    ["Diagnosis", "Atrial Fibrillation or Flutter, on 2026-10-09", "I48.0 (ICD-10-CM), 5370000 (SNOMED CT) · 427.31 (http://hl7.org/fhir/sid/icd-9-cm) not in the included code lists"],
    ["Procedure done", "General or Neuraxial Anesthesia, on 2026-11-02", "3E030FZ (ICD-10-PCS)"],
    ["Medicine given", "Oral Factor Xa Inhibitor for VTE Prophylaxis or VTE Treatment, on 2026-11-03", "{74 (apixaban 5 MG Oral Tablet) } Pack · 1992427 (RxNorm)"],
  ]],
  [20, "Test patient #20: 1 hospital stay. CMS's answer key says it was set aside.", [
    ["Age at admission", "46 at admission on 2026-07-04 and 2026-07-05 (born 1979-09-02)", null],
    ["Hospital stay in the records", "2026-07-04 to 2026-07-04, 0 calendar days", null],
    ["Hospital stay in the records", "2026-07-05 to 2026-07-07, 2 calendar days", null],
    ["Other visit", "emergency, 2026-07-05", null],
    ["Diagnosis", "Obstetrical or Pregnancy Related Conditions; Obstetrics VTE", "Failed attempted abortion complicated by embolism (disorder) · 13943000 (SNOMED CT)"],
  ]],
  [7, "Test patient #7: no hospital stay that this measure counts, per CMS's answer key.", null],
];

test("a case opens on one sentence from the answer key and the facts its records hold, in both editions", () => {
  for (const [name, ed] of Object.entries({ server: cms108, standalone: standalone108 })) {
    const list = editions[name];
    const lists = X.codeListIndex(ed.paths, ed.read);
    for (const [number, headline, facts] of TOPS) {
      const item = list.find((entry) => entry.number === number);
      assert.equal(X.caseHeadline(item), headline, `${name} #${number}`);
      if (facts) assert.deepEqual(X.caseFacts(X.loadCase(ed.paths, ed.read, item.id), lists).map((fact) => [fact.label, fact.text, fact.tail]), facts, `${name} #${number}`);
    }
    for (const item of list) {
      assert.ok(X.caseHeadline(item), `${name} #${item.number} has a headline`);
      const loaded = X.loadCase(ed.paths, ed.read, item.id);
      const keys = new Set(loaded.resources.map(X.resourceKey));
      for (const fact of X.caseFacts(loaded, lists)) {
        assert.ok(fact.sources.length && fact.sources.every((key) => keys.has(key)), `${name} #${item.number}: ${fact.label} names its records`);
        // The code lists' own titles may say "Prophylaxis"; the Bench's words never do.
        const ownWords = [...new Set([...lists.values()].flat())].sort((a, b) => b.length - a.length).reduce((text, title) => text.split(title).join(""), `${fact.label} ${fact.text}`);
        assert.doesNotMatch(ownWords, /prevention|prophylaxis/i, `${name} #${item.number}: the Bench does not class anything as prevention`);
      }
    }
  }
});

test("a code without a name in the file is named only from the included code lists", () => {
  const lists = X.codeListIndex(cms108.paths, cms108.read);
  assert.deepEqual(lists.get("http://loinc.org|34714-6"), ["INR"]);
  const vs = cms108.paths.filter((path) => path.startsWith("valuesets/cms-cutoff-c55c7058/") && path.endsWith(".json"));
  assert.equal(vs.length, 53);
  // Every list title in the index is the title of one of those 53 files.
  const titles = new Set(vs.map((path) => JSON.parse(cms108.read(path)).title));
  for (const found of lists.values()) for (const title of found) assert.ok(titles.has(title), title);
});

test("every CMS108 title prefix agrees with its case's expected counts (the data check behind the grouped list)", () => {
  for (const [name, list] of Object.entries(editions)) {
    assert.deepEqual(X.prefixDisagreements(list), [], name);
    assert.equal(list.find((item) => item.number === 128).title.split(" ")[0], "DENXPass", "CMS's own spelling is kept");
  }
});

test("the case list groups the 140 cases as the Story lists do; the groups add up to 140", () => {
  for (const [name, list] of Object.entries(editions)) {
    const groups = Story.groupByTestName(list, (item) => item.title);
    assert.deepEqual(groups.map((group) => [group.key, group.items.length]), [["IPPass", 3], ["IPFail", 7], ["DENEXPass", 27], ["DENEXFail", 12], ["NUMERPass", 76], ["NUMERFail", 15]], name);
    assert.equal(groups.reduce((sum, group) => sum + group.items.length, 0), list.length);
    assert.equal(list.length, 140);
    assert.ok(groups.find((group) => group.key === "DENEXPass").items.some((item) => item.number === 128), "#128 (DENXPass) is in DENEXPass");
    // Searching "INR" keeps the groups' order and shows how many of each group match.
    const shown = X.filterCases(list, "INR");
    const headings = Story.shownGroups(groups, shown, true).map((group) => group.heading);
    assert.equal(headings.reduce((sum, heading) => sum + Number(heading.match(/: (\d+) of \d+$/)[1]), 0), shown.length);
  }
});

// "Why it landed here": the KO's recorded per-stay run (src/cli/run_cms108.js --why), shown as recorded.
const WHY_FILE = "auxiliary/experiments/01-run-140-test-cases/why_repo_valuesets.json";

test("the recorded per-stay run: no stay is both set aside and passed", () => {
  for (const [name, ed] of Object.entries({ server: cms108, standalone: standalone108 })) {
    const why = JSON.parse(ed.read(WHY_FILE));
    const stays = why.cases.flatMap((entry) => entry.stays.map((stay) => ({ case_id: entry.case_id, ...stay })));
    const both = stays.filter((stay) => stay.populations["denominator-exclusion"] && stay.populations.numerator);
    assert.deepEqual(both.map((stay) => `${stay.case_id} ${stay.stay}`), [], `${name}: a stay both set aside and passed has no single place`);
    assert.equal(stays.length, 138, name);
  }
});

test("the recorded per-stay run agrees with the recorded counts, and every part has the KO's plain line", () => {
  const csv = cms108.read("auxiliary/experiments/01-run-140-test-cases/results_repo_valuesets.csv").trim().split("\n");
  const parse = (line) => line.match(/"((?:[^"]|"")*)"|[^,]+/g).map((cell) => cell.replace(/^"|"$/g, ""));
  const head = parse(csv[0]);
  const why = JSON.parse(cms108.read(WHY_FILE));
  assert.equal(why.cases.length, 140);
  for (const line of csv.slice(1)) {
    const row = Object.fromEntries(parse(line).map((value, index) => [head[index], value]));
    const stays = why.cases.find((entry) => entry.case_id === row.case_id).stays;
    for (const code of ["initial-population", "denominator", "denominator-exclusion", "numerator"]) {
      assert.equal(String(stays.filter((stay) => stay.populations[code]).length), row[`act_${code}`], `${row.case_id} ${code}`);
    }
  }
  const roles = JSON.parse(cms108.read("auxiliary/aux-documentation/library-roles.json"));
  assert.deepEqual(why.parts.setAsideBy.parts.map((part) => part.name).sort(), roles.walkthrough.exclusions.map((entry) => entry.name).sort());
  assert.deepEqual(why.parts.passedBy.parts.map((part) => part.name), roles.numeratorPaths.paths.map((entry) => entry.name));
});

const WHY = {
  114: { stays: [["Stay 2026-11-01 to 2026-11-26", "Encounter/b1c7d4c2-ec07-4fd5-a561-d19d5649e431", "Result: did not pass.", ["Set aside? No: none of the 6 reasons applied.", "Passed? No: none of the 5 ways to pass applied."]]], answerKey: "CMS's answer key agrees.", known: null },
  97: { stays: [
    ["Stay 2026-04-01 to 2026-04-05", "Encounter/e8aa2b12-b4bb-4749-a2ed-d51441efdbda", "Result: set aside.", ["Set aside, because:", "Comfort care was ordered or given between the start of the hospitalization and the day after admission. main:131-134"]],
    ["Stay 2026-11-01 to 2026-11-26", "Encounter/f6603057-e35f-41ea-9b21-670185382abb", "Result: passed.", ["Passed, because:", "A blood-thinning medicine or a leg device (such as compression) was given between the start of the hospitalization and the day after admission, or on the day of or day after general, spinal or epidural anesthesia that ended the day after admission. main:170-185"]],
  ], answerKey: "CMS's answer key agrees.", known: null },
  128: { stays: [["Stay 2026-09-02 to 2026-12-31", "Encounter/b361588d-c4e6-4511-9d40-4e8b2aaa703c", "Result: did not pass.", ["Set aside? No: none of the 6 reasons applied.", "Passed? No: none of the 5 ways to pass applied."]]],
    answerKey: "This run differs from CMS's answer key, which says it was set aside.",
    known: ["The principal procedure code, ICD-10-PCS 0F150D3, is in the full General Surgery value set but absent from the cut-off copy (first 1,000 of 3,608 codes), so the stay is not excluded.", "src/cli/known-limitations.json:18"] },
  145: { stays: [["Stay 2026-11-01 to 2026-11-26", "Encounter/51ddeb00-e6f2-4395-910a-c4572f340c85", "Result: passed.", ["Passed, because:", "The patient refused medicine or a leg device, dated between the start of the hospitalization and the day after admission, or on the day of or day after general, spinal or epidural anesthesia that ended the day after admission. main:404-406"]]], answerKey: "CMS's answer key agrees.", known: null },
};

test("\"none of the 6 reasons\" and \"none of the 5 ways to pass\" open the KO's plain lines, each with its CQL lines", () => {
  const REASONS = [
    ["The stay lasted less than 2 calendar days.", "main:83-85"],
    ["The patient spent at least 1 day in an intensive care unit, starting on the day of admission or the day after.", "main:87-94"],
    ["The stay's principal diagnosis is a mental health diagnosis, a bleeding stroke or a stroke caused by a blocked artery.", "main:96-100"],
    ["The stay's principal procedure is one of seven kinds of surgery: general, gynecological, hip fracture, hip replacement, intracranial, knee replacement or urological.", "main:102-110"],
    ["Comfort care was ordered or given between the start of the hospitalization and the day after admission.", "main:131-134"],
    ["General, spinal or epidural anesthesia ended the day after admission, and comfort care was ordered or given on the day it ended or the day after.", "main:121-129"],
  ];
  const WAYS = [
    ["A blood-thinning medicine or a leg device (such as compression) was given between the start of the hospitalization and the day after admission, or on the day of or day after general, spinal or epidural anesthesia that ended the day after admission.", "main:170-185"],
    ["An oral factor Xa blood thinner (apixaban or edoxaban) was given on the admission day or the day after, or on the day of or day after general, spinal or epidural anesthesia that ended the day after admission, and the patient has atrial fibrillation or flutter, a past clot, or a hip or knee replacement.", "main:138-142"],
    ["Low clot risk or an INR above 3.0 was recorded, or IV unfractionated heparin, a direct thrombin inhibitor or a IIb/IIIa inhibitor was given, between the start of the hospitalization and the day after admission, or on the day of or day after general, spinal or epidural anesthesia that ended the day after admission.", "main:236-238"],
    ["A medical reason was recorded for giving neither medicine nor a leg device, with both dated between the start of the hospitalization and the day after admission, or both on the day of or day after general, spinal or epidural anesthesia that ended the day after admission.", "main:284-290"],
    ["The patient refused medicine or a leg device, dated between the start of the hospitalization and the day after admission, or on the day of or day after general, spinal or epidural anesthesia that ended the day after admission.", "main:404-406"],
  ];
  for (const [name, ed] of Object.entries({ server: cms108, standalone: standalone108 })) {
    const index = X.whyIndex(ed.paths, ed.read);
    const item = editions[name].find((entry) => entry.number === 114);
    const lines = X.caseWhy(index, item, X.loadCase(ed.paths, ed.read, item.id)).stays[0].lines;
    assert.deepEqual(lines.map((line) => [line.text, line.all.label]), [["Set aside? No: none of the 6 reasons applied.", "6 reasons"], ["Passed? No: none of the 5 ways to pass applied.", "5 ways to pass"]], name);
    assert.deepEqual(lines[0].all.items.map((part) => [part.text, part.cite]), REASONS, name);
    assert.deepEqual(lines[1].all.items.map((part) => [part.text, part.cite]), WAYS, name);
    // The same lines the KO's library-roles.json gives (walkthrough.exclusions and numeratorPaths.paths).
    const rolesFiles = ed.paths.filter((path) => /(^|\/)library-roles\.json$/.test(path));
    assert.equal(rolesFiles.length, 1, name);
    const roles = JSON.parse(ed.read(rolesFiles[0]));
    assert.deepEqual(new Set(REASONS.map(([text]) => text)), new Set(roles.walkthrough.exclusions.map((part) => part.plain)), name);
    assert.deepEqual(new Set(WAYS.map(([text]) => text)), new Set(roles.numeratorPaths.paths.map((part) => part.plain)), name);
    // Every stay with neither result gets the same two lists.
    for (const entry of editions[name]) for (const stay of X.caseWhy(index, entry, X.loadCase(ed.paths, ed.read, entry.id))?.stays ?? []) for (const line of stay.lines) {
      if (!line.all) continue;
      assert.equal(line.text, `${line.all.before}${line.all.label}${line.all.after}`);
      assert.deepEqual(line.all.items.map((part) => [part.text, part.cite]), line.all.label === "6 reasons" ? REASONS : WAYS, `${name} #${entry.number}`);
    }
  }
});

test("why it landed here, per stay, in both editions; only the declared known miss differs from CMS's answer key", () => {
  for (const [name, ed] of Object.entries({ server: cms108, standalone: standalone108 })) {
    const index = X.whyIndex(ed.paths, ed.read);
    assert.equal(index.file, WHY_FILE, name);
    const list = editions[name];
    const flat = (why) => ({
      stays: why.stays.map((stay) => [stay.heading, stay.stay, stay.result, stay.lines.flatMap((line) => [line.text, ...line.reasons.map((reason) => [reason.text, reason.cite].filter(Boolean).join(" "))])]),
      answerKey: why.answerKey, known: why.known && [why.known.text, why.known.source],
    });
    for (const [number, expected] of Object.entries(WHY)) {
      const item = list.find((entry) => entry.number === Number(number));
      assert.deepEqual(flat(X.caseWhy(index, item, X.loadCase(ed.paths, ed.read, item.id))), expected, `${name} #${number}`);
    }
    const differing = [], noStay = [];
    for (const item of list) {
      const why = X.caseWhy(index, item, X.loadCase(ed.paths, ed.read, item.id));
      assert.ok(why, `${name} #${item.number} has the section`);
      if (why.noStay) { noStay.push(item.number); assert.deepEqual(why, { intro: null, noStay: "No stay qualified for this measure in this run.", stays: [], answerKey: null, known: null, footer: null }); }
      else assert.equal(why.footer, "The run says which rules held, not why the others didn't.");
      if (why.answerKey?.startsWith("This run differs")) differing.push(item.number);
    }
    assert.deepEqual(differing, [128], name);
    assert.equal(noStay.length, 7, name);
    assert.deepEqual(noStay.sort((a, b) => a - b), list.filter((item) => item.outcome.stays === 0).map((item) => item.number).sort((a, b) => a - b), name);
  }
});
