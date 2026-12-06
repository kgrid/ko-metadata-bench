// "Role in the measure" for the K view: what each CQL library does and why the measure includes it,
// read only from the KO's own library-roles.json (declared in metadata.json koio:hasDocumentation)
// and from the cited lines of the KO's files. Nothing is inferred from file names, and nothing here
// says a library was evaluated: the statuses are shown exactly as the KO declares them.
// Pure module: the standalone edition receives a synced copy (scripts/sync-ko-roles.mjs).

export const ROLE_LABELS = Object.freeze({
  section: "Role in the measure",
  sectionNote: "What each CQL library does for the measure and why it is included. Every statement cites file:line; select a citation to see those lines.",
  whyIncluded: "Why CMS108 includes it",
  definitions: "Definitions it supplies",
  populations: "Populations it defines",
  notUsedHere: "Defined there but not used here",
  howChecked: "How these roles were checked",
  whereSee: "Where can I see that?",
  openWalkthrough: "Open the exclusions",
  dialogKicker: "Role in the measure",
  walkthrough: "Walkthrough",
  linesHeading: "Lines",
  selectHint: "Select a step, a definition or a citation to see its lines.",
  definedAt: "Defined at",
  calledAt: "Called at",
  calledFrom: "Calling lines in the main library",
  usedVia: "Used through",
  citedLines: "Cited lines",
  openFullFile: "Open full file",
  fullFileNoHighlight: "Opens the whole file: these lines also appear elsewhere in it, so they cannot be highlighted there.",
  translatorNote: "These lines show where a translator-inserted conversion's expression sits, not a call written in the CQL.",
  valueSets: "Code lists the rules check against, not a CQL library. See CONFIG → Value sets.",
  valueSetsButton: "Open CONFIG → Value sets",
  noRoleEntry: "No entry in library-roles.json.",
  noElement: "No matching knowledge element in metadata.json.",
  sourceFile: "Source",
  close: "Close role in the measure",
  showSources: "Show file and line numbers",
});

// The KO's status keys, labelled as written; values are always shown exactly as declared.
export const STATUS_LABELS = Object.freeze({
  includedInPackage: "Included in package",
  referencedByMeasureExpression: "Referenced by a measure expression",
  usedByAPopulation: "Used by a population",
  computedByCLI: "Computed by the CLI",
  evidence: "How we know",
});

const asEntries = (value) => Array.isArray(value) ? value : value && typeof value === "object" ? [value] : [];
const text = (value) => typeof value === "string" ? value.trim() : "";
function parseJson(value) {
  try { return JSON.parse(value); } catch { return null; }
}

/** @typedef {{ ref: string, short: string, file: string, from: number, to: number }} Citation */

// "main:112-119" (short name from the roles file's "files" map) or "src/cql/TJCOverall.cql:55-56".
export function resolveCitation(ref, files) {
  const match = /^(.+):(\d+)(?:-(\d+))?$/.exec(text(ref));
  if (!match) return null;
  const [, short, a, b] = match;
  const file = Object.hasOwn(files ?? {}, short) ? files[short] : short;
  const from = Number(a), to = Number(b ?? a);
  return { ref: text(ref), short, file, from, to };
}

const citationPattern = (files) => {
  const names = Object.keys(files ?? {}).map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const prefixes = [...names, "src\\/[\\w\\/.-]+\\.\\w+", "auxiliary\\/[\\w\\/.-]+\\.\\w+"];
  return new RegExp(`(?<![\\w/.-])(${prefixes.join("|")}):(\\d+(?:-\\d+)?(?:, ?\\d+(?:-\\d+)?)*)`, "g");
};

// Split a statement into text and citations; a list such as "main:80, 81" gives one citation per part.
export function segmentCitations(statement, files) {
  const value = typeof statement === "string" ? statement : "";
  const segments = [];
  let last = 0;
  for (const match of value.matchAll(citationPattern(files))) {
    if (match.index > last) segments.push({ text: value.slice(last, match.index) });
    const parts = match[2].split(/(, ?)/);
    parts.forEach((part, index) => {
      if (index % 2) { segments.push({ text: part }); return; }
      const citation = resolveCitation(`${match[1]}:${part}`, files);
      segments.push({ text: index === 0 ? `${match[1]}:${part}` : part, citation });
    });
    last = match.index + match[0].length;
  }
  if (last < value.length) segments.push({ text: value.slice(last) });
  return segments;
}

// The same segments, with each parenthetical that holds only citations (" (main:90)", " (main:90; CQMC:446-449)")
// folded into one { aside } segment, so a view can hide it without leaving "()" behind. Citations that are part of
// a sentence's wording ("reach it through main:93 and main:128") are left as they are: hiding them would change
// what the knowledge object says.
export function asideSegments(statement, files) {
  const segments = segmentCitations(statement, files);
  const out = [];
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    const previous = out[out.length - 1];
    if (!segment.citation || !previous || previous.citation || previous.aside || !/\($/.test(previous.text)) { out.push(segment); continue; }
    let end = index;
    while (segments[end + 2]?.citation && /^(, ?|; )$/.test(segments[end + 1]?.text ?? "")) end += 2;
    const after = segments[end + 1];
    if (!after || after.citation || !after.text.startsWith(")")) { out.push(segment); continue; }
    const open = previous.text.endsWith(" (") ? " (" : "(";
    previous.text = previous.text.slice(0, -open.length);
    if (!previous.text) out.pop();
    out.push({ aside: { open, parts: segments.slice(index, end + 1), close: ")" } });
    segments[end + 1] = { text: after.text.slice(1) };
    index = end;
  }
  return out.filter((segment) => segment.aside || segment.citation || segment.text);
}

export const citationsIn = (statement, files) => segmentCitations(statement, files).filter((segment) => segment.citation).map((segment) => segment.citation);

const linesOf = (read, file) => {
  const value = read(file);
  return typeof value === "string" ? value.split("\n").map((line) => line.replace(/\r$/, "")) : null;
};

// The cited lines (highlighted) with a little context on each side, numbered as in the file.
export function excerpt(read, citation, context = 2) {
  const lines = citation ? linesOf(read, citation.file) : null;
  if (!lines || citation.from < 1 || citation.to > lines.length || citation.from > citation.to) return { citation, missing: true, lines: [] };
  const start = Math.max(1, citation.from - context), end = Math.min(lines.length, citation.to + context);
  const out = [];
  for (let n = start; n <= end; n += 1) out.push({ n, text: lines[n - 1], highlight: n >= citation.from && n <= citation.to });
  return { citation, missing: false, lines: out };
}

export function lineTexts(read, file, numbers) {
  const lines = linesOf(read, file) ?? [];
  return numbers.map((n) => ({ n, text: lines[n - 1] ?? null }));
}

// A whole-file passage selector for the existing file viewer, only when the cited lines' words occur
// exactly once in the file (the viewer matches word sequences); otherwise the viewer opens the whole file.
export function uniquePassage(read, citation) {
  const lines = citation ? linesOf(read, citation.file) : null;
  if (!lines || citation.to > lines.length) return null;
  const words = (value) => value.match(/\S+/gu) ?? [];
  const wanted = words(lines.slice(citation.from - 1, citation.to).join("\n"));
  if (!wanted.length) return null;
  const all = words(lines.join("\n"));
  let count = 0;
  for (let start = 0; start <= all.length - wanted.length && count < 2; start += 1) {
    if (wanted.every((word, offset) => all[start + offset] === word)) count += 1;
  }
  return count === 1 ? { title: citation.ref, selector: { exact: wanted.join(" "), prefix: null, suffix: null } } : null;
}

const knowledgeElements = (metadata) => asEntries(metadata?.["koio:hasKnowledge"] ?? metadata?.hasKnowledge)
  .filter((entry) => !asEntries(entry?.["@type"]).includes("koio:KnowledgeObject"))
  .map((entry) => ({
    id: text(entry?.["@id"]),
    title: text(entry?.["dc:title"]) || text(entry?.["schema:name"]) || text(entry?.["@id"]),
    implementations: asEntries(entry?.implementedBy).map((record) => text(record?.["@id"])).filter(Boolean),
  }));

// The roles file is the one metadata.json declares as documentation; it must be embedded and
// hold a list of libraries and a walkthrough.
export function findLibraryRoles(paths, read) {
  const present = new Set(paths);
  const metadata = present.has("metadata.json") ? parseJson(read("metadata.json")) : null;
  if (!metadata) return null;
  for (const record of asEntries(metadata["koio:hasDocumentation"] ?? metadata.hasDocumentation)) {
    const file = text(record?.["@id"]);
    if (!/(^|\/)library-roles\.json$/.test(file) || !present.has(file)) continue;
    const roles = parseJson(read(file));
    if (Array.isArray(roles?.libraries) && roles.libraries.length && Array.isArray(roles?.walkthrough?.exclusions)) return { file, roles, metadata };
  }
  return null;
}

export const hasLibraryRoles = (paths, read) => findLibraryRoles(paths, read) !== null;

// A folder of FHIR ValueSet resources (read from the files themselves, not from names).
function isValueSetFolder(paths, read, folder) {
  if (!folder.endsWith("/")) return false;
  const files = paths.filter((path) => path.startsWith(folder) && path.endsWith(".json"));
  return files.length > 0 && files.slice(0, 3).every((path) => parseJson(read(path))?.resourceType === "ValueSet");
}

export function buildRolesModel(paths, read) {
  const found = findLibraryRoles(paths, read);
  if (!found) return null;
  const { file, roles, metadata } = found;
  const files = roles.files && typeof roles.files === "object" ? roles.files : {};
  const mainFile = files.main ?? "";
  const elements = knowledgeElements(metadata);
  const matchedIds = new Set();
  const libraries = roles.libraries.map((library, index) => {
    const libraryFiles = new Set(asEntries(library.files).map(text));
    const matches = elements.filter((element) => element.implementations.some((path) => libraryFiles.has(path)));
    const element = matches.length === 1 ? matches[0] : null;
    if (element) matchedIds.add(element.id);
    const translatorOnly = library.usedOnlyThroughTranslatorConversions === true;
    const definition = (item, kind) => ({
      name: text(item.name),
      plainMeaning: text(item.plainMeaning),
      definedAt: resolveCitation(item.definedAt, files),
      calls: asEntries(item.calledAt ?? item.usedAt).filter(Number.isInteger),
      via: item.via ? resolveCitation(item.via, files) : null,
      how: text(item.how),
      kind: kind === "indirect" ? "indirect" : translatorOnly || text(item.how) ? "translator" : kind,
    });
    return {
      index,
      library: text(library.library),
      version: text(library.version),
      includeName: text(library.includeName),
      includedAt: library.includedAt ? resolveCitation(library.includedAt, files) : null,
      roleLabel: text(library.roleLabel),
      roleLabelNote: text(library.roleLabelNote),
      roleSentence: text(library.roleSentence),
      roleSentenceSources: asEntries(library.roleSentenceSources).map((ref) => resolveCitation(ref, files)).filter(Boolean),
      whyIncluded: asEntries(library.whyIncluded).map(text).filter(Boolean),
      notUsedHere: asEntries(library.notUsedHere).map(text).filter(Boolean),
      populations: asEntries(library.populationMap).map((item) => ({ name: text(item.population), plain: text(item.plain), definedAt: resolveCitation(item.definedAt, files) })),
      definitions: [
        ...asEntries(library.ownSupportingDefinitions).map((item) => definition(item, "own")),
        ...asEntries(library.definitionsUsed).map((item) => definition(item, "called")),
        ...asEntries(library.usedIndirectly).map((item) => definition(item, "indirect")),
      ],
      status: Object.entries(library.status && typeof library.status === "object" ? library.status : {})
        .filter(([, value]) => typeof value === "string")
        .map(([key, value]) => ({ key, label: STATUS_LABELS[key] ?? key, value })),
      translatorOnly,
      element,
      elementMatches: matches.length,
    };
  });
  const others = elements.filter((element) => !matchedIds.has(element.id)).map((element) => ({
    ...element,
    kind: element.implementations.length && element.implementations.every((path) => isValueSetFolder(paths, read, path)) ? "value-sets" : "none",
  }));
  const walkthrough = roles.walkthrough;
  const step = (item) => ({ name: text(item?.name), plain: text(item?.plain), definedAt: resolveCitation(item?.definedAt, files) });
  return {
    file,
    title: text(roles.title),
    citationFormat: text(roles.citationFormat),
    evidence: asEntries(roles.evidence).map(text).filter(Boolean),
    files,
    mainFile,
    libraries,
    others,
    walkthrough: {
      title: text(walkthrough.title),
      start: { ...step(walkthrough.start), measureExpression: walkthrough.start?.measureExpression ? resolveCitation(walkthrough.start.measureExpression, files) : null },
      exclusions: walkthrough.exclusions.map((item) => ({
        ...step(item),
        hops: asEntries(item.hops).map((hop) => ({
          plain: text(hop.plain), at: resolveCitation(hop.at, files), to: resolveCitation(hop.to, files), library: text(hop.library),
          roleLabel: libraries.find((library) => library.library === text(hop.library))?.roleLabel ?? "",
        })),
      })),
      note: text(walkthrough.note),
    },
  };
}

// What the lines pane shows for a selection. Targets:
// { kind: "definition", library, definition } | { kind: "population", library, population } |
// { kind: "citation", citation } | { kind: "start" } | { kind: "exclusion", exclusion } | { kind: "hop", exclusion, hop }
export function targetView(model, read, target) {
  if (!model || !target) return null;
  const block = (label, citation) => ({ label, ...excerpt(read, citation), passage: uniquePassage(read, citation) });
  const walk = model.walkthrough;
  if (target.kind === "definition") {
    const library = model.libraries[target.library], definition = library?.definitions[target.definition];
    if (!definition) return null;
    const calls = definition.kind === "indirect" || !definition.calls.length ? null
      : { label: ROLE_LABELS.calledFrom, file: model.mainFile, lines: lineTexts(read, model.mainFile, definition.calls) };
    return {
      title: definition.name, subtitle: `${library.library} · ${library.roleLabel}`, plain: definition.plainMeaning,
      note: definition.kind === "translator" ? ROLE_LABELS.translatorNote : "",
      blocks: [block(ROLE_LABELS.definedAt, definition.definedAt), ...(definition.via ? [block(ROLE_LABELS.usedVia, definition.via)] : [])],
      calls,
    };
  }
  if (target.kind === "population") {
    const library = model.libraries[target.library], population = library?.populations[target.population];
    if (!population) return null;
    return { title: population.name, subtitle: library.library, plain: population.plain, note: "", blocks: [block(ROLE_LABELS.definedAt, population.definedAt)], calls: null };
  }
  if (target.kind === "citation") {
    return { title: target.citation.ref, subtitle: target.citation.file, plain: "", note: "", blocks: [block(ROLE_LABELS.citedLines, target.citation)], calls: null };
  }
  if (target.kind === "start") {
    return { title: walk.start.name, subtitle: model.walkthrough.title, plain: walk.start.plain, note: "", blocks: [block(ROLE_LABELS.definedAt, walk.start.definedAt), ...(walk.start.measureExpression ? [block("Measure expression", walk.start.measureExpression)] : [])], calls: null };
  }
  const exclusion = walk.exclusions[target.exclusion];
  if (!exclusion) return null;
  if (target.kind === "exclusion") return { title: exclusion.name, subtitle: `Exclusion ${target.exclusion + 1} of ${walk.exclusions.length}`, plain: exclusion.plain, note: "", blocks: [block(ROLE_LABELS.definedAt, exclusion.definedAt)], calls: null };
  const hop = exclusion.hops[target.hop];
  if (!hop) return null;
  return {
    title: hop.plain, subtitle: `${exclusion.name} · step ${target.hop + 1} of ${exclusion.hops.length} · ${hop.library}${hop.roleLabel ? ` (${hop.roleLabel})` : ""}`,
    plain: "", note: "", blocks: [block(ROLE_LABELS.calledAt, hop.at), block(`${ROLE_LABELS.definedAt} (${hop.library})`, hop.to)], calls: null,
  };
}

// The walkthrough button says what it opens: the number of exclusions the KO's walkthrough lists.
export const walkthroughButtonText = (model) => model?.walkthrough?.exclusions?.length ? `Open the ${model.walkthrough.exclusions.length} exclusions` : ROLE_LABELS.openWalkthrough;
export const callsText = (definition) => definition.calls.length ? definition.calls.join(", ") : "—";
export const lineRangeText = (citation) => citation ? (citation.from === citation.to ? `${citation.file}:${citation.from}` : `${citation.file}:${citation.from}-${citation.to}`) : "not declared";
