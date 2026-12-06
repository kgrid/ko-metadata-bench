// Read-only model of the conditions a knowledge object's measure is evaluated under, read
// from the KO's own declarations (src/cli/evaluation-config.json and the files it points
// to). Pure: no DOM, no React. The standalone edition gets a synced copy
// (scripts/sync-ko-config-explorer.mjs). Every value carries the file and line it came
// from. Nothing about the full VSAC expansions is selectable: they are not distributed.

export const CONFIG_FILE = "src/cli/evaluation-config.json";

export const CONFIG_LABELS = Object.freeze({
  button: "Config",
  dialogKicker: "Evaluation Configuration",
  tabOverview: "Settings",
  tabTerminology: "Value sets",
  tabLimitation: "Why 139 of 140",
  tabDependency: "Full VSAC access",
  period: "Measurement period",
  included: "Terminology, included",
  notDistributed: "Terminology, not distributed",
  notDistributedHeading: "Full VSAC expansions: not distributed",
  limitation: "Known limitation",
  engine: "Engine and options",
  results: "Results status",
  notRunInBench: "Not run in the Bench (no browser runner).",
  searchValueSets: "Search value sets",
  lookupCode: "Look up a code",
  openCase: "Open this case in FHIR DATA",
  source: "Source",
  showDetails: "Show details",
  topOverview: "How our run was set up: which engine, which year, which code lists.",
  topDependency: "Why the full code lists aren't included, and how to get them.",
});

/** @typedef {{ file: string, line: number | null }} Source */

function parseJson(text) {
  try { return JSON.parse(text); } catch { return null; }
}

// 1-based line of the first match of `pattern` (string or RegExp) in `text`, starting at `from` (a character offset).
export function lineOf(text, pattern, from = 0) {
  if (typeof text !== "string") return null;
  let index;
  if (typeof pattern === "string") index = text.indexOf(pattern, from);
  else { const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`; const re = new RegExp(pattern.source, flags); re.lastIndex = from; const match = re.exec(text); index = match ? match.index : -1; }
  return index < 0 ? null : text.slice(0, index).split("\n").length;
}

const escapeRegExp = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const keyValue = (key, value) => new RegExp(`"${escapeRegExp(key)}"\\s*:\\s*${typeof value === "string" ? `"${escapeRegExp(value)}"` : escapeRegExp(JSON.stringify(value))}`);
/** @returns {Source} */
const at = (file, text, pattern, from = 0) => ({ file, line: lineOf(text, pattern, from) });

// The button appears only for a KO that declares its evaluation conditions.
export function hasEvaluationConfig(paths, read) {
  if (!paths.includes(CONFIG_FILE)) return false;
  const config = parseJson(read(CONFIG_FILE) ?? "");
  return Boolean(config && typeof config === "object" && config.calculation && config.measurementPeriod);
}

// Value sets in one folder, with truncation detected from each file: a copy is truncated only
// when its declared expansion.total is larger than the number of codes it lists.
export function valueSetCatalog(paths, read, folder) {
  const prefix = `${folder.replace(/\/$/, "")}/`;
  const catalog = [];
  for (const file of paths.filter((path) => path.startsWith(prefix) && path.endsWith(".json") && !path.slice(prefix.length).includes("/")).sort()) {
    const text = read(file) ?? "";
    const resource = parseJson(text);
    if (!resource || resource.resourceType !== "ValueSet") continue;
    const contains = resource.expansion?.contains ?? [];
    const concepts = (resource.compose?.include ?? []).flatMap((include) => (include.concept ?? []).map((concept) => ({ system: include.system, code: concept.code })));
    const listed = contains.length;
    const total = typeof resource.expansion?.total === "number" ? resource.expansion.total : null;
    catalog.push({
      file, url: resource.url ?? "", title: resource.title ?? resource.name ?? "", version: resource.version ?? "",
      listed, total,
      status: total === null ? "total not declared" : total > listed ? "truncated" : "complete",
      totalSource: at(file, text, /"total"\s*:/),
      codes: new Set([...contains, ...concepts].filter((item) => typeof item.code === "string").map((item) => `${item.system ?? ""}|${item.code}`)),
      plainCodes: new Set([...contains, ...concepts].map((item) => item.code).filter((code) => typeof code === "string")),
    });
  }
  return catalog;
}

/** @template {{ title: string, url: string }} T @param {T[]} catalog @param {string} query @returns {T[]} */
export function searchValueSets(catalog, query) {
  const words = String(query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  return words.length ? catalog.filter((item) => words.every((word) => `${item.title} ${item.url}`.toLowerCase().includes(word))) : catalog;
}

// Where a code appears among the included value sets. A miss in a truncated copy is not
// evidence that the code is outside the full value set, and the wording says so.
export function lookupCode(catalog, code, system = "") {
  const wanted = String(code ?? "").trim();
  const found = catalog.filter((item) => system ? item.codes.has(`${system}|${wanted}`) : item.plainCodes.has(wanted));
  const truncatedMisses = catalog.filter((item) => item.status === "truncated" && !found.includes(item)).map((item) => ({
    title: item.title, url: item.url, listed: item.listed, total: item.total,
    text: `${item.title}: not among the ${item.listed.toLocaleString("en-US")} codes this copy lists of ${item.total.toLocaleString("en-US")}; absence here does not show the code is outside the full value set.`,
  }));
  return {
    code: wanted,
    found: found.map((item) => ({ title: item.title, url: item.url, file: item.file })),
    summary: !wanted ? "" : found.length
      ? `${wanted} is listed in ${found.length} of the ${catalog.length} included value sets.`
      : `${wanted} is not listed in any of the ${catalog.length} included value sets.`,
    truncatedMisses,
  };
}

function countCsv(text) {
  const rows = String(text ?? "").split(/\r?\n/).filter(Boolean);
  const header = rows.shift()?.split(",").map((cell) => cell.replaceAll('"', "")) ?? [];
  const matchIndex = header.indexOf("match");
  if (matchIndex < 0) return null;
  const matches = rows.filter((row) => (row.match(/"((?:[^"]|"")*)"|[^,]+/g) ?? [])[matchIndex]?.replaceAll('"', "") === "yes").length;
  return { rows: rows.length, matches };
}

// Everything the panel shows, each value with its source.
export function buildConfigModel(paths, read) {
  const configText = read(CONFIG_FILE) ?? "";
  const config = parseJson(configText) ?? {};
  const knownFile = config.includedTerminology?.declaredIn ?? "";
  const knownText = read(knownFile) ?? "";
  const known = parseJson(knownText) ?? {};
  const terminologyName = config.includedTerminology?.terminology ?? "";
  const terminology = known.terminologies?.[terminologyName] ?? null;
  const folder = terminology?.path ?? "";

  // 1. Measurement period
  const measureFile = paths.filter((path) => /^src\/measure\/[^/]+\.json$/.test(path)).find((path) => parseJson(read(path) ?? "")?.resourceType === "Measure") ?? "";
  const measureText = read(measureFile) ?? "";
  const measure = parseJson(measureText) ?? {};
  const periods = new Map();
  let caseCount = 0;
  for (const path of paths.filter((item) => /^test\/cases\/[^/]+\/[^/]+\.json$/.test(item))) {
    const report = parseJson(read(path) ?? "");
    if (report?.resourceType !== "MeasureReport") continue;
    caseCount += 1;
    const key = `${report.period?.start ?? "(none)"}|${report.period?.end ?? "(none)"}`;
    periods.set(key, (periods.get(key) ?? 0) + 1);
  }
  const measurementPeriod = {
    rule: config.measurementPeriod?.source ?? "",
    ruleSource: at(CONFIG_FILE, configText, '"measurementPeriod"'),
    fallback: config.measurementPeriod?.fallback ?? null,
    fallbackNote: config.measurementPeriod?.fallbackNote ?? "",
    fallbackSource: at(CONFIG_FILE, configText, '"fallback"'),
    effective: measure.effectivePeriod ?? null,
    effectiveSource: at(measureFile, measureText, '"effectivePeriod"'),
    caseCount,
    casePeriods: [...periods].map(([key, count]) => { const [start, end] = key.split("|"); return { start, end, count }; }),
    casePeriodsSource: { file: "test/cases/*/MeasureReport-*.json", line: null },
  };

  // 2. Terminology, included
  const catalog = folder ? valueSetCatalog(paths, read, folder) : [];
  const readmeFile = `${folder}/README.md`;
  const readmeText = read(readmeFile) ?? "";
  const repoUrl = readmeText.match(/https:\/\/github\.com\/\S+/)?.[0] ?? "";
  const included = {
    terminology: terminologyName,
    folder,
    name: terminology?.name ?? "",
    nameSource: at(knownFile, knownText, keyValue("name", terminology?.name ?? "")),
    sourceUrl: repoUrl,
    commit: repoUrl.match(/\/(?:tree|blob)\/([0-9a-f]{7,40})/)?.[1] ?? "",
    sourceUrlSource: at(readmeFile, readmeText, repoUrl || /\0/),
    valueSetCount: catalog.length,
    truncated: catalog.filter((item) => item.status === "truncated").map(({ file, url, title, version, listed, total, totalSource }) => ({ file, url, title, version, listed, total, totalSource })),
    totalNotDeclared: catalog.filter((item) => item.status === "total not declared").length,
  };

  // 3. Terminology, not distributed: the KO's own dependency declaration
  const metadataText = read("metadata.json") ?? "";
  const metadata = parseJson(metadataText) ?? {};
  const element = (metadata["koio:hasKnowledge"] ?? []).find((item) => [item.implementedBy ?? []].flat().some((impl) => typeof impl?.["@id"] === "string" && impl["@id"].replace(/\/$/, "") === folder));
  const dependencyEntry = [element?.dependsOn ?? []].flat().find((item) => item && typeof item === "object") ?? null;
  const dependsOnOffset = element ? metadataText.indexOf('"dependsOn"', metadataText.indexOf(`"${element["@id"]}"`)) : -1;
  const dependency = dependencyEntry && {
    id: dependencyEntry["@id"] ?? "",
    title: dependencyEntry["dc:title"] ?? "",
    description: dependencyEntry["dc:description"] ?? "",
    name: dependencyEntry["schema:name"] ?? "",
    version: dependencyEntry["schema:version"] ?? "",
    access: { description: dependencyEntry["schema:conditionsOfAccess"]?.["schema:description"] ?? "", sources: [dependencyEntry["schema:conditionsOfAccess"]?.["dc:source"] ?? []].flat() },
    license: { description: dependencyEntry["schema:license"]?.["schema:description"] ?? "", sources: [dependencyEntry["schema:license"]?.["dc:source"] ?? []].flat() },
    parts: [dependencyEntry["schema:hasPart"] ?? []].flat().map((part) => ({ name: part?.["schema:name"] ?? "", description: part?.["schema:description"] ?? "", sha256: part?.["schema:sha256"] ?? "" })),
    element: element?.["@id"] ?? "",
    source: at("metadata.json", metadataText, '"dependsOn"', Math.max(0, dependsOnOffset)),
  };
  const notDistributed = {
    notice: config.notDistributedNotice?.text ?? "",
    noticeOrigin: config.notDistributedNotice?.source ?? "",
    noticeSource: at(CONFIG_FILE, configText, '"notDistributedNotice"'),
    dependency,
  };

  // 4. Known limitation
  const knownLimitation = {
    terminology: terminologyName,
    expected: terminology?.expected ?? null,
    expectedSource: at(knownFile, knownText, '"expected"'),
    truncatedDeclared: terminology?.truncated_value_sets ?? [],
    mismatches: (terminology?.known_mismatches ?? []).map((item) => ({ ...item, source: at(knownFile, knownText, keyValue("case_id", item.case_id)) })),
  };

  // 5. Engine and options
  const packageText = read("package.json") ?? "";
  const lockText = read("package-lock.json") ?? "";
  const enginePackage = config.engine?.package ?? "";
  const lock = parseJson(lockText);
  const engine = {
    package: enginePackage,
    version: parseJson(packageText)?.dependencies?.[enginePackage] ?? "",
    versionSource: at("package.json", packageText, keyValue(enginePackage, parseJson(packageText)?.dependencies?.[enginePackage] ?? "")),
    lockedVersion: lock?.packages?.[`node_modules/${enginePackage}`]?.version ?? "",
    lockedSource: at("package-lock.json", lockText, `"node_modules/${enginePackage}"`),
    call: config.engine?.call ?? "",
    reportType: config.calculation?.reportType ?? "",
    calculateSDEs: config.calculation?.calculateSDEs,
    calculationNote: config.calculation?.note ?? "",
    calculationSource: at(CONFIG_FILE, configText, '"calculation"'),
  };
  const knowledge = {
    measure: { url: measure.url ?? "", version: measure.version ?? "", file: measureFile, source: at(measureFile, measureText, keyValue("version", measure.version ?? "")) },
    libraries: paths.filter((path) => /^src\/library\/[^/]+\.json$/.test(path)).sort().map((file) => {
      const text = read(file) ?? "";
      const library = parseJson(text) ?? {};
      return library.resourceType === "Library" ? { name: library.name ?? file, url: library.url ?? "", version: library.version ?? "", file, source: at(file, text, keyValue("version", library.version ?? "")) } : null;
    }).filter(Boolean),
  };

  // 6. Results status
  const results = (config.recordedResults ?? []).map((item, index) => {
    const counts = countCsv(read(item.file) ?? "");
    return { ...item, matches: counts?.matches ?? null, rows: counts?.rows ?? null, source: at(CONFIG_FILE, configText, keyValue("file", item.file)), index };
  });

  return { configFile: CONFIG_FILE, measurementPeriod, included, catalog, notDistributed, knownLimitation, engine, knowledge, results };
}

export const sourceText = (source) => source?.file ? `${source.file}${source.line ? `:${source.line}` : ""}` : "not declared";

// Shared sentences, so both editions say exactly the same thing.
const n = (value) => typeof value === "number" ? value.toLocaleString("en-US") : "—";
export const periodText = (period) => period ? `${period.start ?? "—"} to ${period.end ?? "—"}` : "not declared";
export const casePeriodText = (model, item) => `${item.count} of ${model.measurementPeriod.caseCount} expected MeasureReports: ${item.start} to ${item.end}`;
export const valueSetCountText = (included) => `${included.valueSetCount} value sets in ${included.folder}/`;
export const truncatedText = (item) => `${item.title}: ${n(item.listed)} of ${n(item.total)} codes listed (declared expansion.total ${n(item.total)})`;
export const engineText = (engine) => `${engine.package} ${engine.version || "(version not declared)"}`;
export const sdeText = (engine) => engine.calculateSDEs === false ? "not computed (calculateSDEs: false)" : engine.calculateSDEs === true ? "computed (calculateSDEs: true)" : "not declared";
// A recorded result that is a table of test cases shows its match count; any other recorded file (such as the
// per-stay rule results, a JSON file) shows its label only.
export const resultText = (result) => (Number.isInteger(result.matches) && Number.isInteger(result.rows) ? `${result.label}: ${result.matches}/${result.rows}` : result.label);
export const caseText = (mismatch) => `Case ${mismatch.case_number} (${String(mismatch.case_id).slice(0, 8)}): ${mismatch.description}`;
export const countText = n;

// The one plain sentence at the top of the Value sets tab; the number is counted from the files.
export const terminologyTopText = (included) => {
  const cut = included.truncated.length;
  return `The lists of medical codes the rules check against; ${cut === 0 ? "none is" : `${cut} ${cut === 1 ? "is" : "are"}`} cut short.`;
};

// The short Settings summary: [label, text] rows, each left out when its values are not declared.
export function settingsSummary(model) {
  const { engine, measurementPeriod: mp, included, results } = model;
  const rows = [];
  if (engine.package) rows.push(["Engine", engineText(engine)]);
  if (mp.casePeriods.length) rows.push(["Year", `each test case's own period: ${mp.casePeriods.map((item) => `${item.start} to ${item.end} (${item.count} of ${mp.caseCount})`).join("; ")}`]);
  if (included.valueSetCount) rows.push(["Code lists", `${included.valueSetCount} included${/^CMS's\b/.test(included.name) ? ", CMS's copies" : ""}; ${included.truncated.length} cut short`]);
  const run = results.find((result) => result.terminology === included.terminology && Number.isInteger(result.matches) && Number.isInteger(result.rows));
  if (run) rows.push(["Result", `${run.matches} of ${run.rows} test cases match CMS's answer key`]);
  return rows;
}
