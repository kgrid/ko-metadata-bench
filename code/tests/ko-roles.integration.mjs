import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { inflateSync } from "fflate";
import { installEmbeddedText } from "../app/embedded-text.js";
import * as K from "../app/ko-roles.js";

// CMS108-data checks for "Role in the measure" (run by npm run test:regression, not inside the workshop fixture).
// Every citation in library-roles.json must resolve in the embedded files of both editions and hold what it claims.
const readRepo = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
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
  server: edition(readRepo("app/generated-ko-data.ts"), "objectFileOverrides"),
  standalone: edition(readRepo("outputs/Knowledge-Object-Workbench.html"), "overrides"),
};
const { paths, read } = editions.server;
const model = K.buildRolesModel(paths, read);
const roles = JSON.parse(read(model.file));
const lines = (ed, file) => ed.read(file)?.split("\n");
const lineAt = (ed, citation) => lines(ed, citation.file)?.[citation.from - 1] ?? "";
const span = (ed, citation) => lines(ed, citation.file).slice(citation.from - 1, citation.to).join("\n");
const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const strings = (value, out = []) => {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((item) => strings(item, out));
  else if (value && typeof value === "object") Object.values(value).forEach((item) => strings(item, out));
  return out;
};
const cite = (ref) => K.resolveCitation(ref, roles.files);

test("both editions build the same model from the KO's declared library-roles.json", () => {
  assert.equal(model.file, "auxiliary/aux-documentation/library-roles.json");
  assert.deepEqual(K.buildRolesModel(editions.standalone.paths, editions.standalone.read), model);
});

test("every citation resolves to existing lines in both editions", () => {
  const citations = [];
  for (const text of strings(roles)) citations.push(...K.citationsIn(text, roles.files));
  for (const library of roles.libraries) for (const item of [...(library.definitionsUsed ?? []), ...(library.ownSupportingDefinitions ?? []), ...(library.usedIndirectly ?? [])]) {
    for (const n of item.calledAt ?? item.usedAt ?? []) citations.push(cite(`main:${n}`));
  }
  assert.ok(citations.length > 400, `found ${citations.length} citations`);
  for (const [name, ed] of Object.entries(editions)) for (const citation of citations) {
    const fileLines = lines(ed, citation.file);
    assert.ok(fileLines, `${name}: ${citation.file} is embedded`);
    assert.ok(citation.from >= 1 && citation.from <= citation.to && citation.to <= fileLines.length, `${name}: ${citation.ref} within ${fileLines.length} lines`);
  }
});

test("each definition sits at its definedAt; each call line names it; FHIRHelpers lines match ELM locators", () => {
  const elm = JSON.parse(read(roles.files.elm02));
  const fhirLines = new Map();
  const visit = (node, inherited) => {
    if (Array.isArray(node)) { node.forEach((item) => visit(item, inherited)); return; }
    if (!node || typeof node !== "object") return;
    const here = typeof node.locator === "string" ? node.locator : inherited;
    if (node.libraryName === "FHIRHelpers" && node.name && here) {
      const [from, to] = here.split("-").map((part) => parseInt(part, 10));
      if (!fhirLines.has(node.name)) fhirLines.set(node.name, new Set());
      for (let n = from; n <= to; n += 1) fhirLines.get(node.name).add(n);
    }
    for (const [key, value] of Object.entries(node)) if (key !== "annotation") visit(value, here);
  };
  visit(elm.library.statements, null);
  const main = lines(editions.server, roles.files.main);
  let calls = 0;
  for (const library of model.libraries) for (const definition of library.definitions) {
    const bare = definition.name.replace(/\s*\([^)]*\)\s*$/, "");
    for (const [name, ed] of Object.entries(editions)) {
      assert.match(lineAt(ed, definition.definedAt), new RegExp(`^\\s*(define\\s+(fluent\\s+)?(function\\s+)?|code\\s+)"?${escape(bare)}"?\\b`), `${name}: ${library.library}.${definition.name} at ${definition.definedAt.ref}`);
    }
    for (const n of definition.calls) {
      calls += 1;
      if (definition.kind === "translator") assert.ok(fhirLines.get(bare)?.has(n), `FHIRHelpers ${bare} has an ELM locator on main:${n}`);
      else assert.ok(main[n - 1].includes(bare.split(" ")[0]), `main:${n} names ${definition.name}`);
    }
    if (definition.via) assert.ok(span(editions.server, definition.via).includes(`"${bare}"`), `${definition.name} is used at ${definition.via.ref}`);
  }
  assert.equal(calls, 168);
  for (const population of model.libraries[0].populations) assert.ok(lineAt(editions.server, population.definedAt).includes(`define "${population.name}"`), population.name);
});

test("the non-CQL citations hold what they claim", () => {
  const ed = editions.server;
  const main = model.libraries[0];
  assert.ok(lineAt(ed, cite("measure:2062")).includes(`/Library/${main.library}"`), "measure:2062 names the main library");
  for (const [ref, expression] of [["measure:2114", "Initial Population"], ["measure:2128", "Denominator"], ["measure:2142", "Denominator Exclusions"], ["measure:2156", "Numerator"], ["measure:2171", "SDE Ethnicity"], ["measure:2184", "SDE Race"], ["measure:2197", "SDE Sex"], ["measure:2210", "SDE Payer"]]) {
    assert.ok(lineAt(ed, cite(ref)).includes(`"expression": "${expression}"`), `${ref} is ${expression}`);
  }
  assert.ok(lineAt(ed, cite("measure:2160")).includes('"supplementalData"'));
  const sde = model.libraries.find((library) => library.library === "SupplementalDataElements");
  const computed = sde.status.find((item) => item.key === "computedByCLI").value;
  const [config, cli] = K.citationsIn(computed, roles.files);
  assert.equal(config.ref, "src/cli/evaluation-config.json:10");
  assert.match(lineAt(ed, config), /"calculateSDEs": false/);
  assert.equal(cli.ref, "cli:259");
  assert.match(lineAt(ed, cli), /calculateSDEs: CONFIG\.calculation\.calculateSDEs/);
  assert.match(lineAt(ed, cite("elm02:4104")), /"name" : "Intervention Comfort Measures"/);
  assert.match(lineAt(ed, cite("elm02:4861")), /"name" : "fromDayOfStartOfHospitalizationToDayAfterAdmission"/);
  assert.match(span(ed, cite("nb02:93-95")), /version/i);
});

test("walkthrough: Denominator Exclusions, 6 exclusions, each hop from a calling line to a definition", () => {
  const walk = model.walkthrough;
  assert.equal(walk.start.name, "Denominator Exclusions");
  assert.ok(lineAt(editions.server, walk.start.definedAt).includes('define "Denominator Exclusions"'));
  assert.equal(walk.exclusions.length, 6);
  assert.deepEqual(walk.exclusions.map((exclusion) => exclusion.hops.length), [3, 4, 2, 2, 5, 4]);
  const libraries = new Set(model.libraries.map((library) => library.library));
  for (const exclusion of walk.exclusions) {
    assert.ok(lineAt(editions.server, exclusion.definedAt).includes(`define "${exclusion.name}"`), exclusion.name);
    for (const hop of exclusion.hops) {
      assert.ok(libraries.has(hop.library), hop.library);
      const defined = lineAt(editions.server, hop.to).match(/define\s+(?:fluent\s+)?(?:function\s+)?"?([^"(:]+)"?/)?.[1]?.trim();
      assert.ok(defined, `${hop.to.ref} starts a definition`);
      assert.ok(span(editions.server, hop.at).includes(defined), `${hop.at.ref} names ${defined}`);
      assert.equal(K.targetView(model, read, { kind: "hop", exclusion: walk.exclusions.indexOf(exclusion), hop: exclusion.hops.indexOf(hop) }).blocks.every((block) => !block.missing), true);
    }
  }
});

test("7 libraries match 7 knowledge elements; the value sets element points to CONFIG", () => {
  assert.deepEqual(model.libraries.map((library) => [library.library, library.element?.id]), [
    ["CMS108FHIRVTEProphylaxis", "CMS108_Measure_Logic"], ["VTE", "VTE_Shared_Logic"], ["TJCOverall", "TJC_Shared_Logic"], ["CQMCommon", "CQM_Common_Helpers"],
    ["QICoreCommon", "QICore_Common_Helpers"], ["FHIRHelpers", "FHIR_Helpers"], ["SupplementalDataElements", "Supplemental_Data_Elements"],
  ]);
  assert.deepEqual(model.others.map((other) => [other.id, other.kind]), [["CMS108_Value_Sets", "value-sets"]]);
});

test("statuses are shown as declared: SDE packaged, not used by a population, not computed by the CLI; FHIRHelpers rows say what their lines are", () => {
  const sde = model.libraries.find((library) => library.library === "SupplementalDataElements");
  const declared = roles.libraries.find((library) => library.library === "SupplementalDataElements").status;
  assert.deepEqual(Object.fromEntries(sde.status.map((item) => [item.key, item.value])), declared);
  assert.deepEqual(sde.status.map((item) => item.label), ["Included in package", "Referenced by a measure expression", "Used by a population", "Computed by the CLI", "How we know"]);
  assert.match(declared.includedInPackage, /^yes: /);
  assert.equal(declared.usedByAPopulation, "no");
  assert.match(declared.computedByCLI, /^no \(/);
  const fhir = model.libraries.find((library) => library.library === "FHIRHelpers");
  assert.equal(fhir.translatorOnly, true);
  for (const [index] of fhir.definitions.entries()) assert.equal(K.targetView(model, read, { kind: "definition", library: fhir.index, definition: index }).note, K.ROLE_LABELS.translatorNote);
  assert.ok(K.uniquePassage(read, cite("TJC:55-56")), "the TJCOverall definition can be highlighted in the file viewer");
});

test("nothing shown says a library was evaluated or run", () => {
  const shown = [...strings(model), ...Object.values(K.ROLE_LABELS)];
  for (const value of shown) {
    for (const sentence of value.split(/(?<=\.)\s+/)) {
      if (sentence.startsWith("Nothing in this file says a library was evaluated")) continue;
      assert.doesNotMatch(sentence, /\b(evaluated|executed|ran)\b|\bwas run\b|\bwere run\b/i, sentence);
    }
  }
});

test("Show sources: on the KO's own text, hiding the asides leaves no empty brackets, and each aside rebuilds exactly", () => {
  let asides = 0;
  for (const text of new Set(strings(roles))) {
    const segments = K.asideSegments(text, roles.files);
    assert.equal(segments.map((segment) => segment.aside ? segment.aside.open + segment.aside.parts.map((part) => part.text).join("") + segment.aside.close : segment.text).join(""), text);
    assert.doesNotMatch(segments.map((segment) => segment.aside ? "" : segment.text).join(""), /\(\s*\)|\(\s*[;,]|[;,]\s*\)/, text);
    for (const segment of segments) if (segment.aside) for (const part of segment.aside.parts) if (part.citation) assert.ok(lines(editions.server, part.citation.file), part.text);
    asides += segments.filter((segment) => segment.aside).length;
  }
  assert.ok(asides >= 70, `found ${asides} citation-only asides`);
});
