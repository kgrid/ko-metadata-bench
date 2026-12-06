import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import test from "node:test";
import { inflateSync } from "fflate";
import { installEmbeddedText } from "../app/embedded-text.js";
import * as X from "../app/ko-config-explorer.js";

// CMS108-data checks for the CONFIG panel (run by npm run test:regression, not inside the workshop fixture).
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

function literal(source, name) {
  const value = source.match(new RegExp(`^const ${name}(?:[^=\\n]*)= *([\\s\\S]*?);$`, "m"))?.[1];
  assert.ok(value, `Missing generated data: ${name}`);
  return JSON.parse(value);
}

function edition(source, filesName) {
  const files = literal(source, filesName);
  installEmbeddedText(files, literal(source, "compressedTextOverrides"), inflateSync);
  return { files, binaries: literal(source, "objectBinaryOverrides") };
}

const server = edition(read("app/generated-ko-data.ts"), "objectFileOverrides");
const standalone = edition(read("outputs/Knowledge-Object-Workbench.html"), "overrides");
const paths = Object.keys(server.files).filter((key) => key.startsWith("1/")).map((key) => key.slice(2));
const readFile = (path) => server.files[`1/${path}`];
const model = X.buildConfigModel(paths, readFile);
const json = (path) => JSON.parse(readFile(path));
// A source must point at a line that really holds the value.
const lineHas = (source, text) => {
  assert.ok(source.file && source.line, `source declared for ${text}`);
  assert.ok(readFile(source.file).split("\n")[source.line - 1].includes(text), `${source.file}:${source.line} holds ${text}`);
};

test("CMS108 declares its evaluation conditions", () => {
  assert.equal(X.hasEvaluationConfig(paths, readFile), true);
});

test("measurement period: all 140 cases use 2026-01-01 to 2026-12-31, the declared rule and fallback", () => {
  const { measurementPeriod: mp } = model;
  assert.equal(mp.caseCount, 140);
  assert.deepEqual(mp.casePeriods, [{ start: "2026-01-01", end: "2026-12-31", count: 140 }]);
  assert.equal(mp.rule, json(X.CONFIG_FILE).measurementPeriod.source);
  assert.deepEqual(mp.fallback, json(X.CONFIG_FILE).measurementPeriod.fallback);
  assert.deepEqual(mp.effective, json("src/measure/CMS108FHIRVTEProphylaxis.json").effectivePeriod);
  lineHas(mp.effectiveSource, "\"effectivePeriod\"");
  lineHas(mp.fallbackSource, "\"fallback\"");
});

test("included terminology: 53 value sets, exactly 3 truncated, detected from each file", () => {
  const { included } = model;
  assert.equal(included.folder, "valuesets/cms-cutoff-c55c7058");
  assert.equal(included.valueSetCount, 53);
  assert.equal(included.commit, "c55c7058a2eb37175344798cd445ea7983be2f51");
  assert.equal(included.totalNotDeclared, 0);
  assert.deepEqual(included.truncated.map((item) => [item.title, item.listed, item.total]), [
    ["General Surgery", 1000, 3608],
    ["Obstetrical or Pregnancy Related Conditions", 1000, 3574],
    ["Mental Health Diagnoses", 1000, 2422],
  ]);
  for (const item of included.truncated) lineHas(item.totalSource, `"total": ${item.total}`);
  const declared = json("src/cli/known-limitations.json").terminologies["cms-cutoff"].truncated_value_sets;
  assert.deepEqual(declared.map((item) => [item.url, item.codes_included, item.expansion_total]), included.truncated.map((item) => [item.url, item.listed, item.total]), "detected truncation matches the KO's declaration");
  assert.equal(X.truncatedText(included.truncated[0]), "General Surgery: 1,000 of 3,608 codes listed (declared expansion.total 3,608)");
});

test("code lookup: 0F150D3 is not among the codes the included General Surgery copy lists", () => {
  const result = X.lookupCode(model.catalog, "0F150D3");
  assert.deepEqual(result.found, []);
  assert.equal(result.summary, "0F150D3 is not listed in any of the 53 included value sets.");
  assert.ok(result.truncatedMisses.some((item) => item.text === "General Surgery: not among the 1,000 codes this copy lists of 3,608; absence here does not show the code is outside the full value set."));
  assert.deepEqual(X.lookupCode(model.catalog, "008Q0ZZ").found.map((item) => item.title), ["General Surgery"]);
});

test("not distributed: the KO's own dependency declaration and notice", () => {
  const metadata = json("metadata.json");
  const declared = metadata["koio:hasKnowledge"].find((item) => item["@id"] === "CMS108_Value_Sets").dependsOn[0];
  const { dependency, notice, noticeOrigin } = model.notDistributed;
  assert.equal(dependency.id, declared["@id"]);
  assert.equal(dependency.title, declared["dc:title"]);
  assert.equal(dependency.description, declared["dc:description"]);
  assert.equal(dependency.name, "dqm.vs.20251117.json");
  assert.equal(dependency.version, "2025-11-17");
  assert.equal(dependency.license.description, declared["schema:license"]["schema:description"]);
  assert.deepEqual(dependency.access.sources, declared["schema:conditionsOfAccess"]["dc:source"]);
  assert.equal(dependency.parts.length, 2);
  lineHas(dependency.source, "\"dependsOn\"");
  assert.equal(notice, "These expansions are excluded because this package is not authorized to redistribute them. The included CMS copies have documented truncation and support a limited demonstration. Full-terminology results cannot be reproduced from this package alone.");
  assert.equal(noticeOrigin, "Project policy for this knowledge object");
});

test("the Settings summary and the Value sets sentence, computed from the KO", () => {
  for (const [name, ed] of Object.entries({ server, standalone })) {
    const model = X.buildConfigModel(paths, (path) => ed.files[`1/${path}`]);
    assert.deepEqual(X.settingsSummary(model), [
      ["Engine", "fqm-execution 1.8.5"],
      ["Year", "each test case's own period: 2026-01-01 to 2026-12-31 (140 of 140)"],
      ["Code lists", "53 included, CMS's copies; 3 cut short"],
      ["Result", "139 of 140 test cases match CMS's answer key"],
    ], name);
    assert.equal(X.terminologyTopText(model.included), "The lists of medical codes the rules check against; 3 are cut short.", name);
  }
});

test("known limitation and recorded results agree with the result files", () => {
  const { knownLimitation, results } = model;
  assert.deepEqual(knownLimitation.expected, { cases: 140, match: 139 });
  assert.deepEqual(knownLimitation.mismatches.map((item) => [item.case_id, item.case_number]), [["b0932ba4-4dfc-43ad-aa67-fbaee9638d3b", 128]]);
  lineHas(knownLimitation.mismatches[0].source, "b0932ba4-4dfc-43ad-aa67-fbaee9638d3b");
  assert.deepEqual(results.map((item) => X.resultText(item)), [
    "Recorded CLI result with the included CMS copies: 139/140",
    "Recorded run with the external VSAC release, not reproducible from this package: 140/140",
    // Not a table of test cases, so no match count: the label alone.
    "Recorded per-stay results with the included CMS copies: which named parts set each stay aside or passed it",
  ]);
  assert.equal(results[0].matches, knownLimitation.expected.match);
});

test("engine and knowledge versions come from the KO's files", () => {
  const { engine, knowledge } = model;
  assert.equal(engine.version, "1.8.5");
  assert.equal(engine.lockedVersion, "1.8.5");
  lineHas(engine.versionSource, "\"fqm-execution\": \"1.8.5\"");
  lineHas(engine.lockedSource, "\"node_modules/fqm-execution\"");
  assert.equal(engine.reportType, "individual");
  assert.equal(X.sdeText(engine), "not computed (calculateSDEs: false)");
  assert.equal(knowledge.measure.version, "1.0.000");
  assert.deepEqual(knowledge.libraries.map((library) => [library.name, library.version]), [
    ["CMS108FHIRVTEProphylaxis", "1.0.000"], ["CQMCommon", "4.1.000"], ["FHIRHelpers", "4.4.000"], ["QICoreCommon", "4.0.000"],
    ["SupplementalDataElements", "5.1.000"], ["TJCOverall", "8.25.000"], ["VTE", "8.18.000"],
  ]);
  for (const library of knowledge.libraries) lineHas(library.source, `"${library.version}"`);
});

test("a value set file stored compressed reads exactly like a plain one", () => {
  const folderPaths = paths.filter((path) => path.startsWith("valuesets/cms-cutoff-c55c7058/"));
  const plain = Object.fromEntries(folderPaths.map((path) => [path, readFile(path)]));
  const target = folderPaths.find((path) => path.includes("1.7.1.255"));
  const compressed = { ...plain };
  delete compressed[target];
  const bytes = Buffer.from(plain[target], "utf8");
  installEmbeddedText(compressed, { [target]: { base64: deflateRawSync(bytes).toString("base64"), byteLength: bytes.byteLength } }, inflateSync);
  const strip = (catalog) => catalog.map(({ codes, plainCodes, ...rest }) => ({ ...rest, codes: [...codes], plainCodes: plainCodes.size }));
  assert.deepEqual(strip(X.valueSetCatalog(Object.keys(compressed), (path) => compressed[path], "valuesets/cms-cutoff-c55c7058")), strip(X.valueSetCatalog(folderPaths, (path) => plain[path], "valuesets/cms-cutoff-c55c7058")));
});

test("no embedded file in either edition matches the two VSAC sha256 values the KO declares", () => {
  const hashes = [];
  const walk = (value) => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === "object") for (const [name, child] of Object.entries(value)) { if (name === "schema:sha256") hashes.push(child); else walk(child); }
  };
  walk(json("metadata.json"));
  assert.equal(hashes.length, 2, "exactly two VSAC sha256 values are declared");
  assert.ok(hashes.every((hash) => /^[0-9a-f]{64}$/.test(hash)));
  for (const [name, { files, binaries }] of [["server", server], ["standalone", standalone]]) {
    let checked = 0;
    for (const [path, text] of Object.entries(files)) { assert.ok(!hashes.includes(sha256(Buffer.from(text, "utf8"))), `${name} ${path}`); checked += 1; }
    for (const [path, base64] of Object.entries(binaries)) { assert.ok(!hashes.includes(sha256(Buffer.from(base64, "base64"))), `${name} ${path}`); checked += 1; }
    assert.equal(checked, 1304, `${name} checked every embedded file`);
  }
});
