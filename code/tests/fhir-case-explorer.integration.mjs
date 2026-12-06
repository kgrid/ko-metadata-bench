import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { deflateRawSync } from "node:zlib";
import { readFileSync } from "node:fs";
import test from "node:test";
import { inflateSync } from "fflate";
import { installEmbeddedText } from "../app/embedded-text.js";
import * as X from "../app/fhir-case-explorer.js";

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
      const expected = ip === 0 ? "not in the measure" : `${ip} stay${ip === 1 ? "" : "s"}: ${n} met, ${dx} left out, ${d - dx - n} not met`;
      assert.equal(item.outcome?.text, expected, `${name} case ${item.number}`);
      tally.set(item.outcome.text, (tally.get(item.outcome.text) ?? 0) + 1);
    }
    assert.deepEqual(Object.fromEntries([...tally].sort()), {
      "1 stay: 0 met, 0 left out, 1 not met": 28,
      "1 stay: 0 met, 1 left out, 0 not met": 27,
      "1 stay: 1 met, 0 left out, 0 not met": 73,
      "2 stays: 0 met, 0 left out, 2 not met": 2,
      "2 stays: 1 met, 0 left out, 1 not met": 1,
      "2 stays: 1 met, 1 left out, 0 not met": 1,
      "2 stays: 2 met, 0 left out, 0 not met": 1,
      "not in the measure": 7,
    }, name);
    const byNumber = (number) => list.find((item) => item.number === number);
    assert.equal(byNumber(95).outcome.text, "2 stays: 2 met, 0 left out, 0 not met");
    assert.equal(byNumber(96).outcome.text, "2 stays: 1 met, 0 left out, 1 not met");
    assert.equal(byNumber(97).outcome.text, "2 stays: 1 met, 1 left out, 0 not met");
    assert.equal(byNumber(125).outcome.text, "2 stays: 0 met, 0 left out, 2 not met");
    assert.equal(byNumber(126).outcome.text, "2 stays: 0 met, 0 left out, 2 not met");
  }
  assert.deepEqual(editions.standalone, editions.server);
});

test("prefix legend: every CMS108 prefix agrees with its counts; quotes are the KO's own lines 20 and 26", () => {
  for (const [name, list] of Object.entries(editions)) {
    const ed = name === "server" ? cms108 : standalone108;
    const legend = X.prefixLegend(list, ed.read(X.PREFIX_NOTEBOOK));
    assert.ok(legend, `${name}: legend shown`);
    assert.deepEqual(legend.rows.map((row) => [row.prefix, row.label, row.cases]), [
      ["IPPass", "Initial Population", 3], ["IPFail", "Initial Population", 7],
      ["DENEXPass", "Denominator Exclusions", 26], ["DENXPass", "Denominator Exclusions", 1], ["DENEXFail", "Denominator Exclusions", 12],
      ["NUMERPass", "Numerator", 76], ["NUMERFail", "Numerator", 15],
    ], name);
    assert.equal(legend.rows.reduce((sum, row) => sum + row.cases, 0), 140);
    const lines = ed.read(X.PREFIX_NOTEBOOK).split("\n");
    assert.deepEqual(legend.quotes.map((quote) => quote.cite), [`${X.PREFIX_NOTEBOOK}:20`, `${X.PREFIX_NOTEBOOK}:26`]);
    for (const quote of legend.quotes) assert.ok(lines[Number(quote.cite.split(":").at(-1)) - 1].includes(quote.text), `${quote.cite} holds the quoted text`);
    assert.equal(list.find((item) => item.number === 128).title.split(" ")[0], "DENXPass", "CMS's own spelling is kept");
  }
});
