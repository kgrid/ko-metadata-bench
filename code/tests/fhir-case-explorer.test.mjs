import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as X from "../app/fhir-case-explorer.js";

// Data-independent checks; they also run inside the workshop fixture. CMS108-data checks are in
// tests/fhir-case-explorer.integration.mjs (run by npm run test:regression).
const codeRoot = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, codeRoot), "utf8");
const WORKSHOP_REVISION = "e1a88935275ddf1c93c3a259c7301d1b5ba5bb5a";

function literal(source, name) {
  const value = source.match(new RegExp(`^const ${name}(?:[^=\\n]*)= *([\\s\\S]*?);$`, "m"))?.[1];
  assert.ok(value, `Missing generated data: ${name}`);
  return JSON.parse(value);
}

function objectFiles(files, id) {
  const prefix = `${id}/`;
  return { paths: Object.keys(files).filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length)), read: (path) => files[prefix + path] };
}

test("workshop KOs have no FHIR test cases, so they never get the button", () => {
  // Inside the workshop fixture (a copy without .git) the embedded data is the workshop's own;
  // elsewhere it is read from the workshop revision in Git.
  const current = read("app/generated-ko-data.ts");
  const source = current.includes('"CMS108KOf"')
    ? execFileSync("git", ["show", `${WORKSHOP_REVISION}:code/app/generated-ko-data.ts`], { cwd: codeRoot, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    : current;
  const workshop = literal(source, "objectFileOverrides");
  const ids = [...new Set(Object.keys(workshop).map((key) => key.split("/")[0]))];
  assert.ok(ids.length >= 4);
  for (const id of ids) {
    const { paths, read: readFile } = objectFiles(workshop, id);
    assert.equal(X.caseFolders(paths).size, 0, `workshop object ${id}`);
    assert.equal(X.hasFhirTestCases(paths, readFile), false, `workshop object ${id}`);
  }
});

test("discovery needs real FHIR JSON in a case folder; .madie and README.txt are ignored", () => {
  const files = { "test/cases/.madie": "{}", "test/cases/README.txt": "Case # 1 - a = A", "test/cases/a/notes.json": "{\"hello\":1}", "test/cases/b/data.txt": "x" };
  const readFile = (path) => files[path];
  assert.equal(X.hasFhirTestCases(Object.keys(files), readFile), false);
  files["test/cases/a/Patient-1.json"] = "{\"resourceType\":\"Patient\",\"id\":\"1\"}";
  assert.equal(X.hasFhirTestCases(Object.keys(files), readFile), true);
  assert.deepEqual([...X.caseFolders(Object.keys(files)).keys()], ["a"]);
});

test("the standalone carries the same module and the same wording as the server edition", () => {
  const standalone = read("outputs/Knowledge-Object-Workbench.html");
  const moduleSource = read("app/fhir-case-explorer.js").replace(/^import .*\n/gm, "").replace(/^export /gm, "").trim();
  const block = standalone.match(/\/\* FHIR_CASE_EXPLORER_START \*\/\nconst FhirCaseExplorer = \(\(\) => \{\n([\s\S]*?)\nreturn Object\.freeze\(/)?.[1];
  assert.equal(block, moduleSource, "run node scripts/sync-fhir-case-explorer.mjs");
  const view = read("app/fhir-case-explorer-view.tsx");
  for (const label of Object.keys(X.FHIR_DATA_LABELS)) {
    assert.ok(view.includes(`L.${label}`) || label === "button", `server view uses ${label}`);
    assert.ok(standalone.includes(`L.${label}`) || label === "button", `standalone view uses ${label}`);
  }
  const serverSource = `${read("app/page.tsx")}\n${view}`;
  for (const [serverText, standaloneText] of [
    ["Close FHIR test data", "Close FHIR test data"],
    ["Calendar days, start date to end date", "Calendar days, start date to end date"],
    ["Resources in this case (the expected MeasureReport is not counted)", "Resources in this case (the expected MeasureReport is not counted)"],
    ["Patient birth date", "Patient birth date"],
    ["FHIR test data`}>FHIR Data</button>", "FHIR test data\">FHIR Data</button>"],
    ['summary className={fhirData ? "hasFhirData" : undefined}>', '<summary${hasFhirDataStandalone(objectId)?\' class="has-fhir-data"\':""}>'],
  ]) {
    assert.ok(serverSource.includes(serverText), `server includes ${serverText}`);
    assert.ok(standalone.includes(standaloneText), `standalone includes ${standaloneText}`);
  }
});
