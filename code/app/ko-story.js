// "Start here" story for a measure knowledge object: the whole measure as one row of steps, from the
// test patients to the rate, in plain words. Every number is computed from the KO's own files when the
// view opens; nothing is typed in. A part whose source is missing is not shown.
//   - Test patients, stays and the rate: the expected MeasureReports in test/cases/<id>/ (sum of
//     group[0].population[].count; the measure counts hospital stays, so one patient can add 2).
//   - Rule files: Library resources in src/library/, the main one being the library the Measure names.
//   - Kinds of exclusion: walkthrough.exclusions in the KO's library-roles.json.
//   - Our run: the recordedResults entry in src/cli/evaluation-config.json for the included terminology.
// Words that only fit one measure (the question, "got it") come from MEASURE_WORDING, keyed by the
// Measure resource's name; any other measure gets the generic words.
// Pure: no DOM, no React. The standalone edition gets a synced copy (scripts/sync-ko-story.mjs),
// so this file imports nothing.

export const STORY_LABELS = Object.freeze({
  button: "Start here",
  dialogKicker: "Story",
  close: "Close story",
  steps: "From test patients to the rate",
  openCases: "Open the test patients",
  openRules: "Open the rules",
});

export const MEASURE_WORDING = Object.freeze({
  CMS108FHIRVTEProphylaxis: Object.freeze({
    question: "Of hospital patients who needed blood-clot prevention, how many got it?",
    needed: "needed prevention",
    met: "got it",
    metNote: "or a documented reason it wasn't needed or given",
  }),
});
export const GENERIC_WORDING = Object.freeze({ question: null, needed: "needed it", met: "met", metNote: null });

const CASE_FILE = /^test\/cases\/([^/]+)\/([^/]+\.json)$/;
const POPULATIONS = ["initial-population", "denominator", "denominator-exclusion", "numerator"];
const CONFIG_FILE = "src/cli/evaluation-config.json";
const MINUS = "−";

function parseJson(text) {
  try { return JSON.parse(text); } catch { return null; }
}

const isCount = (value) => Number.isInteger(value) && value >= 0;
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

// The expected MeasureReport of each case folder (the first one when a folder holds more).
function expectedReports(paths, read) {
  const folders = new Map();
  for (const path of [...paths].sort()) {
    const match = CASE_FILE.exec(path);
    if (!match || folders.has(match[1])) continue;
    const report = parseJson(read(path) ?? "");
    if (report?.resourceType === "MeasureReport") folders.set(match[1], report);
  }
  return folders;
}

// The four population counts of one report, or null when any is missing or not a whole number.
export function reportCounts(report) {
  const counts = {};
  for (const population of report?.group?.[0]?.population ?? []) {
    const code = population?.code?.coding?.[0]?.code;
    if (POPULATIONS.includes(code)) counts[code] = population.count;
  }
  return POPULATIONS.every((code) => isCount(counts[code])) ? counts : null;
}

// The story appears only for a KO whose test cases hold expected MeasureReports.
export function hasStory(paths, read) {
  return expectedReports(paths, read).size > 0;
}

// Totals across all cases, and how many cases are outside the measure or hold more than one stay.
// Null when any case's counts are missing, so nothing is guessed.
export function sumExpected(reports) {
  const totals = Object.fromEntries(POPULATIONS.map((code) => [code, 0]));
  let outside = 0, multiStay = 0, maxStays = 0;
  for (const report of reports) {
    const counts = reportCounts(report);
    if (!counts) return null;
    for (const code of POPULATIONS) totals[code] += counts[code];
    const stays = counts["initial-population"];
    if (stays === 0) outside += 1;
    if (stays > 1) multiStay += 1;
    maxStays = Math.max(maxStays, stays);
  }
  return { totals, outside, multiStay, maxStays };
}

// A CSV reader that understands quoted cells, doubled quotes and line breaks inside quotes.
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  const source = String(text ?? "");
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') { cell += '"'; index += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(cell); cell = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  const [header = [], ...body] = rows.filter((cells) => cells.some((value) => value !== ""));
  return body.map((cells) => Object.fromEntries(header.map((name, index) => [name, cells[index] ?? ""])));
}

function measureResource(paths, read) {
  return paths.filter((path) => /^src\/measure\/[^/]+\.json$/.test(path)).map((path) => parseJson(read(path) ?? "")).find((item) => item?.resourceType === "Measure") ?? null;
}

function ruleFiles(measure, paths, read) {
  const libraries = paths.filter((path) => /^src\/library\/[^/]+\.json$/.test(path)).map((path) => parseJson(read(path) ?? "")).filter((item) => item?.resourceType === "Library");
  if (!measure || !libraries.length) return null;
  const named = new Set([measure.library ?? []].flat().filter((url) => typeof url === "string").map((url) => url.split("|")[0]));
  const main = libraries.filter((library) => named.has(library.url)).length;
  if (!main) return null;
  return { libraries: libraries.length, main, helpers: libraries.length - main };
}

function exclusionKinds(paths, read) {
  for (const path of paths.filter((item) => /(^|\/)library-roles\.json$/.test(item)).sort()) {
    const exclusions = parseJson(read(path) ?? "")?.walkthrough?.exclusions;
    if (Array.isArray(exclusions) && exclusions.length) return exclusions.length;
  }
  return null;
}

// Our recorded run with the included terminology: how many test cases match CMS's answer.
function recordedRun(paths, read) {
  const config = parseJson(read(CONFIG_FILE) ?? "");
  const included = config?.includedTerminology?.terminology;
  if (!config || typeof included !== "string" || !included) return null;
  const entry = (Array.isArray(config.recordedResults) ? config.recordedResults : []).find((item) => item?.terminology === included);
  if (!entry || typeof entry.file !== "string" || !paths.includes(entry.file)) return null;
  const rows = parseCsv(read(entry.file) ?? "");
  if (!rows.length || !rows.every((row) => row.match === "yes" || row.match === "no")) return null;
  return { rows: rows.length, matches: rows.filter((row) => row.match === "yes").length };
}

// Everything the story shows, as numbers. Null when the KO has no expected MeasureReports.
export function buildStoryModel(paths, read) {
  const reports = expectedReports(paths, read);
  if (!reports.size) return null;
  const sums = sumExpected([...reports.values()]);
  const totals = sums?.totals;
  const needed = totals ? totals.denominator - totals["denominator-exclusion"] : 0;
  // The row reads "stays → minus excused → needed", which only holds when every stay is in the denominator.
  const fraction = totals && totals["initial-population"] === totals.denominator && needed > 0 && totals.numerator <= needed ? {
    stays: totals.denominator,
    excused: totals["denominator-exclusion"],
    needed,
    met: totals.numerator,
    rate: totals.numerator / needed,
  } : null;
  const measure = measureResource(paths, read);
  const wording = (typeof measure?.name === "string" && Object.hasOwn(MEASURE_WORDING, measure.name)) ? MEASURE_WORDING[measure.name] : GENERIC_WORDING;
  return {
    cases: reports.size,
    outside: sums ? sums.outside : null,
    multiStay: sums ? { count: sums.multiStay, allTwo: sums.maxStays <= 2 } : null,
    fraction,
    rules: ruleFiles(measure, paths, read),
    exclusionKinds: exclusionKinds(paths, read),
    run: recordedRun(paths, read),
    wording,
  };
}

export const wholePercent = (rate) => `${Math.round(rate * 100)}%`;

// The note under the test patients: who is outside the measure and who has more than one stay.
export function casesNote(model) {
  const parts = [];
  if (model.outside) parts.push(model.outside === 1 ? "1 isn't in the measure" : `${model.outside} aren't in the measure`);
  if (model.multiStay?.count) {
    const { count, allTwo } = model.multiStay;
    parts.push(allTwo ? (count === 1 ? "1 has two stays" : `${count} have two stays`) : (count === 1 ? "1 has more than one stay" : `${count} have more than one stay`));
  }
  return parts.length ? parts.join("; ") : null;
}

// The words, built only from the model. A step's `open` names the view it opens (cases, exclusions, rules).
export function storyText(model) {
  if (!model) return null;
  const { fraction, rules, exclusionKinds: kinds, run, wording } = model;
  const openExclusions = kinds ? `Open the ${kinds} exclusions` : "Open the exclusions";
  const steps = [{ key: "cases", number: String(model.cases), label: model.cases === 1 ? "test patient" : "test patients", note: casesNote(model), open: "cases", openLabel: STORY_LABELS.openCases }];
  if (fraction) {
    steps.push(
      { key: "stays", number: String(fraction.stays), label: fraction.stays === 1 ? "hospital stay" : "hospital stays", note: null, open: null, openLabel: null },
      { key: "excused", number: `${MINUS} ${fraction.excused}`, name: `${fraction.excused} excused`, label: "excused", note: null, open: "exclusions", openLabel: openExclusions },
      { key: "needed", number: String(fraction.needed), label: wording.needed, note: null, open: "rules", openLabel: STORY_LABELS.openRules },
      { key: "met", number: String(fraction.met), label: wording.met, note: wording.metNote, open: "rules", openLabel: STORY_LABELS.openRules },
      { key: "rate", number: `= ${wholePercent(fraction.rate)}`, label: "", note: `${fraction.met} of ${fraction.needed}`, open: null, openLabel: null },
    );
  }
  for (const step of steps) step.name ??= step.label ? `${step.number} ${step.label}` : step.number;
  const differ = run ? run.rows - run.matches : 0;
  return {
    question: wording.question,
    steps,
    rules: rules && `The rules (${plural(rules.main, "measure file", "measure files")} + ${plural(rules.helpers, "shared helper", "shared helpers")} + code lists) decide where each stay lands.`,
    run: run && {
      text: differ ? `We ran the rules ourselves: same answer for ${run.matches} of ${run.rows} patients.` : `We ran the rules ourselves: same answer for all ${run.rows} patients.`,
      link: differ === 0 ? null : differ === 1 ? "Why one differs" : `Why ${differ} differ`,
    },
    caution: fraction && `These are test patients, so ${wholePercent(fraction.rate)} says nothing about real care.`,
  };
}
