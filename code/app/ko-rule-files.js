// "What's in the box" panel: what each file of a measure is for and what breaks without it. One plain
// row for the Measure file (the cover sheet), one per library file, and one for the code lists.
// The words are the KO's own (library-roles.json: rulesPanel, its coverSheet and codeLists, and each
// library's "panel"); the Bench only fills in numbers it computes and orders the rows. Nothing here
// is inferred from file names.
//   - Order: the cover sheet first and the code lists after the libraries that count.
//     Libraries: from the CQL include statements. A library that includes more layers below it comes
//     first (the measure itself, then the most specific shared rules, down to the most general).
//     Ties: fewer libraries in this KO include it first, then the order library-roles.json lists them.
//     A library the KO marks as used by no population (status.usedByAPopulation "no") goes last, in its
//     own group: packaged, but not used for counting.
//   - {sharedFiles}: libraries the main library includes. {exclusionCount}: walkthrough.exclusions.
//     {translatorConversions}: FHIRHelpers references in the main library's compiled ELM.
//     {codeListCount}: ValueSet files in the included terminology's folder (evaluation-config.json
//     includedTerminology, its path in known-limitations.json). {cutShortCount}: those whose declared
//     expansion.total is larger than the number of codes they list. {ruleFileCount}: library rows.
//   A text whose number cannot be computed is not shown.
// Pure: no DOM, no React. The standalone edition gets a synced copy (scripts/sync-ko-rule-files.mjs),
// so this file imports nothing.

export const RULE_FILES_LABELS = Object.freeze({
  dialogKicker: "What's in the box",
  close: "Close What's in the box",
  withoutIt: "Without it:",
  seeLines: "see the exact lines",
  seeCodeLists: "see the code lists",
  rows: "What's in the box, from the cover sheet to the code lists",
  notCounted: "Packaged, but not used for counting",
  // Under the intro: the rows are numbered for reference only.
  numbersNote: "Numbers are for reference, not the order the computer runs them.",
});

function parseJson(text) {
  try { return JSON.parse(text); } catch { return null; }
}

// Base64 to UTF-8 text, in the browser and in Node.
function decodeBase64(data) {
  try {
    const binary = atob(String(data ?? ""));
    return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
  } catch { return null; }
}

function attachment(library, pattern) {
  const content = (library?.content ?? []).find((item) => pattern.test(String(item?.contentType ?? "")) && typeof item?.data === "string");
  return content ? decodeBase64(content.data) : null;
}

function findRoles(paths, read) {
  for (const path of paths.filter((item) => /(^|\/)library-roles\.json$/.test(item)).sort()) {
    const roles = parseJson(read(path) ?? "");
    if (Array.isArray(roles?.libraries) && roles.libraries.length && roles.rulesPanel && typeof roles.rulesPanel === "object") return roles;
  }
  return null;
}

// Each Library resource in src/library/: its name, url, the libraries its CQL includes, and its ELM.
function loadLibraries(paths, read) {
  const libraries = new Map();
  for (const path of paths.filter((item) => /^src\/library\/[^/]+\.json$/.test(item)).sort()) {
    const library = parseJson(read(path) ?? "");
    if (library?.resourceType !== "Library" || typeof library.name !== "string") continue;
    const cql = attachment(library, /^text\/cql$/);
    if (cql === null) continue;
    const includes = [...cql.matchAll(/^include\s+([A-Za-z0-9_]+)(?:\s+version\s+'[^']*')?(?:\s+called\s+([A-Za-z0-9_]+))?/gm)].map((match) => ({ name: match[1], alias: match[2] ?? match[1] }));
    libraries.set(library.name, { name: library.name, url: library.url ?? "", includes, elm: parseJson(attachment(library, /elm\+json/) ?? "") });
  }
  return libraries;
}

// How many layers of included libraries sit below each library (a library that includes nothing: 0).
function layerHeights(libraries) {
  const heights = new Map();
  const visit = (name, seen) => {
    if (heights.has(name)) return heights.get(name);
    if (seen.has(name)) return null;
    const library = libraries.get(name);
    if (!library) return null;
    seen.add(name);
    let height = 0;
    for (const include of library.includes) {
      const below = visit(include.name, seen);
      if (below === null) return null;
      height = Math.max(height, below + 1);
    }
    seen.delete(name);
    heights.set(name, height);
    return height;
  };
  for (const name of libraries.keys()) visit(name, new Set());
  return heights;
}

// References from one ELM to the library included under a given name (functions, expressions, codes).
export function countElmReferences(elm, libraryName) {
  const aliases = new Set((elm?.library?.includes?.def ?? []).filter((def) => def?.path === libraryName).map((def) => def.localIdentifier));
  if (!aliases.size) return null;
  let count = 0;
  const walk = (node) => {
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (!node || typeof node !== "object") return;
    if (/^(FunctionRef|ExpressionRef|CodeRef)$/.test(String(node.type)) && aliases.has(node.libraryName)) count += 1;
    for (const [key, value] of Object.entries(node)) if (key !== "annotation") walk(value);
  };
  walk(elm?.library?.statements);
  return count;
}

// Replace each {name}; null when any number is missing, so nothing is guessed.
export function fillPlaceholders(text, numbers) {
  if (typeof text !== "string" || !text) return null;
  let missing = false;
  const filled = text.replace(/\{([A-Za-z0-9_]+)\}/g, (_, name) => {
    const value = numbers[name];
    if (!Number.isInteger(value)) { missing = true; return ""; }
    return String(value);
  });
  return missing ? null : filled;
}

// The included terminology's folder, from the KO's own declarations; null when not declared.
function includedFolder(paths, read) {
  const configFile = "src/cli/evaluation-config.json";
  const config = paths.includes(configFile) ? parseJson(read(configFile) ?? "") : null;
  const name = config?.includedTerminology?.terminology;
  const declaredIn = config?.includedTerminology?.declaredIn;
  if (typeof name !== "string" || typeof declaredIn !== "string" || !paths.includes(declaredIn)) return null;
  const folder = parseJson(read(declaredIn) ?? "")?.terminologies?.[name]?.path;
  return typeof folder === "string" && folder ? folder.replace(/\/$/, "") : null;
}

// How many ValueSet files the folder holds, and how many of them list fewer codes than their declared total.
function codeListNumbers(paths, read, folder) {
  if (!folder) return { codeListCount: null, cutShortCount: null };
  const prefix = `${folder}/`;
  let codeListCount = 0, cutShortCount = 0;
  for (const path of paths.filter((item) => item.startsWith(prefix) && item.endsWith(".json") && !item.slice(prefix.length).includes("/"))) {
    const resource = parseJson(read(path) ?? "");
    if (resource?.resourceType !== "ValueSet") continue;
    codeListCount += 1;
    const total = resource.expansion?.total;
    if (typeof total === "number" && total > (resource.expansion?.contains ?? []).length) cutShortCount += 1;
  }
  return codeListCount ? { codeListCount, cutShortCount } : { codeListCount: null, cutShortCount: null };
}

// "measure:2066-2158" with the roles file's short names, as the lines dialog expects it.
function citation(ref, files) {
  const match = /^(.+):(\d+)(?:-(\d+))?$/.exec(String(ref ?? ""));
  if (!match) return null;
  const [, short, a, b] = match;
  return { ref: String(ref), short, file: Object.hasOwn(files ?? {}, short) ? files[short] : short, from: Number(a), to: Number(b ?? a) };
}

const text = (value) => typeof value === "string" && value ? value : null;
const sourcesOf = (value) => Array.isArray(value) ? value.filter((item) => typeof item === "string") : [];

// "CMS108" from the Measure's CMS identifier (value "108FHIR"); null when it is not declared.
function cmsId(measure) {
  const identifier = (measure?.identifier ?? []).find((item) => /\/cmsId$/.test(String(item?.system ?? "")));
  const digits = /^(\d+)/.exec(String(identifier?.value ?? ""))?.[1];
  return digits ? `CMS${digits}` : null;
}

// Everything the panel shows. Null when the KO has no rulesPanel text or its libraries cannot be read.
export function buildRuleFilesModel(paths, read) {
  const roles = findRoles(paths, read);
  if (!roles) return null;
  const measurePath = paths.filter((path) => /^src\/measure\/[^/]+\.json$/.test(path)).find((path) => parseJson(read(path) ?? "")?.resourceType === "Measure");
  const measure = measurePath ? parseJson(read(measurePath) ?? "") : null;
  const libraries = loadLibraries(paths, read);
  if (!measure || !libraries.size) return null;
  const named = new Set([measure.library ?? []].flat().filter((url) => typeof url === "string").map((url) => url.split("|")[0]));
  const main = [...libraries.values()].find((library) => named.has(library.url));
  if (!main) return null;
  const heights = layerHeights(libraries);
  const includedBy = new Map([...libraries.keys()].map((name) => [name, 0]));
  for (const library of libraries.values()) for (const include of library.includes) if (includedBy.has(include.name)) includedBy.set(include.name, includedBy.get(include.name) + 1);
  const numbers = {
    sharedFiles: main.includes.filter((include) => libraries.has(include.name)).length,
    exclusionCount: Array.isArray(roles.walkthrough?.exclusions) && roles.walkthrough.exclusions.length ? roles.walkthrough.exclusions.length : null,
    translatorConversions: countElmReferences(main.elm, "FHIRHelpers"),
  };
  const folder = includedFolder(paths, read);
  Object.assign(numbers, codeListNumbers(paths, read, folder));
  const declaredOrder = roles.libraries.map((entry) => entry?.library);
  const rows = roles.libraries.map((entry, index) => {
    const panel = entry?.panel;
    const library = libraries.get(entry?.library);
    if (!panel || !library || !heights.has(library.name)) return null;
    // "see the exact lines": the main library's first population, otherwise the first definition it supplies.
    const target = library === main
      ? (Array.isArray(entry.populationMap) && entry.populationMap.length ? { kind: "population", library: index, population: 0 } : null)
      : (Array.isArray(entry.definitionsUsed) && entry.definitionsUsed.length ? { kind: "definition", library: index, definition: 0 } : null);
    return {
      kind: "library",
      key: library.name,
      name: library.name,
      library: library.name,
      label: typeof panel.label === "string" && panel.label ? panel.label : null,
      usesFor: fillPlaceholders(panel.usesFor, numbers),
      withoutIt: fillPlaceholders(panel.withoutIt, numbers),
      sources: Array.isArray(panel.sources) ? panel.sources.filter((item) => typeof item === "string") : [],
      target,
      codeLists: false,
      main: library === main,
      // Only the KO's own "no" moves a file out of the counting line; anything else stays in it.
      counted: !/^no\b/i.test(String(entry?.status?.usedByAPopulation ?? "")),
    };
  }).filter((row) => row && row.label);
  const sortKey = (row) => [row.counted ? 0 : 1, -heights.get(row.library), includedBy.get(row.library) ?? 0, declaredOrder.indexOf(row.library)];
  rows.sort((a, b) => { const x = sortKey(a), y = sortKey(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || x[3] - y[3]; });
  numbers.ruleFileCount = rows.length;
  const panel = roles.rulesPanel;
  // The cover sheet (the Measure file) goes first, the code lists after the libraries that count.
  const cover = panel.coverSheet;
  if (text(cover?.label)) {
    const lines = citation(cover.lines, roles.files);
    rows.unshift({
      kind: "cover", key: "coverSheet", name: `${(text(cover.file) ?? measurePath).split("/").pop()} (Measure)`, library: null,
      label: cover.label, usesFor: fillPlaceholders(cover.usesFor, numbers), withoutIt: fillPlaceholders(cover.withoutIt, numbers),
      sources: sourcesOf(cover.sources), target: lines ? { kind: "citation", citation: lines } : null, codeLists: false, main: false, counted: true,
    });
  }
  const lists = panel.codeLists;
  if (text(lists?.label) && folder && numbers.codeListCount) {
    const at = rows.filter((row) => row.counted).length;
    rows.splice(at, 0, {
      kind: "codeLists", key: "codeLists", name: folder, library: null,
      label: lists.label, usesFor: fillPlaceholders(lists.usesFor, numbers), withoutIt: fillPlaceholders(lists.withoutIt, numbers),
      sources: sourcesOf(lists.sources), target: null, codeLists: true, main: false, counted: true,
    });
  }
  const measureId = cmsId(measure);
  return {
    numbers,
    intro: fillPlaceholders(panel.intro, numbers),
    // A reason for the split is shown only when the KO states one; otherwise the KO's own note says so.
    split: typeof panel.splitReason === "string" && panel.splitReason ? panel.splitReason : (typeof panel.splitReasonNote === "string" && panel.splitReasonNote ? panel.splitReasonNote : null),
    removeAnyFile: fillPlaceholders(panel.removeAnyFile, numbers),
    usesForLabel: `${measureId ?? "This measure"} uses it for:`,
    runLine: fillPlaceholders(panel.runLine, numbers),
    // Numbered in the order shown (cover sheet 1, then on through the rows not used for counting), for reference.
    rows: rows.map((row, index) => ({ ...row, number: index + 1 })),
  };
}
