import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { inflateSync } from "fflate";
import { installEmbeddedText } from "../app/embedded-text.js";
import * as X from "../app/ko-rule-files.js";
import * as Roles from "../app/ko-roles.js";

// CMS108-data checks for the "7 rule files" panel (run by npm run test:regression, not inside the workshop fixture).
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

// [key, label, uses it for, without it, lines title, first lines] in the panel's order.
const ROWS = [
  ["coverSheet", "Cover sheet: the Measure file", "the measure's name and year, which rule file to start from, which 4 rules make the fraction, and that it counts hospital stays", "the program stops before it starts: it doesn't know which rules to run or what to count.", "measure:2066-2158", "Cited lines: src/measure/CMS108FHIRVTEProphylaxis.json:2066-2158"],
  ["CMS108FHIRVTEProphylaxis", "This measure's own rules", "who counts, the 6 exclusions, and the ways a stay passes", "there is no measure.", "Initial Population", "Defined at: src/cql/CMS108FHIRVTEProphylaxis.cql:69-70"],
  ["VTE", "Blood-clot rules", "the starting list of adult hospital stays with no clot or pregnancy", "there is nothing to count.", "Encounter With Age Range And Without VTE Diagnosis Or Obstetrical Conditions", "Defined at: src/cql/VTE.cql:31-33"],
  ["TJCOverall", "Joint Commission rules, mostly stroke and comfort care", "only the \"day of or day after\" timing rule", "on-time checks fail.", "calendarDayOfOrDayAfter", "Defined at: src/cql/TJCOverall.cql:55-56"],
  ["CQMCommon", "Hospital-stay rules", "length of stay, ICU location, main diagnosis, the full hospitalization", "no stays can be found at all.", "lengthInDays", "Defined at: src/cql/CQMCommon.cql:69-70"],
  ["QICoreCommon", "Health-record helpers", "time spans, earliest time, links between records, status codes like \"ruled out\"", "times can't be compared and ruled-out diagnoses can't be skipped.", "toInterval", "Defined at: src/cql/QICoreCommon.cql:362-375"],
  ["FHIRHelpers", "Data readers", "turning recorded dates, codes and amounts into values the rules can compare, added automatically 396 times", "nothing can be read.", "ToConcept", "Defined at: src/cql/FHIRHelpers.cql:152"],
  ["codeLists", "Code lists", "the lists of medical codes the rules check against (53 lists, CMS's own copies; 3 are cut short at 1,000 codes)", "the program can't check a single patient: no diagnosis, drug or procedure can be recognised.", null, null],
  ["SupplementalDataElements", "Reporting details: race, ethnicity, sex, payer", "passing these details along; no count uses them", "no count depends on it, but the measure won't load.", "SDE Ethnicity", "Defined at: src/cql/SupplementalDataElements.cql:23-28"],
];

for (const [name, { paths, read: readFile }] of Object.entries(editions)) {
  test(`${name}: the panel's top lines and numbers`, () => {
    const model = X.buildRuleFilesModel(paths, readFile);
    assert.deepEqual(model.numbers, { sharedFiles: 6, exclusionCount: 6, translatorConversions: 396, codeListCount: 53, cutShortCount: 3, ruleFileCount: 7 });
    assert.equal(model.intro, "1 cover sheet says what to count. 1 file has this measure's own rules; the other 6 hold shared rules, from the most specific (blood clots) to the most general (reading any health record). 53 code lists say which medical codes count.");
    assert.equal(model.split, "CMS doesn't document why the rules are split this way; this is what the files show.");
    assert.equal(model.removeAnyFile, "Remove the cover sheet, any one rule file or the code lists, and the measure won't run. 'Without it' says what depends on each.");
    assert.equal(model.usesForLabel, "CMS108 uses it for:");
    assert.equal(model.runLine, "To get the rate, a program runs these rules on each test patient's records and reports where each stay lands. Adding those up gives the rate.");
  });

  test(`${name}: the code list numbers agree with the KO's declared terminology`, () => {
    const model = X.buildRuleFilesModel(paths, readFile);
    const known = JSON.parse(readFile("src/cli/known-limitations.json")).terminologies["cms-cutoff"];
    assert.equal(model.rows.find((row) => row.kind === "codeLists").name, known.path);
    assert.match(known.name, new RegExp(`\\b${model.numbers.codeListCount} value sets\\b`));
    assert.equal(model.numbers.cutShortCount, known.truncated_value_sets.length);
  });

  test(`${name}: cover sheet, 7 rule files narrowest to widest, code lists, then the one not used for counting; each links to its own lines`, () => {
    const model = X.buildRuleFilesModel(paths, readFile);
    const roles = Roles.buildRolesModel(paths, readFile);
    assert.deepEqual(model.rows.map((row) => [row.key, row.label, row.usesFor, row.withoutIt]), ROWS.map((row) => row.slice(0, 4)));
    assert.deepEqual(model.rows.map((row) => row.counted), [true, true, true, true, true, true, true, true, false]);
    assert.deepEqual(model.rows.map((row) => [row.number, row.key]), ROWS.map((row, index) => [index + 1, row[0]]), "cover sheet 1 … reporting details 9");
    assert.equal(model.rows[0].name, "CMS108FHIRVTEProphylaxis.json (Measure)");
    for (const [index, row] of model.rows.entries()) {
      if (!ROWS[index][4]) { assert.equal(row.target, null, row.key); assert.equal(row.codeLists, true); continue; }
      const view = Roles.targetView(roles, readFile, row.target);
      assert.equal(view.title, ROWS[index][4], row.key);
      assert.equal(view.blocks[0].missing, false, row.key);
      assert.equal(`${view.blocks[0].label}: ${Roles.lineRangeText(view.blocks[0].citation)}`, ROWS[index][5], row.key);
    }
  });

  test(`${name}: the 396 conversions match the recompiled ELM too`, () => {
    const elm02 = JSON.parse(readFile("auxiliary/experiments/02-recompile-cql-to-elm/elm-recompiled-gbhatti-2026-10-15/json/CMS108FHIRVTEProphylaxis.json"));
    assert.equal(X.countElmReferences(elm02, "FHIRHelpers"), 396);
    const main = readFile("src/cql/CMS108FHIRVTEProphylaxis.cql");
    assert.doesNotMatch(main, /FHIRHelpers\./, "the main library never calls FHIRHelpers by name");
  });

  test(`${name}: the panel's words are plain (file names aside)`, () => {
    const model = X.buildRuleFilesModel(paths, readFile);
    const shown = [model.intro, model.split, model.removeAnyFile, model.usesForLabel, model.runLine, ...model.rows.flatMap((row) => [row.label, row.usesFor, row.withoutIt]), ...Object.values(X.RULE_FILES_LABELS)].join("\n");
    assert.doesNotMatch(shown, /\bCQL\b|\bELM\b|FHIR|MeasureReport|populationBasis/);
  });
}
