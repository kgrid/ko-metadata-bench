// Read-only explorer model for a knowledge object's FHIR test cases
// (test/cases/<case id>/<resource>.json). Pure: no DOM, no React. Both
// editions use this module; the standalone gets a synced copy
// (scripts/sync-fhir-case-explorer.mjs). Every value shown comes from the
// files as written: nothing is inferred or converted to another time zone. The
// plain summary at the top of a case (caseHeadline, caseFacts) only restates fields
// of the case's own resources; a code without a name in the file is named from the
// KO's included code lists, and labelled so ("in code list: …").

export const FHIR_DATA_LABELS = Object.freeze({
  button: "FHIR Data",
  dialogKicker: "FHIR Test Data",
  search: "Search test cases",
  caseList: "Test cases",
  tabSummary: "Encounters",
  tabResources: "Resources",
  tabDetail: "Resource detail",
  facts: "Facts read from the files",
  expected: "Expected test result (what CMS says the answer should be; not an input to the measure)",
  expectedNote: "This MeasureReport is kept out of the resource list: the measure is not given it.",
  datesNote: "Dates and times are shown exactly as written in the files.",
  unresolved: "not in this case's files",
  rawJson: "Raw JSON (as in the file)",
  outcome: "Expected outcome, per hospital stay (from the counts above)",
  recordsLine: "These are the records the rules read for this patient.",
  factsTitle: "What the records say",
  whyTitle: "Why it landed here",
  showRecords: "Show the records",
  showCounts: "Show the answer-key counts",
  descriptionLine: "CMS's description:",
});

// How a code without a name in the file is named in the case facts.
export const CODE_LIST_WORDS = Object.freeze({
  notInCodeLists: "not in the included code lists",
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
  const notMet = d - dx - n;
  const parts = [[n, "passed"], [dx, "set aside"], [notMet, "did not pass"]].filter(([count]) => count > 0);
  const text = ip === 1 ? parts[0][1] : `${ip} stays: ${parts.map(([count, word]) => `${count} ${word}`).join(", ")}`;
  return { stays: ip, met: n, leftOut: dx, notMet, text };
}

// The sentence at the top of a case, from the answer key's counts only, in the Story's words:
// "Test patient #114: 1 hospital stay. CMS's answer key says it did not pass."
/** @param {CaseListItem} item */
export function caseHeadline(item) {
  const outcome = item?.outcome;
  if (!outcome) return null;
  const who = `Test patient ${item.number === null || item.number === undefined ? "(no number)" : `#${item.number}`}`;
  if (outcome.stays === 0) return `${who}: no hospital stay that this measure counts, per CMS's answer key.`;
  return `${who}: ${outcome.stays} hospital stay${outcome.stays === 1 ? "" : "s"}. CMS's answer key says ${outcomeSaid(outcome)}.`;
}

// "it did not pass", "1 passed and 1 was set aside": what a set of per-stay counts says, in the Story's words.
function outcomeSaid(outcome) {
  if (outcome.stays === 0) return "no hospital stay counted";
  const parts = [[outcome.met, "passed"], [outcome.leftOut, "was set aside"], [outcome.notMet, "did not pass"]].filter(([count]) => count > 0);
  return outcome.stays === 1 ? `it ${parts[0][1]}` : parts.map(([count, word]) => `${count} ${word}`).join(parts.length === 2 ? " and " : ", ").replace(/, ([^,]*)$/, " and $1");
}

// "Why it landed here": per stay, which named parts of the KO's exclusion and numerator rules held it,
// as the engine reported them in the KO's own recorded run (src/cli/run_cms108.js --why). Nothing here is
// worked out by the Bench: the per-stay results are read from that file, the plain lines from the KO's
// library-roles.json, and a known difference from the KO's known-limitations file.
export const WHY_WORDS = Object.freeze({
  intro: "From running the rules on these records, with the code lists included here.",
  noStay: "No stay qualified for this measure in this run.",
  stay: "Stay",
  result: "Result:",
  setAsideBecause: "Set aside, because:",
  passedBecause: "Passed, because:",
  notSetAside: "Set aside? No: none of the {all} applied.",
  notPassed: "Passed? No: none of the {all} applied.",
  // The words that open the full list, in the sentences above.
  allReasons: "{n} reasons",
  allWays: "{n} ways to pass",
  agrees: "CMS's answer key agrees.",
  differs: "This run differs from CMS's answer key, which says {said}.",
  knownDifference: "Known difference, declared by this knowledge object:",
  footer: "The run says which rules held, not why the others didn't.",
});
const WHY_CONFIG = "src/cli/evaluation-config.json";

// Everything "Why it landed here" needs from the KO, or null when any of it is missing.
export function whyIndex(paths, read) {
  const present = new Set(paths);
  if (!present.has(WHY_CONFIG)) return null;
  const config = parseJson(read(WHY_CONFIG));
  const declaredIn = config?.includedTerminology?.declaredIn;
  const terminology = config?.includedTerminology?.terminology;
  if (!declaredIn || !terminology || !present.has(declaredIn)) return null;
  const knownText = read(declaredIn) ?? "";
  const known = parseJson(knownText)?.terminologies?.[terminology];
  let why = null, whyFile = null;
  for (const item of config.recordedResults ?? []) {
    if (item?.terminology !== terminology || !present.has(item.file) || !/\.json$/.test(item.file)) continue;
    const parsed = parseJson(read(item.file));
    if (parsed?.terminology === terminology && Array.isArray(parsed?.parts?.setAsideBy?.parts) && Array.isArray(parsed?.parts?.passedBy?.parts) && Array.isArray(parsed?.cases)) { why = parsed; whyFile = item.file; break; }
  }
  if (!why) return null;
  const rolesFile = paths.filter((path) => /(^|\/)library-roles\.json$/.test(path)).sort()[0];
  const roles = rolesFile ? parseJson(read(rolesFile)) : null;
  const plain = new Map([...(roles?.walkthrough?.exclusions ?? []), ...(roles?.numeratorPaths?.paths ?? [])]
    .filter((entry) => entry?.name && entry?.plain).map((entry) => [entry.name, { text: entry.plain, cite: entry.definedAt ?? null }]));
  const label = (name) => plain.get(name) ?? { text: name, cite: null };
  const lines = knownText.split("\n");
  const knownMisses = new Map((known?.known_mismatches ?? []).filter((item) => item?.case_id && item?.reason).map((item) => {
    const line = lines.findIndex((text) => text.includes(JSON.stringify(item.reason))) + 1;
    return [item.case_id, { reason: item.reason, source: line ? `${declaredIn}:${line}` : declaredIn }];
  }));
  return {
    file: whyFile,
    setAsideParts: why.parts.setAsideBy.parts.map((part) => part.name),
    passedParts: why.parts.passedBy.parts.map((part) => part.name),
    byCase: new Map(why.cases.map((entry) => [entry.case_id, entry.stays])),
    label,
    knownMisses,
  };
}

// The KO's recorded per-stay run for the Story's lists: whyIndex, plus each stay's dates from the case's own
// Encounter records (for patients with more than one stay; read only when asked). Null without a recorded run.
export function storyRun(paths, read) {
  const index = whyIndex(paths, read);
  if (!index) return null;
  const cache = new Map();
  const dates = (caseId) => {
    if (!cache.has(caseId)) {
      const stays = index.byCase.get(caseId);
      const loaded = Array.isArray(stays) && stays.length > 1 ? loadCase(paths, read, caseId) : null;
      cache.set(caseId, loaded ? new Map(stays.map((stay) => {
        const resource = loaded.resources.find((entry) => `${entry.type}/${entry.id}` === stay.stay)?.resource;
        return [stay.stay, { start: dayOf(resource?.period?.start), end: dayOf(resource?.period?.end) }];
      })) : null);
    }
    return cache.get(caseId);
  };
  return { ...index, dates };
}

const dayOf = (value) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null);

// "None of the 6 reasons applied": the sentence, split around the words that open the full list (the run's own
// parts, each with the KO's plain line and its CQL lines). The count and the list come from the same parts.
function whyNone(sentence, words, items) {
  const all = words.replace("{n}", String(items.length));
  const [before, after] = sentence.split("{all}");
  return { text: `${before}${all}${after}`, reasons: [], all: { before, label: all, after, items } };
}

// The section for one case, or null when the KO has no recorded per-stay run for it.
export function caseWhy(index, item, loaded) {
  if (!index || !item?.outcome) return null;
  const stays = index.byCase.get(item.id);
  if (!Array.isArray(stays)) return null;
  const tally = { stays: stays.length, met: 0, leftOut: 0, notMet: 0 };
  const blocks = [];
  for (const stay of stays) {
    const pop = stay.populations ?? {};
    const setAside = pop["denominator-exclusion"] === true, passed = pop.numerator === true;
    // A stay both set aside and passed has no single place; the KO's run refuses it, and so does this.
    if (setAside && passed) return null;
    if (pop["initial-population"] !== true || pop.denominator !== true) return null;
    if (setAside !== (stay.setAsideBy?.length > 0) || passed !== (stay.passedBy?.length > 0)) return null;
    const result = setAside ? "set aside" : passed ? "passed" : "did not pass";
    tally[setAside ? "leftOut" : passed ? "met" : "notMet"] += 1;
    const resource = loaded?.resources?.find((entry) => `${entry.type}/${entry.id}` === stay.stay)?.resource;
    const start = dayOf(resource?.period?.start), end = dayOf(resource?.period?.end);
    /** @type {{ text: string, reasons: { text: string, cite: string | null }[], all?: { before: string, label: string, after: string, items: { text: string, cite: string | null }[] } }[]} */
    const lines = setAside ? [{ text: WHY_WORDS.setAsideBecause, reasons: stay.setAsideBy.map(index.label) }]
      : passed ? [{ text: WHY_WORDS.passedBecause, reasons: stay.passedBy.map(index.label) }]
      : [whyNone(WHY_WORDS.notSetAside, WHY_WORDS.allReasons, index.setAsideParts.map(index.label)), whyNone(WHY_WORDS.notPassed, WHY_WORDS.allWays, index.passedParts.map(index.label))];
    blocks.push({ stay: stay.stay, heading: [WHY_WORDS.stay, start && end ? `${start} to ${end}` : start].filter(Boolean).join(" "), result: `${WHY_WORDS.result} ${result}.`, lines });
  }
  const agrees = tally.stays === item.outcome.stays && tally.met === item.outcome.met && tally.leftOut === item.outcome.leftOut;
  const known = agrees ? null : index.knownMisses.get(item.id) ?? null;
  return {
    intro: stays.length ? WHY_WORDS.intro : null,
    noStay: stays.length ? null : WHY_WORDS.noStay,
    stays: blocks,
    answerKey: agrees ? (stays.length ? WHY_WORDS.agrees : null) : WHY_WORDS.differs.replace("{said}", outcomeSaid(item.outcome)),
    known: known && { label: WHY_WORDS.knownDifference, text: known.reason, source: known.source },
    footer: stays.length ? WHY_WORDS.footer : null,
  };
}

// CMS case-title prefixes ("NUMERPass ...", as MADiE stores them) and the population each names.
// "DENXPass" is kept because one CMS108 case is titled that way.
const PREFIX_POPULATIONS = [["DENEX", "denominator-exclusion"], ["DENX", "denominator-exclusion"], ["NUMER", "numerator"], ["DEN", "denominator"], ["IP", "initial-population"]];
/** @param {string} title */
export function titlePrefix(title) {
  const match = /^(DENEX|DENX|NUMER|DEN|IP)(Pass|Fail)(?![A-Za-z])/.exec(String(title ?? ""));
  if (!match) return null;
  const code = PREFIX_POPULATIONS.find(([name]) => name === match[1])[1];
  return { prefix: match[1] + match[2], code, pass: match[2] === "Pass" };
}

// Cases whose title prefix does not agree with their own expected counts (Pass: that population counts 1 or
// more; Fail: it counts 0), or that have no known prefix. Empty when every title says what its case tests.
/** @param {CaseListItem[]} cases @returns {{ id: string, title: string, why: string }[]} */
export function prefixDisagreements(cases) {
  return cases.flatMap((item) => {
    const prefix = titlePrefix(item.title);
    if (!prefix) return [{ id: item.id, title: item.title, why: "no known prefix" }];
    const count = item.populations.find((population) => population.code === prefix.code)?.count;
    if (!Number.isInteger(count)) return [{ id: item.id, title: item.title, why: `no ${prefix.code} count` }];
    return (prefix.pass ? count >= 1 : count === 0) ? [] : [{ id: item.id, title: item.title, why: `${prefix.prefix} but ${prefix.code} counts ${count}` }];
  });
}

/** @param {CaseListItem} item */
export function caseLabel(item) {
  return `${item.number ?? "—"} · ${item.title || "(no title in README.txt)"}`;
}

// One line per case in the list: "114 · did not pass · NUMERFail INR30".
/** @param {CaseListItem} item */
export function caseListLine(item) {
  return [item.number ?? "—", item.outcome?.text ?? "no answer key", item.title || "(no title in README.txt)"].join(" · ");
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

// The KO's included code lists (evaluation-config.json includedTerminology, the folder its
// declaring file names): "system|code" -> the titles of the lists that hold the code.
/** @param {string[]} paths @param {(path: string) => string | undefined} read @returns {Map<string, string[]>} */
export function codeListIndex(paths, read) {
  const index = new Map();
  const configFile = "src/cli/evaluation-config.json";
  const config = paths.includes(configFile) ? parseJson(read(configFile)) : null;
  const name = config?.includedTerminology?.terminology, declaredIn = config?.includedTerminology?.declaredIn;
  if (typeof name !== "string" || typeof declaredIn !== "string" || !paths.includes(declaredIn)) return index;
  const folder = parseJson(read(declaredIn))?.terminologies?.[name]?.path;
  if (typeof folder !== "string" || !folder) return index;
  const prefix = `${folder.replace(/\/$/, "")}/`;
  for (const path of paths.filter((item) => item.startsWith(prefix) && item.endsWith(".json") && !item.slice(prefix.length).includes("/"))) {
    const valueSet = parseJson(read(path));
    if (valueSet?.resourceType !== "ValueSet") continue;
    const title = valueSet.title ?? valueSet.name ?? valueSet.url ?? path;
    const concepts = [...(valueSet.expansion?.contains ?? []), ...(valueSet.compose?.include ?? []).flatMap((include) => (include.concept ?? []).map((concept) => ({ system: include.system, code: concept.code })))];
    for (const concept of concepts) {
      if (typeof concept?.code !== "string") continue;
      const key = `${concept.system ?? ""}|${concept.code}`;
      if (!index.has(key)) index.set(key, []);
      if (!index.get(key).includes(title)) index.get(key).push(title);
    }
  }
  return index;
}

function parseJson(text) {
  try { return JSON.parse(String(text ?? "")); } catch { return null; }
}

const datePart = (value) => typeof value === "string" ? value.slice(0, 10) : "";
// A coded value, for a fact line: { lead, tail }. The lead names the included code lists that hold any of its
// codes; otherwise the file's own display (or text); otherwise "not in the included code lists". The tail holds
// the file's display (when a code list name led) and every code with its system; a code in none of the included
// lists says so there.
function conceptParts(concept, lists) {
  const codings = (concept?.coding ?? []).filter((coding) => typeof coding?.code === "string");
  const names = [], inLists = [], outside = [];
  let display = "";
  for (const coding of codings) {
    const found = lists?.get(`${coding.system ?? ""}|${coding.code}`) ?? [];
    for (const name of found) if (!names.includes(name)) names.push(name);
    (found.length ? inLists : outside).push(`${coding.code}${coding.system ? ` (${shortSystem(coding.system)})` : ""}`);
    if (!display && typeof coding.display === "string" && coding.display) display = coding.display;
  }
  if (!display && typeof concept?.text === "string") display = concept.text;
  const lead = names.length ? names.join("; ") : display || (codings.length ? CODE_LIST_WORDS.notInCodeLists : "");
  const tail = [
    names.length && display ? display : "",
    inLists.join(", "),
    outside.length ? (lead === CODE_LIST_WORDS.notInCodeLists ? outside.join(", ") : `${outside.join(", ")} ${CODE_LIST_WORDS.notInCodeLists}`) : "",
  ].filter(Boolean);
  return { lead, tail };
}
const firstConcept = (value) => Array.isArray(value) ? value[0] : value;
const withDate = (text, date) => [text, datePart(date)].filter(Boolean).join(", ");
// "INR, result 3, on 2026-11-01" (value and date only where the file has them).
const factLine = (lead, date, value = "") => [lead, value && `result ${value}`, datePart(date) && `on ${datePart(date)}`].filter(Boolean).join(", ");
const withReason = (text, reason) => reason ? `${text}; reason: ${reason}` : text;
// A unit written only as a curly-brace annotation ("{INR}") is a label, not a unit: it is not shown.
const unitText = (unit) => typeof unit === "string" && unit && !/^\{[^}]*\}$/.test(unit) ? ` ${unit}` : "";

// Whole years between a birth date and a date, both as written (YYYY-MM-DD).
export function ageOn(birthDate, date) {
  const a = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDate ?? ""), b = /^(\d{4})-(\d{2})-(\d{2})/.exec(date ?? "");
  if (!a || !b) return null;
  return +b[1] - +a[1] - (+b[2] < +a[2] || (+b[2] === +a[2] && +b[3] < +a[3]) ? 1 : 0);
}

// The plain facts at the top of a case, one per line, each naming the resources it was read from.
// A fact is listed only when its fields are in the files; nothing is classed as prevention here.
/** @param {LoadedCase} loaded @param {Map<string, string[]>} lists @returns {{ label: string, text: string, tail: string | null, sources: string[] }[]} */
export function caseFacts(loaded, lists = new Map()) {
  const facts = [];
  const add = (label, text, ...entries) => { if (text) facts.push({ label, text, tail: null, sources: entries.filter(Boolean).map(resourceKey) }); };
  // A fact read from codes: the line, and the codes in its tail.
  const coded = (label, concept, date, entry, { value = "", reason = null, more = [] } = {}) => {
    const main = conceptParts(concept, lists), because = reason ? conceptParts(reason, lists) : null;
    const text = withReason(factLine(main.lead, date, value), because?.lead);
    if (!text) return;
    const tail = [...main.tail, ...(because?.tail ?? []), ...more].filter(Boolean).join(" · ");
    facts.push({ label, text, tail: tail || null, sources: [entry].filter(Boolean).map(resourceKey) });
  };
  const of = (type) => loaded.resources.filter((entry) => entry.type === type);
  const patient = of("Patient")[0];
  const birthDate = typeof patient?.resource.birthDate === "string" ? patient.resource.birthDate : "";
  const byStart = (entry) => entry.resource.period?.start ?? "";
  const encounters = of("Encounter").sort((a, b) => byStart(a).localeCompare(byStart(b)));
  const stays = encounters.filter((entry) => entry.resource.class?.code === "IMP");
  const ages = stays.map((stay) => ({ stay, start: stay.resource.period?.start, age: ageOn(birthDate, stay.resource.period?.start) })).filter((item) => item.age !== null);
  const sameAge = ages.every((item) => item.age === ages[0].age);
  const ageText = sameAge ? `${ages[0]?.age} at admission on ${ages.map((item) => datePart(item.start)).join(" and ")}` : ages.map((item) => `${item.age} at admission on ${datePart(item.start)}`).join("; ");
  if (ages.length) add("Age at admission", `${ageText} (born ${birthDate})`, patient, ...ages.map((item) => item.stay));
  for (const stay of stays) {
    const { start, end } = stay.resource.period ?? {};
    const days = calendarDaysAsWritten(start, end);
    if (start) add("Hospital stay in the records", end ? `${datePart(start)} to ${datePart(end)}, ${days} calendar day${days === 1 ? "" : "s"}` : `from ${datePart(start)}`, stay);
  }
  for (const visit of encounters.filter((entry) => !stays.includes(entry))) {
    const kind = visit.resource.class?.display || visit.resource.class?.code || "";
    add("Other visit", withDate(kind, visit.resource.period?.start), visit);
  }
  // "Main diagnosis" only where the records say so: Encounter.diagnosis rank 1, or a Claim diagnosis of type principal.
  const main = new Set();
  for (const entry of encounters) for (const diagnosis of entry.resource.diagnosis ?? []) if (diagnosis?.rank === 1 && typeof diagnosis.condition?.reference === "string") main.add(diagnosis.condition.reference);
  for (const claim of of("Claim")) for (const diagnosis of claim.resource.diagnosis ?? []) {
    if (!(diagnosis?.type ?? []).some((type) => (type?.coding ?? []).some((coding) => coding?.code === "principal"))) continue;
    if (typeof diagnosis.diagnosisReference?.reference === "string") main.add(diagnosis.diagnosisReference.reference);
    else if (diagnosis.diagnosisCodeableConcept) coded("Main diagnosis", diagnosis.diagnosisCodeableConcept, null, claim);
  }
  for (const condition of of("Condition")) {
    const r = condition.resource;
    coded(main.has(resourceKey(condition)) ? "Main diagnosis" : "Diagnosis", r.code, r.onsetDateTime ?? r.onsetPeriod?.start ?? r.recordedDate, condition);
  }
  for (const procedure of of("Procedure")) {
    const r = procedure.resource;
    const label = r.status === "completed" ? "Procedure done" : r.status === "not-done" ? "Procedure not done" : `Procedure (${r.status ?? "no status"})`;
    coded(label, r.code, r.performedDateTime ?? r.performedPeriod?.start, procedure, { reason: firstConcept(r.statusReason) });
  }
  for (const given of of("MedicationAdministration")) {
    const r = given.resource;
    const label = r.status === "completed" ? "Medicine given" : r.status === "not-done" ? "Medicine not given" : `Medicine (${r.status ?? "no status"})`;
    coded(label, r.medicationCodeableConcept, r.effectiveDateTime ?? r.effectivePeriod?.start, given, { reason: firstConcept(r.statusReason) });
  }
  const doNotPerformReason = (r) => firstConcept(r.reasonCode) ?? (r.extension ?? []).find((item) => String(item?.url ?? "").endsWith("doNotPerformReason"))?.valueCodeableConcept ?? null;
  for (const order of of("MedicationRequest")) {
    const r = order.resource;
    coded(r.doNotPerform ? "Medicine ordered not to be given" : "Medicine ordered", r.medicationCodeableConcept, r.authoredOn, order, { reason: doNotPerformReason(r) });
  }
  for (const order of of("ServiceRequest")) {
    const r = order.resource;
    coded(r.doNotPerform ? "Ordered not to be done" : "Ordered", r.code, r.authoredOn, order, { reason: doNotPerformReason(r) });
  }
  for (const task of of("Task")) {
    const r = task.resource;
    const focus = typeof r.focus?.reference === "string" ? findResource(loaded, r.focus.reference) : null;
    // A task has no code of its own: its line names the request it is about; a coded reason keeps its codes in the tail.
    const because = r.statusReason ? conceptParts(r.statusReason, lists) : null;
    const text = withReason(withDate(focus ? `${focus.type}/${focus.id.slice(0, 8)}` : "", r.executionPeriod?.start), because?.lead);
    if (text) facts.push({ label: r.status === "rejected" ? "Request refused" : `Request (${r.status ?? "no status"})`, text, tail: because?.tail.join(" · ") || null, sources: [task, focus].filter(Boolean).map(resourceKey) });
  }
  for (const test of of("Observation")) {
    const r = test.resource;
    const coded_ = r.valueCodeableConcept ? conceptParts(r.valueCodeableConcept, lists) : null;
    const value = typeof r.valueQuantity?.value === "number" ? `${r.valueQuantity.value}${unitText(r.valueQuantity.unit)}` : coded_?.lead ?? "";
    coded("Test", r.code, r.effectiveDateTime ?? r.effectivePeriod?.start ?? r.issued, test, { value, more: coded_?.tail ?? [] });
  }
  return facts;
}
