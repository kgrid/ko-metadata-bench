// Read-only explorer model for a knowledge object's FHIR test cases
// (test/cases/<case id>/<resource>.json). Pure: no DOM, no React. Both
// editions use this module; the standalone gets a synced copy
// (scripts/sync-fhir-case-explorer.mjs). Every value shown comes from the
// files as written: nothing is inferred, converted to another time zone, or
// summarised into a clinical story.

export const FHIR_DATA_LABELS = Object.freeze({
  button: "FHIR Data",
  dialogKicker: "FHIR Test Data",
  search: "Search test cases",
  caseList: "Test cases",
  tabSummary: "Case summary",
  tabResources: "Resources",
  tabDetail: "Resource detail",
  description: "CMS test description (as written)",
  facts: "Facts read from the files",
  expected: "Expected test result (what CMS says the answer should be; not an input to the measure)",
  expectedNote: "This MeasureReport is kept out of the resource list: the measure is not given it.",
  datesNote: "Dates and times are shown exactly as written in the files.",
  unresolved: "not in this case's files",
  rawJson: "Raw JSON (as in the file)",
  outcome: "Expected outcome, per hospital stay (from the counts above)",
  legendTitle: "What the title prefixes mean",
  legendIntro: "A prefix names the population a case tests. \u201cPass\u201d means the case expects its stay to be counted in that population; \u201cFail\u201d means it expects it not to be. \u201cPass\u201d does not mean the care standard was met.",
  legendCheck: "Checked against every case's expected counts: each prefix agrees.",
  legendPrefix: "Prefix",
  legendPopulation: "Population it names",
  legendCases: "Cases",
  legendQuotes: "From the knowledge object",
});

export const POPULATION_LABELS = Object.freeze([
  ["initial-population", "Initial Population"],
  ["denominator", "Denominator"],
  ["denominator-exclusion", "Denominator Exclusions"],
  ["numerator", "Numerator"],
]);

/** @typedef {{ type: string, id: string, file: string, path: string, text: string, resource: any }} CaseResource */
/** @typedef {{ code: string, label: string, count: any }} PopulationCount */
/** @typedef {{ file: string, description: string, period: { start: string | null, end: string | null }, populations: PopulationCount[], text: string }} ExpectedResult */
/** @typedef {{ id: string, resources: CaseResource[], expected: ExpectedResult | null, extraExpectedReports: string[], problems: { file: string, message: string }[] }} LoadedCase */
/** @typedef {{ stays: number, met: number, leftOut: number, notMet: number, text: string }} ExpectedOutcome */
/** @typedef {{ id: string, number: number | null, title: string, description: string, resourceCount: number, populations: PopulationCount[], outcome: ExpectedOutcome | null }} CaseListItem */

const CASE_FILE = /^test\/cases\/([^/]+)\/([^/]+\.json)$/;
const TYPE_ORDER = ["Patient", "Encounter", "Condition", "Procedure", "MedicationAdministration", "MedicationRequest",
  "ServiceRequest", "Observation", "Task", "Claim", "Coverage", "Location", "Organization", "Practitioner"];
const DATE_TEXT = /^\d{4}(-\d{2}(-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?)?)?$/;

function parseResource(text) {
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) && typeof value.resourceType === "string" ? value : null;
  } catch {
    return null;
  }
}

// Case folders by path only: { caseId: [file names, sorted] }.
export function caseFolders(paths) {
  const folders = new Map();
  for (const path of paths) {
    const match = CASE_FILE.exec(path);
    if (!match) continue;
    if (!folders.has(match[1])) folders.set(match[1], []);
    folders.get(match[1]).push(match[2]);
  }
  for (const files of folders.values()) files.sort();
  return folders;
}

// True when at least one case folder holds a file that parses as a FHIR resource.
// Stops at the first one found, so it reads very little at page load.
export function hasFhirTestCases(paths, read) {
  for (const [id, files] of caseFolders(paths)) {
    for (const file of files) if (parseResource(read(`test/cases/${id}/${file}`) ?? "")) return true;
  }
  return false;
}

// MADiE's index: lines "Case # <n> - <uuid> = <title>". Entries without a folder are ignored by callers.
export function parseCaseIndex(text) {
  const index = new Map();
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const match = /^Case # (\d+) - ([0-9A-Za-z-]+) = (.*)$/.exec(line.trim());
    if (match) index.set(match[2], { number: Number(match[1]), title: match[3].trim() });
  }
  return index;
}

function testCaseDescription(report) {
  const extension = (report?.extension ?? []).find((item) => typeof item?.url === "string" && item.url.endsWith("cqfm-testCaseDescription"));
  return typeof extension?.valueMarkdown === "string" ? extension.valueMarkdown : "";
}

function populationCounts(report) {
  const counts = new Map();
  for (const population of report?.group?.[0]?.population ?? []) {
    const code = population?.code?.coding?.[0]?.code;
    if (typeof code === "string") counts.set(code, population.count);
  }
  return POPULATION_LABELS.map(([code, label]) => ({ code, label, count: counts.has(code) ? counts.get(code) : null }));
}

// One case: input resources (never the MeasureReport) and the expected result, kept apart.
/** @param {string[]} paths @param {(path: string) => string | undefined} read @param {string} caseId @returns {LoadedCase} */
export function loadCase(paths, read, caseId) {
  const files = caseFolders(paths).get(caseId) ?? [];
  const resources = [];
  const expectedReports = [];
  const problems = [];
  for (const file of files) {
    const path = `test/cases/${caseId}/${file}`;
    const text = read(path) ?? "";
    const resource = parseResource(text);
    if (!resource) { problems.push({ file, message: "not a FHIR resource" }); continue; }
    const entry = { type: resource.resourceType, id: typeof resource.id === "string" ? resource.id : "", file, path, text, resource };
    if (resource.resourceType === "MeasureReport") expectedReports.push(entry);
    else resources.push(entry);
  }
  const report = expectedReports[0] ?? null;
  return {
    id: caseId,
    resources,
    expected: report && {
      file: report.file,
      description: testCaseDescription(report.resource),
      period: { start: report.resource.period?.start ?? null, end: report.resource.period?.end ?? null },
      populations: populationCounts(report.resource),
      text: report.text,
    },
    extraExpectedReports: expectedReports.slice(1).map((entry) => entry.file),
    problems,
  };
}

// The case list for the selector, ordered by MADiE case number, then by folder id.
/** @param {string[]} paths @param {(path: string) => string | undefined} read @param {string} indexText @returns {CaseListItem[]} */
export function listCases(paths, read, indexText) {
  const index = parseCaseIndex(indexText);
  const cases = [];
  for (const id of caseFolders(paths).keys()) {
    const loaded = loadCase(paths, read, id);
    if (!loaded.resources.length && !loaded.expected) continue;
    const entry = index.get(id);
    const populations = loaded.expected?.populations ?? [];
    cases.push({ id, number: entry?.number ?? null, title: entry?.title ?? "", description: loaded.expected?.description ?? "", resourceCount: loaded.resources.length, populations, outcome: expectedOutcome(populations) });
  }
  return cases.sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity) || a.id.localeCompare(b.id));
}

// The expected outcome in plain words, computed only from the expected MeasureReport's counts.
// CMS108 counts hospital stays (cqfm-populationBasis Encounter), so a case can hold more than one.
// Initial Population 0: "not in the measure". Otherwise "N stay(s): x met, y left out, z not met"
// with x = Numerator, y = Denominator Exclusions, z = Denominator - Denominator Exclusions - Numerator.
// Returns null when a count is missing or the counts do not fit that reading (nothing is guessed).
/** @param {PopulationCount[]} populations @returns {ExpectedOutcome | null} */
export function expectedOutcome(populations) {
  const count = (code) => populations.find((population) => population.code === code)?.count;
  const ip = count("initial-population"), d = count("denominator"), dx = count("denominator-exclusion"), n = count("numerator");
  if (![ip, d, dx, n].every((value) => Number.isInteger(value) && value >= 0)) return null;
  if (ip === 0) return d === 0 && dx === 0 && n === 0 ? { stays: 0, met: 0, leftOut: 0, notMet: 0, text: "not in the measure" } : null;
  if (d !== ip || dx + n > d) return null;
  return { stays: ip, met: n, leftOut: dx, notMet: d - dx - n, text: `${ip} stay${ip === 1 ? "" : "s"}: ${n} met, ${dx} left out, ${d - dx - n} not met` };
}

// CMS case-title prefixes ("NUMERPass ...", as MADiE stores them) and the population each names.
// "DENXPass" is kept because one CMS108 case is titled that way.
const PREFIX_POPULATIONS = [["DENEX", "denominator-exclusion"], ["DENX", "denominator-exclusion"], ["NUMER", "numerator"], ["DEN", "denominator"], ["IP", "initial-population"]];
export const PREFIX_NOTEBOOK = "auxiliary/experiments/05-test-case-coverage/NOTEBOOK.md";
/** @param {string} title */
export function titlePrefix(title) {
  const match = /^(DENEX|DENX|NUMER|DEN|IP)(Pass|Fail)(?![A-Za-z])/.exec(String(title ?? ""));
  if (!match) return null;
  const code = PREFIX_POPULATIONS.find(([name]) => name === match[1])[1];
  return { prefix: match[1] + match[2], code, pass: match[2] === "Pass" };
}

// The prefix legend, or null. It is shown only when every case has a known prefix that agrees
// with its own expected counts (Pass: that population counts 1 or more; Fail: it counts 0), and
// the knowledge object's own explanation can be quoted from its file, line by line.
/** @param {CaseListItem[]} cases @param {string | undefined} notebookText */
export function prefixLegend(cases, notebookText) {
  if (!cases.length || typeof notebookText !== "string") return null;
  const lines = notebookText.split("\n");
  const quote = (test, pick) => { const index = lines.findIndex(test); return index < 0 ? null : { text: pick(lines[index]), cite: `${PREFIX_NOTEBOOK}:${index + 1}` }; };
  const series = quote((line) => line.includes("which says which population a case is about"), (line) => line.slice(line.indexOf("CMS's files only give the series")).trim());
  const inOut = quote((line) => line.startsWith("\"In\" means the case expects the stay to be counted in that population"), (line) => line.trim());
  if (!series || !series.text.startsWith("CMS's files") || !inOut) return null;
  /** @type {Map<string, { prefix: string, code: string, label: string, pass: boolean, cases: number }>} */
  const rows = new Map();
  for (const item of cases) {
    const prefix = titlePrefix(item.title);
    const count = item.populations.find((population) => population.code === prefix?.code)?.count;
    if (!prefix || !Number.isInteger(count) || (prefix.pass ? count < 1 : count !== 0)) return null;
    const row = rows.get(prefix.prefix) ?? { prefix: prefix.prefix, code: prefix.code, label: POPULATION_LABELS.find(([code]) => code === prefix.code)[1], pass: prefix.pass, cases: 0 };
    row.cases += 1;
    rows.set(prefix.prefix, row);
  }
  const order = (row) => POPULATION_LABELS.findIndex(([code]) => code === row.code) * 2 + (row.pass ? 0 : 1);
  return { rows: [...rows.values()].sort((a, b) => order(a) - order(b) || a.prefix.localeCompare(b.prefix)), quotes: [series, inOut] };
}

/** @param {CaseListItem} item */
export function caseLabel(item) {
  return `${item.number ?? "—"} · ${item.title || "(no title in README.txt)"}`;
}

/** @template {CaseListItem} T @param {T[]} cases @param {string} query @returns {T[]} */
export function filterCases(cases, query) {
  const words = String(query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return cases;
  return cases.filter((item) => {
    const haystack = `${item.number ?? ""} ${item.title} ${item.id} ${item.description}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

// Whole calendar days between the dates as written (YYYY-MM-DD prefixes); no time-zone conversion.
export function calendarDaysAsWritten(start, end) {
  const a = /^(\d{4})-(\d{2})-(\d{2})/.exec(start ?? ""), b = /^(\d{4})-(\d{2})-(\d{2})/.exec(end ?? "");
  if (!a || !b) return null;
  return (Date.UTC(+b[1], +b[2] - 1, +b[3]) - Date.UTC(+a[1], +a[2] - 1, +a[3])) / 86_400_000;
}

const codingText = (coding) => typeof coding?.display === "string" && coding.display
  ? `${coding.display} · ${coding.code ?? ""}`.replace(/ · $/, "")
  : typeof coding?.code === "string" ? `${coding.code}${coding.system ? ` (${shortSystem(coding.system)})` : ""}` : "";
const conceptText = (concept) => (concept?.coding ?? []).map(codingText).filter(Boolean).join("; ") || (typeof concept?.text === "string" ? concept.text : "");

export function typeOrder(type) {
  const index = TYPE_ORDER.indexOf(type);
  return index < 0 ? TYPE_ORDER.length : index;
}

/** @param {LoadedCase} loaded */
export function caseSummary(loaded) {
  const patient = loaded.resources.find((entry) => entry.type === "Patient")?.resource;
  const encounters = loaded.resources.filter((entry) => entry.type === "Encounter").map(({ id, resource }) => ({
    id,
    type: (resource.type ?? []).map(conceptText).filter(Boolean).join("; "),
    class: codingText(resource.class),
    status: typeof resource.status === "string" ? resource.status : "",
    start: resource.period?.start ?? "",
    end: resource.period?.end ?? "",
    days: calendarDaysAsWritten(resource.period?.start, resource.period?.end),
  }));
  const counts = new Map();
  for (const entry of loaded.resources) counts.set(entry.type, (counts.get(entry.type) ?? 0) + 1);
  return {
    birthDate: typeof patient?.birthDate === "string" ? patient.birthDate : "",
    encounters,
    typeCounts: [...counts].sort((a, b) => typeOrder(a[0]) - typeOrder(b[0]) || a[0].localeCompare(b[0])),
  };
}

// Resources grouped by type, in a stable reading order.
/** @param {LoadedCase} loaded */
export function resourceInventory(loaded) {
  /** @type {Map<string, CaseResource[]>} */
  const groups = new Map();
  for (const entry of loaded.resources) {
    if (!groups.has(entry.type)) groups.set(entry.type, []);
    groups.get(entry.type).push(entry);
  }
  return [...groups].sort((a, b) => typeOrder(a[0]) - typeOrder(b[0]) || a[0].localeCompare(b[0]))
    .map(([type, entries]) => ({ type, entries: entries.map((entry) => ({ key: resourceKey(entry), id: entry.id, file: entry.file, headline: resourceHeadline(entry.resource) })) }));
}

/** @param {{ type: string, id: string }} entry */
export const resourceKey = (entry) => `${entry.type}/${entry.id}`;

// A one-line label from the resource's own fields: its first code outside extensions and
// identifiers, and its status. A Patient has no code, so it shows gender and birth date.
export function resourceHeadline(resource) {
  if (resource.resourceType === "Patient") {
    return [resource.gender, resource.birthDate ? `born ${resource.birthDate}` : ""].filter((value) => typeof value === "string" && value).join(" · ");
  }
  const first = readableFields(resource).codes.find((item) => !/^(extension|modifierExtension|identifier)\b/.test(item.path));
  return [first ? (first.display || first.code) : "", typeof resource.status === "string" ? resource.status : ""].filter(Boolean).join(" · ");
}

// "extension[0].valueDateTime" -> "extension (qicore-recorded).valueDateTime", using the extension's own url.
function readablePath(resource, path) {
  return path.replace(/^(extension|modifierExtension)\[(\d+)\]/, (whole, field, index) => {
    const url = resource?.[field]?.[Number(index)]?.url;
    return typeof url === "string" ? `${field} (${url.split("/").at(-1)})` : whole;
  });
}

function walk(value, path, visit) {
  if (Array.isArray(value)) value.forEach((item, index) => walk(item, `${path}[${index}]`, visit));
  else if (value && typeof value === "object") {
    visit(value, path);
    for (const [name, child] of Object.entries(value)) walk(child, path ? `${path}.${name}` : name, visit);
  } else visit(value, path);
}

const shortSystem = (system) => {
  if (typeof system !== "string") return "";
  const known = [["snomed.info/sct", "SNOMED CT"], ["loinc.org", "LOINC"], ["rxnorm", "RxNorm"], ["Medicare/Coding/ICD10", "ICD-10-PCS"], ["icd-10-cm", "ICD-10-CM"], ["ICD10", "ICD-10"], ["cpt", "CPT"], ["hcpcs", "HCPCS"]];
  const match = known.find(([needle]) => system.toLowerCase().includes(needle.toLowerCase()));
  return match ? match[1] : system;
};

// Codes, status and dates exactly as written. Skips meta (server bookkeeping) and
// Quantity-like objects (a numeric value with a unit code).
export function readableFields(resource) {
  const codes = [], dates = [];
  walk(resource, "", (value, path) => {
    if (path === "meta" || path.startsWith("meta.") || path === "text" || path.startsWith("text.")) return;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      if (typeof value.code === "string" && typeof value.system === "string" && typeof value.value !== "number") {
        codes.push({ path: readablePath(resource, path.replace(/\.coding\[\d+\]$/, "")), system: shortSystem(value.system), systemUri: value.system, code: value.code, display: typeof value.display === "string" ? value.display : "" });
      }
    } else if (typeof value === "string" && DATE_TEXT.test(value) && /\d{4}-\d{2}/.test(value)) {
      dates.push({ path: readablePath(resource, path), value });
    }
  });
  return {
    status: typeof resource?.status === "string" ? resource.status : "",
    intent: typeof resource?.intent === "string" ? resource.intent : "",
    codes,
    dates,
  };
}

// References inside a resource, resolved against the resources of the same case.
/** @param {LoadedCase} loaded @param {CaseResource} entry */
export function resourceReferences(loaded, entry) {
  const known = new Set(loaded.resources.map(resourceKey));
  const references = [];
  walk(entry.resource, "", (value, path) => {
    if (!value || typeof value !== "object" || Array.isArray(value) || typeof value.reference !== "string") return;
    const reference = value.reference;
    const match = /^([A-Za-z]+)\/([^/]+)$/.exec(reference);
    const target = match ? `${match[1]}/${match[2]}` : null;
    references.push({ path, reference, display: typeof value.display === "string" ? value.display : "", target: target && known.has(target) ? target : null, kind: reference.startsWith("#") ? "contained" : match ? "relative" : "other" });
  });
  return references;
}

/** @param {LoadedCase} loaded @param {string} key @returns {CaseResource | null} */
export function findResource(loaded, key) {
  return loaded.resources.find((entry) => resourceKey(entry) === key) ?? null;
}
