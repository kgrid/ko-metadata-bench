import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as K from "../app/ko-roles.js";

// Data-independent checks; they also run inside the workshop fixture. CMS108-data checks are in
// tests/ko-roles.integration.mjs (run by npm run test:regression).
const codeRoot = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, codeRoot), "utf8");
const WORKSHOP_REVISION = "e1a88935275ddf1c93c3a259c7301d1b5ba5bb5a";

function literal(source, name) {
  const value = source.match(new RegExp(`^const ${name}(?:[^=\\n]*)= *([\\s\\S]*?);$`, "m"))?.[1];
  assert.ok(value, `Missing generated data: ${name}`);
  return JSON.parse(value);
}

const files = { main: "src/main.cql", LIB: "src/lib.cql", cli: "src/run.js" };
const mainCql = ["library Main", "include Lib called LIB", "", "define \"Pop\":", "  LIB.\"Helper\"(1)", "define \"Other\":", "  LIB.\"Helper\"(2)"].join("\n");
const libCql = ["library Lib", "", "define function \"Helper\"(x Integer):", "  x + 1", "", "code \"done\": 'done' from \"S\""].join("\n");
const roles = {
  files,
  evidence: ["Calls were read from main:4-7."],
  libraries: [
    { library: "Main", version: "1", files: ["src/main.cql"], roleLabel: "Main measure", roleSentence: "Holds the rules.", roleSentenceSources: ["main:4-7"], whyIncluded: ["The Measure names it (main:1)."], ownSupportingDefinitions: [], definitionsUsed: [], status: { includedInPackage: "yes", referencedByMeasureExpression: "yes" } },
    { library: "Lib", version: "2", files: ["src/lib.cql"], roleLabel: "Helper", roleSentence: "Adds one.", roleSentenceSources: ["LIB:3-4"], whyIncluded: ["Called at main:5, 7."], definitionsUsed: [{ name: "Helper", plainMeaning: "Adds one.", calledAt: [5, 7], definedAt: "src/lib.cql:3-4" }, { name: "done (code)", plainMeaning: "A status.", calledAt: [], definedAt: "LIB:6" }], status: { includedInPackage: "yes", usedByAPopulation: "no", computedByCLI: "no (cli:1)" } },
  ],
  walkthrough: { title: "Walk", start: { name: "Pop", definedAt: "main:4-5", plain: "Start." }, exclusions: [{ name: "Other", definedAt: "main:6-7", plain: "Other.", hops: [{ plain: "Help.", at: "main:7", to: "LIB:3-4", library: "Lib" }] }], note: "" },
};
const valueSet = JSON.stringify({ resourceType: "ValueSet", url: "http://example.org/vs" });
const ko = (overrides = {}) => {
  const metadata = {
    "koio:hasKnowledge": [
      { "@id": "Logic", "dc:title": "Main logic", implementedBy: [{ "@id": "src/main.cql" }] },
      { "@id": "Helpers", "dc:title": "Helper logic", implementedBy: [{ "@id": "src/lib.cql" }] },
      { "@id": "Codes", "dc:title": "Code lists", implementedBy: [{ "@id": "vs/" }] },
      { "@id": "Other", "dc:title": "Something else", implementedBy: [{ "@id": "docs/x.txt" }] },
    ],
    "koio:hasDocumentation": [{ "@id": "docs/library-roles.json" }],
    ...overrides.metadata,
  };
  const data = { "metadata.json": JSON.stringify(metadata), "docs/library-roles.json": JSON.stringify(overrides.roles ?? roles), "src/main.cql": mainCql, "src/lib.cql": libCql, "src/run.js": "run({ calculateSDEs: false })", "vs/a.json": valueSet, "docs/x.txt": "x", ...overrides.files };
  for (const path of overrides.remove ?? []) delete data[path];
  return { paths: Object.keys(data), readFile: (path) => data[path] };
};

test("citations: short names and full paths, one per listed line, and no match inside words", () => {
  assert.deepEqual(K.resolveCitation("main:4-7", files), { ref: "main:4-7", short: "main", file: "src/main.cql", from: 4, to: 7 });
  assert.deepEqual(K.resolveCitation("src/lib.cql:3", files), { ref: "src/lib.cql:3", short: "src/lib.cql", file: "src/lib.cql", from: 3, to: 3 });
  const segments = K.segmentCitations("At (main:5, 7) and src/lib.cql:3-4; calculateSDEs: false, cli:1. SDE Ethnicity", { ...files, SDE: "src/sde.cql" });
  assert.deepEqual(segments.filter((segment) => segment.citation).map((segment) => [segment.text, segment.citation.file, segment.citation.from, segment.citation.to]), [
    ["main:5", "src/main.cql", 5, 5], ["7", "src/main.cql", 7, 7], ["src/lib.cql:3-4", "src/lib.cql", 3, 4], ["cli:1", "src/run.js", 1, 1],
  ]);
  assert.equal(segments.map((segment) => segment.text).join(""), "At (main:5, 7) and src/lib.cql:3-4; calculateSDEs: false, cli:1. SDE Ethnicity", "text is kept exactly");
});

test("an excerpt highlights exactly the cited lines, with numbered context; a passage is offered only when unique", () => {
  const { readFile } = ko();
  const piece = K.excerpt(readFile, K.resolveCitation("LIB:3-4", files), 1);
  assert.deepEqual(piece.lines.map((line) => [line.n, line.highlight]), [[2, false], [3, true], [4, true], [5, false]]);
  assert.equal(piece.lines[1].text, "define function \"Helper\"(x Integer):");
  assert.equal(K.excerpt(readFile, K.resolveCitation("LIB:40", files)).missing, true);
  assert.ok(K.uniquePassage(readFile, K.resolveCitation("LIB:3-4", files)));
  assert.ok(K.uniquePassage(readFile, K.resolveCitation("main:5", files)), "LIB.\"Helper\"(1) occurs once");
  const repeated = { "r.cql": "same line\nother\nsame line" };
  assert.equal(K.uniquePassage((path) => repeated[path], { ref: "r:1", file: "r.cql", from: 1, to: 1 }), null);
});

test("libraries match knowledge elements by implementation path; the value-set element is recognized from its files", () => {
  const { paths, readFile } = ko();
  const model = K.buildRolesModel(paths, readFile);
  assert.deepEqual(model.libraries.map((library) => [library.library, library.element?.id ?? null]), [["Main", "Logic"], ["Lib", "Helpers"]]);
  assert.deepEqual(model.others.map((other) => [other.id, other.kind]), [["Codes", "value-sets"], ["Other", "none"]]);
  assert.deepEqual(model.libraries[1].status, [
    { key: "includedInPackage", label: "Included in package", value: "yes" },
    { key: "usedByAPopulation", label: "Used by a population", value: "no" },
    { key: "computedByCLI", label: "Computed by the CLI", value: "no (cli:1)" },
  ], "status values are shown as declared");
  const ambiguous = ko({ metadata: { "koio:hasKnowledge": [{ "@id": "A", implementedBy: [{ "@id": "src/lib.cql" }] }, { "@id": "B", implementedBy: [{ "@id": "src/lib.cql" }] }] } });
  assert.equal(K.buildRolesModel(ambiguous.paths, ambiguous.readFile).libraries[1].element, null, "two candidates: no guess");
  const view = K.targetView(model, readFile, { kind: "definition", library: 1, definition: 0 });
  assert.deepEqual(view.calls.lines.map((line) => line.n), [5, 7]);
  assert.equal(view.note, "");
  const translator = ko({ roles: { ...roles, libraries: [roles.libraries[0], { ...roles.libraries[1], usedOnlyThroughTranslatorConversions: true }] } });
  assert.equal(K.targetView(K.buildRolesModel(translator.paths, translator.readFile), translator.readFile, { kind: "definition", library: 1, definition: 0 }).note, K.ROLE_LABELS.translatorNote);
  const hop = K.targetView(model, readFile, { kind: "hop", exclusion: 0, hop: 0 });
  assert.deepEqual(hop.blocks.map((block) => block.citation.ref), ["main:7", "LIB:3-4"]);
});

test("the section appears only for a declared, embedded, well-formed library-roles.json; never for workshop KOs", () => {
  const declared = ko();
  assert.equal(K.hasLibraryRoles(declared.paths, declared.readFile), true);
  const undeclared = ko({ metadata: { "koio:hasDocumentation": [] } });
  assert.equal(K.hasLibraryRoles(undeclared.paths, undeclared.readFile), false);
  const missing = ko({ remove: ["docs/library-roles.json"] });
  assert.equal(K.hasLibraryRoles(missing.paths, missing.readFile), false);
  const malformed = ko({ roles: { libraries: [] } });
  assert.equal(K.hasLibraryRoles(malformed.paths, malformed.readFile), false);
  const current = read("app/generated-ko-data.ts");
  const source = current.includes('"CMS108KOf"')
    ? execFileSync("git", ["show", `${WORKSHOP_REVISION}:code/app/generated-ko-data.ts`], { cwd: codeRoot, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    : current;
  const workshop = literal(source, "objectFileOverrides");
  const ids = [...new Set(Object.keys(workshop).map((key) => key.split("/")[0]))];
  assert.ok(ids.length >= 4);
  for (const id of ids) {
    const paths = Object.keys(workshop).filter((key) => key.startsWith(`${id}/`)).map((key) => key.slice(id.length + 1));
    assert.equal(K.hasLibraryRoles(paths, (path) => workshop[`${id}/${path}`]), false, `workshop object ${id}`);
  }
});

test("both editions carry the same module and wording; the standalone renderer escapes what it inserts; no label claims a run", () => {
  const standalone = read("outputs/Knowledge-Object-Workbench.html");
  const moduleSource = read("app/ko-roles.js").replace(/^import .*\n/gm, "").replace(/^export /gm, "").trim();
  const block = standalone.match(/\/\* KO_ROLES_START \*\/\nconst KoRoles = \(\(\) => \{\n([\s\S]*?)\nreturn Object\.freeze\(/)?.[1];
  assert.equal(block, moduleSource, "run node scripts/sync-ko-roles.mjs");
  const view = read("app/ko-roles-view.tsx");
  const standaloneView = standalone.match(/\/\* KO_ROLES_VIEW_START[\s\S]*?\/\* KO_ROLES_VIEW_END \*\//)?.[0];
  assert.ok(standaloneView, "standalone renderer present");
  const moduleOnly = read("app/ko-roles.js").replace(/export const ROLE_LABELS[\s\S]*?\}\);/, "");
  for (const label of Object.keys(K.ROLE_LABELS)) {
    assert.equal(view.includes(`L.${label}`), standaloneView.includes(`L.${label}`), `both views use ${label}, or neither does`);
    assert.ok(view.includes(`L.${label}`) || moduleOnly.includes(`ROLE_LABELS.${label}`), `${label} is shown`);
  }
  assert.equal(K.ROLE_LABELS.valueSets, "Code lists the rules check against, not a CQL library. See CONFIG → Value sets.");
  assert.equal(K.ROLE_LABELS.translatorNote, "These lines show where a translator-inserted conversion's expression sits, not a call written in the CQL.");
  // Every interpolation in the standalone renderer is escaped, built by an escaping helper, or a number/HTML built from escaped parts.
  const helpers = /^(e|escapeHtml|say|cite|see|code|block|pressed|koRolesTargetAttr|koRolesStatementStandalone|koRolesCiteStandalone|library|other)\(/;
  const builtHtml = new Set(["index", "calls", "index+1", "css"]);
  const bare = [];
  for (const match of standaloneView.matchAll(/\$\{([^{}`]*?)\}/g)) {
    const expression = match[1].trim();
    if (helpers.test(expression) || builtHtml.has(expression) || /^[\w.]+===[\w.]+$/.test(expression) || /\?|\.map\(|\.join\(/.test(expression)) continue; // a comparison gives true/false
    bare.push(expression);
  }
  assert.deepEqual(bare, [], "unescaped interpolations in the standalone renderer");
  for (const value of Object.values(K.ROLE_LABELS)) assert.doesNotMatch(value, /\b(evaluated|executed|ran|run)\b/i, value);
  // The K view's existing markup is unchanged: the section is only added after the facets, behind the gate.
  assert.match(read("app/page.tsx"), /\{rolesModelForObject\(objectId\) && <KoRolesSection /);
  assert.match(standalone, /<\/section>`\}\$\{renderKoRolesSectionStandalone\(objectId\)\}<\/div><\/details>`/);
  assert.match(standaloneView, /function renderKoRolesSectionStandalone\(objectId\)\{\n  const model=koRolesModelStandalone\(objectId\);if\(!model\)return"";/);
});

test("Show sources: citation-only asides fold into one hideable part; citations in the wording stay; the toggle starts off in both editions", () => {
  const files = { main: "src/main.cql", CQMC: "src/cqmc.cql" };
  const rebuild = (segments) => segments.map((segment) => segment.aside ? segment.aside.open + segment.aside.parts.map((part) => part.text).join("") + segment.aside.close : segment.text).join("");
  const hidden = (segments) => segments.map((segment) => segment.aside ? "" : segment.text).join("");
  for (const [text, shown, asides] of [
    ["Looks up the room (main:90; CQMC:446-449).", "Looks up the room.", 1],
    ["Two lines (main:183, 192, 202) and more (main:70) here.", "Two lines and more here.", 2],
    ["(main:70) first.", " first.", 1],
    ["Reach it through main:93 and main:128.", "Reach it through main:93 and main:128.", 0],
    ["Its own copy (main:112-119; TJCOverall has its own at CQMC:46-53).", "Its own copy (main:112-119; TJCOverall has its own at CQMC:46-53).", 0],
    ["no (calculateSDEs: false at main:10)", "no (calculateSDEs: false at main:10)", 0],
    ["No citations at all.", "No citations at all.", 0],
  ]) {
    const segments = K.asideSegments(text, files);
    assert.equal(rebuild(segments), text, `rebuilds ${text}`);
    assert.equal(hidden(segments), shown, `hidden ${text}`);
    assert.equal(segments.filter((segment) => segment.aside).length, asides, `asides in ${text}`);
    for (const segment of segments) if (segment.aside) assert.ok(segment.aside.parts.every((part) => part.citation || /^(, ?|; )$/.test(part.text)), "an aside holds only citations");
  }
  const view = read("app/ko-roles-view.tsx");
  const standalone = read("outputs/Knowledge-Object-Workbench.html");
  const standaloneView = standalone.match(/\/\* KO_ROLES_VIEW_START[\s\S]*?\/\* KO_ROLES_VIEW_END \*\//)[0];
  assert.match(view, /const \[showSources, setShowSources\] = useState\(false\);/);
  assert.match(view, /className=\{`knowledgeRoles\$\{showSources \? " showSources" : ""\}`\}/);
  assert.match(view, /aria-pressed=\{showSources\}/);
  assert.match(standaloneView, /<section class="knowledge-roles" aria-label=/);
  assert.match(standaloneView, /aria-pressed="false" data-roles-sources>\$\{e\(L\.showSources\)\}/);
  assert.match(read("app/globals.css"), /\.knowledgeRoles:not\(\.showSources\) \.rolesSource, \.knowledgeRoles:not\(\.showSources\) \.rolesSourceCol \{ display: none; \}/);
  assert.match(standalone, /\.knowledge-roles:not\(\.show-sources\) \.roles-source,\.knowledge-roles:not\(\.show-sources\) \.roles-source-col\{display:none;\}/);
  // The walkthrough and "Where can I see that?" stay outside anything the toggle hides.
  assert.doesNotMatch(view, /rolesSource[^"]*"[^>]*>[^<]*<button[^>]*knowledgeRoleSee/);
  assert.equal((view.match(/className="rolesSourceCol"/g) ?? []).length, (standaloneView.match(/class="roles-source-col"/g) ?? []).length);
});
