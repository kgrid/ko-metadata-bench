// "Start here" story for a measure knowledge object: the whole measure as one row of steps, from the
// hospital stays to the rate, in plain words. Every number is computed from the KO's own files when the
// view opens; nothing is typed in. A part whose source is missing is not shown.
//   - Stays, set-aside stays, passes and the rate: the expected MeasureReports in test/cases/<id>/ (sum of
//     group[0].population[].count; the measure counts hospital stays, so one patient can add 2).
//   - The lists behind 7, 28, 77 and 33: the same reports, per stay, with each case's number and title from
//     test/cases/README.txt and its CMS test description from the report (as FHIR DATA shows it).
//   - Rule files: Library resources in src/library/, the main one being the library the Measure names.
//   - Kinds of set-aside: walkthrough.exclusions in the KO's library-roles.json.
//   - Our run: the recordedResults entry in src/cli/evaluation-config.json for the included terminology.
//   - The rationale: the Measure resource's own rationale, and the line it sits on in the file.
// Words that only fit one measure come from MEASURE_WORDING, keyed by the Measure resource's name; any
// other measure gets the generic words.
// Pure: no DOM, no React. The standalone edition gets a synced copy (scripts/sync-ko-story.mjs),
// so this file imports nothing.

export const STORY_LABELS = Object.freeze({
  button: "Start here",
  dialogKicker: "Story",
  close: "Close story",
  steps: "From hospital stays to the rate",
  openCases: "Open the test patients",
  openList: "Open the list",
  listKicker: "Test patients",
  closeList: "Close the list",
  listRows: "Test patients in this group",
  legend: "A test name's first part says what it tests: IP = in the measure, DENEX = set aside, NUMER = passed. Pass/Fail says whether the case should land there. So DENEXFail means 'not set aside'.",
  // Once a list is grouped by test name, the group headings carry the meaning and the legend is one line.
  legendShort: "Test names: IP = in the measure, DENEX = set aside, NUMER = passed; Pass or Fail = whether the case should land there.",
  otherTests: "Other tests",
  result: "Result:",
  openInFhirData: "Open in FHIR DATA",
  rationaleKicker: "Measure rationale",
  closeRationale: "Close the rationale",
  howToRead: "How to read this picture:",
  moreAbout: "More about this",
  // Clickable numbers say so; the spoken names stay "28 set aside. Open the list".
  seeWho: "see who ›",
  seeWhoInline: "(see who)",
  backToStory: "← Back to Story",
  backTo: "← Back to",
  // The result bar: the set-aside block's spoken name says it is not checked; the fraction's numbers say which line they sit on.
  notChecked: "not checked",
  aboveLine: "above the line",
  belowLine: "below the line",
  resultBar: "Where the stays land",
});

export const MEASURE_WORDING = Object.freeze({
  CMS108FHIRVTEProphylaxis: Object.freeze({
    context: "Blood clots in the leg veins, which can travel to the lungs, are a known risk of being in hospital. Medicine, or devices that squeeze the legs, can lower that risk.",
    contextSource: "From the measure's own rationale",
    // The card: the KO's own name as its title, this grey line under it, then the card line. The KO's dialogs
    // carry the plain title, with the grey line below it ({name} is the KO's own name).
    cardSubtitle: "CMS108",
    cardLine: "How hospitals are checked on preventing blood clots during a hospital stay.",
    dialogTitle: "Blood-clot prevention in hospital",
    dialogSubtitle: "CMS108 · {name}",
    // The Story's first view ends with this line; everything else sits under "More about this".
    firstLine: "Test patients, not real care. Click any number to see who's in it.",
    question: "For adult hospital stays, was clot prevention given by the day after admission, or did the chart record why not?",
    unitLine: "We count hospital stays, not people.",
    windowLine: "For stays where general, spinal or epidural anesthesia ends the day after admission, that day and the next also count.",
    stays: "hospital stays",
    excused: "set aside",
    checked: "stays checked",
    met: "passed",
    notMet: "did not pass",
    excusedNote: "stay under 2 calendar days, early intensive care, comfort care only, main diagnosis of stroke or a mental health condition, certain surgeries",
    metNote: "prevention given in time, or a recorded reason why not",
    metReasons: "Recorded reasons that also pass: low clot risk, already on certain strong hospital blood thinners, blood already thin on testing, a medical reason against both medicine and leg devices, or the patient said no.",
    answerKey: "CMS's answer key, on test patients",
    // The Story's lists: one line above the rows, and a row's note when its title spells the test-name prefix another way.
    descriptionsNote: "Descriptions are CMS's own words.",
    titleSpelling: "CMS's title spells it {prefix}.",
    // The card's result sentence ({patients}, {met}, {checked}, {rate} are computed).
    resultLine: "On CMS's {patients} test patients: {met} of {checked} checked stays passed ({rate}).",
    footer: "These test patients come with the measure, built to check its rules.",
    outcomeNote: "The measure checks whether prevention was given, not whether anyone got a clot.",
    // Shown above the KO's own OVERVIEW and LOGIC images; not part of the images.
    overviewCaption: "One picture of the whole measure: which hospital stays count, what makes a stay pass, and what sets a stay aside.",
    overviewHowTo: "Read top to bottom. The four boxes are the ways a stay passes; any one is enough. The grey chips are the reasons a stay is set aside.",
    logicCaption: "The same rules as a flowchart, following one test patient (case 66) through them.",
    logicHowTo: "Start at question 1 and follow the arrows. Questions 3 to 5 are drawn in order, but the rules check them all at once: any one yes is a pass. The bar at the bottom shows which days count as on time.",
  }),
});
export const GENERIC_WORDING = Object.freeze({
  context: null, contextSource: null, cardSubtitle: null, cardLine: null, dialogTitle: null, dialogSubtitle: null, firstLine: null, question: null, unitLine: null, windowLine: null,
  stays: "counted", excused: "set aside", checked: "checked", met: "passed", notMet: "did not pass",
  excusedNote: null, metNote: null, metReasons: null, answerKey: "The answer key, on test patients", descriptionsNote: "Descriptions are the test cases' own words.", titleSpelling: "The title spells it {prefix}.", resultLine: "On {patients} test patients: {met} of {checked} checked passed ({rate}).", footer: null, outcomeNote: null,
  overviewCaption: null, overviewHowTo: null, logicCaption: null, logicHowTo: null,
});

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

function measureFile(paths, read) {
  for (const path of paths.filter((item) => /^src\/measure\/[^/]+\.json$/.test(item)).sort()) {
    const text = read(path) ?? "";
    const measure = parseJson(text);
    if (measure?.resourceType === "Measure") return { path, text, measure };
  }
  return null;
}

// The Measure's own rationale, and the line of the file it is written on.
function rationale(file) {
  const text = file?.measure?.rationale;
  if (typeof text !== "string" || !text.trim()) return null;
  const index = file.text.split(/\r?\n/).findIndex((line) => /^\s*"rationale"\s*:/.test(line));
  return { text, file: file.path, line: index >= 0 ? index + 1 : null };
}

function ruleFiles(measure, paths, read) {
  const libraries = paths.filter((path) => /^src\/library\/[^/]+\.json$/.test(path)).map((path) => parseJson(read(path) ?? "")).filter((item) => item?.resourceType === "Library");
  if (!measure || !libraries.length) return null;
  const named = new Set([measure.library ?? []].flat().filter((url) => typeof url === "string").map((url) => url.split("|")[0]));
  const main = libraries.filter((library) => named.has(library.url)).length;
  if (!main) return null;
  return { libraries: libraries.length, main, helpers: libraries.length - main, codeLists: codeListCount(paths, read) };
}

// ValueSet files in the included terminology's folder (evaluation-config.json includedTerminology,
// its path in the file that declares it); null when not declared or empty.
function codeListCount(paths, read) {
  const config = paths.includes(CONFIG_FILE) ? parseJson(read(CONFIG_FILE) ?? "") : null;
  const name = config?.includedTerminology?.terminology;
  const declaredIn = config?.includedTerminology?.declaredIn;
  if (typeof name !== "string" || typeof declaredIn !== "string" || !paths.includes(declaredIn)) return null;
  const folder = parseJson(read(declaredIn) ?? "")?.terminologies?.[name]?.path;
  if (typeof folder !== "string" || !folder) return null;
  const prefix = `${folder.replace(/\/$/, "")}/`;
  const count = paths.filter((path) => path.startsWith(prefix) && path.endsWith(".json") && !path.slice(prefix.length).includes("/"))
    .filter((path) => parseJson(read(path) ?? "")?.resourceType === "ValueSet").length;
  return count || null;
}

// The KO's own sentence on how a run gets the rate (library-roles.json rulesPanel.runLine); null when absent.
function runLine(paths, read) {
  for (const path of paths.filter((item) => /(^|\/)library-roles\.json$/.test(item)).sort()) {
    const line = parseJson(read(path) ?? "")?.rulesPanel?.runLine;
    if (typeof line === "string" && line && !/\{/.test(line)) return line;
  }
  return null;
}

function exclusionKinds(paths, read) {
  for (const path of paths.filter((item) => /(^|\/)library-roles\.json$/.test(item)).sort()) {
    const exclusions = parseJson(read(path) ?? "")?.walkthrough?.exclusions;
    if (Array.isArray(exclusions) && exclusions.length) return exclusions.length;
  }
  return null;
}

// Our recorded run with the included terminology: how many test cases match CMS's answer, and the
// population totals it computed, so the line can say what differs and what rate the run gives.
function recordedRun(paths, read) {
  const config = parseJson(read(CONFIG_FILE) ?? "");
  const included = config?.includedTerminology?.terminology;
  if (!config || typeof included !== "string" || !included) return null;
  const entry = (Array.isArray(config.recordedResults) ? config.recordedResults : []).find((item) => item?.terminology === included);
  if (!entry || typeof entry.file !== "string" || !paths.includes(entry.file)) return null;
  const rows = parseCsv(read(entry.file) ?? "");
  if (!rows.length || !rows.every((row) => row.match === "yes" || row.match === "no")) return null;
  const sum = (column) => rows.reduce((total, row) => total + Number(row[column]), 0);
  const totals = (prefix) => Object.fromEntries(POPULATIONS.map((code) => [code, sum(`${prefix}_${code}`)]));
  const expected = totals("exp"), actual = totals("act");
  const valid = POPULATIONS.every((code) => isCount(expected[code]) && isCount(actual[code]));
  return { rows: rows.length, matches: rows.filter((row) => row.match === "yes").length, expected: valid ? expected : null, actual: valid ? actual : null };
}

// MADiE's index: "Case # <n> - <folder> = <title>".
function caseIndex(read) {
  const index = new Map();
  for (const line of String(read("test/cases/README.txt") ?? "").split(/\r?\n/)) {
    const match = /^Case # (\d+) - ([0-9A-Za-z-]+) = (.*)$/.exec(line.trim());
    if (match) index.set(match[2], { number: Number(match[1]), title: match[3].trim() });
  }
  return index;
}

function caseDescription(report) {
  const extension = (report?.extension ?? []).find((item) => typeof item?.url === "string" && item.url.endsWith("cqfm-testCaseDescription"));
  return typeof extension?.valueMarkdown === "string" ? extension.valueMarkdown.trim() : "";
}

export const BUCKETS = Object.freeze(["outside", "excused", "met", "notMet"]);

// Where each case's stays land, per stay: set aside, passed, or did not pass (what is left of the
// denominator). A case with no stay in the measure lands in "outside". Null when a count is missing.
export function caseBuckets(reports, read) {
  const index = caseIndex(read);
  const cases = [];
  for (const [id, report] of reports) {
    const counts = reportCounts(report);
    if (!counts) return null;
    const stays = counts["initial-population"];
    const excused = counts["denominator-exclusion"], met = counts.numerator;
    const notMet = counts.denominator - excused - met;
    if (notMet < 0) return null;
    const entry = index.get(id);
    cases.push({ id, number: entry?.number ?? null, title: entry?.title ?? "", description: caseDescription(report), stays, counts: { outside: stays === 0 ? 1 : 0, excused, met, notMet } });
  }
  cases.sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity) || a.id.localeCompare(b.id));
  return cases;
}

// Everything the story shows, as numbers. Null when the KO has no expected MeasureReports.
export function buildStoryModel(paths, read) {
  const reports = expectedReports(paths, read);
  if (!reports.size) return null;
  const sums = sumExpected([...reports.values()]);
  const totals = sums?.totals;
  const needed = totals ? totals.denominator - totals["denominator-exclusion"] : 0;
  // The row reads "stays → minus set aside → checked", which only holds when every stay is in the denominator.
  const fraction = totals && totals["initial-population"] === totals.denominator && needed > 0 && totals.numerator <= needed ? {
    stays: totals.denominator,
    excused: totals["denominator-exclusion"],
    needed,
    met: totals.numerator,
    notMet: needed - totals.numerator,
    rate: totals.numerator / needed,
  } : null;
  const file = measureFile(paths, read);
  const measure = file?.measure ?? null;
  const wording = (typeof measure?.name === "string" && Object.hasOwn(MEASURE_WORDING, measure.name)) ? MEASURE_WORDING[measure.name] : GENERIC_WORDING;
  return {
    cases: reports.size,
    outside: sums ? sums.outside : null,
    multiStay: sums ? { count: sums.multiStay, allTwo: sums.maxStays <= 2 } : null,
    fraction,
    buckets: fraction ? caseBuckets(reports, read) : null,
    rules: ruleFiles(measure, paths, read),
    runLine: runLine(paths, read),
    exclusionKinds: exclusionKinds(paths, read),
    run: recordedRun(paths, read),
    rationale: rationale(file),
    wording,
  };
}

export const wholePercent = (rate) => `${Math.round(rate * 100)}%`;
// One decimal place, without a trailing ".0" (69.369… → "69.4%", 0.7 → "70%").
export const shortPercent = (rate) => `${Number((rate * 100).toFixed(1))}%`;
const countWord = (count) => (count === 1 ? "one" : String(count));

// The note under the stays: the test patients they come from, who never qualifies, and who has two stays.
// Returned as parts; the part with `open` is a link to that group's list.
export function staysNote(model) {
  const parts = [{ text: `from ${plural(model.cases, "test patient", "test patients")}` }];
  const more = [];
  if (model.outside) more.push({ text: `${model.outside} never ${model.outside === 1 ? "qualifies" : "qualify"}`, open: "outside" });
  if (model.multiStay?.count) {
    const { count, allTwo } = model.multiStay;
    more.push({ text: allTwo ? `${count} ${count === 1 ? "has" : "have"} two stays` : `${count} ${count === 1 ? "has" : "have"} more than one stay` });
  }
  more.forEach((part, index) => { parts.push({ text: index === 0 ? ": " : ", " }, part); });
  return parts;
}

// Our run against the answer key. When the run differs only by missing set-aside stays, the line says so
// and gives the rate the run produces; otherwise it states the match count only.
function runSentence(model) {
  const { run, fraction } = model;
  if (!run) return null;
  const differ = run.rows - run.matches;
  const base = differ ? `Our own run matched CMS for ${run.matches} of ${run.rows} patients` : `Our own run matched CMS for all ${run.rows} patients`;
  const link = differ === 0 ? null : differ === 1 ? "Why one differs" : `Why ${differ} differ`;
  const { expected, actual } = run;
  const onlyExcusedDiffers = expected && actual && fraction
    && POPULATIONS.every((code) => code === "denominator-exclusion" || expected[code] === actual[code])
    && actual["denominator-exclusion"] < expected["denominator-exclusion"]
    && expected.denominator === fraction.stays && expected.numerator === fraction.met;
  if (!differ || !onlyExcusedDiffers) return { text: `${base}.`, link };
  const missed = expected["denominator-exclusion"] - actual["denominator-exclusion"];
  const checked = actual.denominator - actual["denominator-exclusion"];
  const clause = `${countWord(missed)} set-aside ${missed === 1 ? "stay is" : "stays are"} missed, so our run gives ${shortPercent(actual.numerator / checked)}`;
  return { text: `${base}; ${clause}.`, link };
}

// The words, built only from the model. A step's `open` names what it opens: a list (outside, excused,
// met, notMet) or, without the counts, the test patients.
export function storyText(model) {
  if (!model) return null;
  const { fraction, rules, wording } = model;
  const list = (key) => (model.buckets ? key : null);
  let steps;
  if (fraction) {
    steps = [
      { key: "stays", number: String(fraction.stays), label: wording.stays, note: null, noteParts: staysNote(model).slice(0, 1), open: null },
      { key: "excused", number: `${MINUS} ${fraction.excused}`, name: `${fraction.excused} ${wording.excused}`, label: wording.excused, note: null, open: list("excused") },
      { key: "checked", number: String(fraction.needed), label: wording.checked, note: null, open: null },
      { key: "met", number: String(fraction.met), label: wording.met, note: null, open: list("met"),
        beside: { key: "notMet", number: String(fraction.notMet), label: wording.notMet, name: `${fraction.notMet} ${wording.notMet}`, open: list("notMet") } },
      { key: "rate", number: `= ${wholePercent(fraction.rate)}`, label: "", note: `${fraction.met} of ${fraction.needed}`, open: null },
    ];
  } else {
    steps = [{ key: "cases", number: String(model.cases), label: model.cases === 1 ? "test patient" : "test patients", note: null, open: "cases" }];
  }
  for (const step of [...steps, ...steps.map((item) => item.beside).filter(Boolean)]) {
    step.name ??= step.label ? `${step.number} ${step.label}` : step.number;
    step.openLabel = step.open === "cases" ? STORY_LABELS.openCases : step.open ? STORY_LABELS.openList : null;
  }
  for (const step of steps) for (const part of step.noteParts ?? []) if (part.open) part.openLabel = `${part.text}. ${STORY_LABELS.openList}`;
  const run = runSentence(model);
  // The step notes that sit under "More about this": who is set aside, what passes, and the test patients.
  const [, ...patientRest] = fraction ? staysNote(model) : [];
  const patientParts = patientRest.length ? [{ text: `Of the ${plural(model.cases, "test patient", "test patients")}` }, ...patientRest, { text: "." }] : null;
  for (const part of patientParts ?? []) if (part.open) { part.openLabel = `${part.text}. ${STORY_LABELS.openList}`; part.linkText = `${part.text} ${STORY_LABELS.seeWhoInline}`; }
  return {
    firstLine: wording.firstLine,
    moreNotes: {
      excused: fraction && wording.excusedNote ? `${fraction.excused} ${wording.excused}: ${wording.excusedNote}.` : null,
      met: fraction && wording.metNote ? `${fraction.met} ${wording.met}: ${wording.metNote}.` : null,
      patients: patientParts,
    },
    context: model.rationale && wording.context ? { text: wording.context, link: wording.contextSource } : null,
    question: wording.question,
    unitLine: wording.unitLine,
    windowLine: wording.windowLine,
    steps,
    rules: rules && `The cover sheet, ${plural(rules.libraries, "rule file", "rule files")} and ${rules.codeLists ? plural(rules.codeLists, "code list", "code lists") : "code lists"} are what the computer uses to sort each stay.`,
    runLine: model.runLine ?? null,
    answer: fraction && {
      text: [`${wording.answerKey}: ${fraction.met} of ${fraction.needed} = ${wholePercent(fraction.rate)}.`, run?.text].filter(Boolean).join(" "),
      link: run?.link ?? null,
    },
    footer: fraction ? [wording.footer, `${wholePercent(fraction.rate)} describes test patients, not any hospital.`, wording.outcomeNote].filter(Boolean).join(" ") : null,
  };
}

// The list behind one group: its heading, the cases in it, and each case's result per stay.
const BUCKET_WORDS = { excused: "set aside", met: "passed", notMet: "did not pass" };
export function caseResult(item, bucket) {
  if (bucket === "outside") return "not in the measure";
  if (bucket === "checked") {
    // Checked stays: each one's result; set-aside stays of the same patient are named after.
    const { met, notMet, excused } = item.counts;
    if (item.stays === 1) return `1 stay, ${met ? "passed" : "did not pass"}`;
    const parts = [met && `${met} passed`, notMet && `${notMet} did not pass`, excused && `${excused} set aside`].filter(Boolean);
    return `${item.stays} stays: ${parts.join(", ")}`;
  }
  const own = item.counts[bucket];
  const word = BUCKET_WORDS[bucket];
  if (item.stays === 1) return `1 stay, ${word}`;
  if (own === item.stays) return item.stays === 2 ? `2 stays, both ${word}` : `${item.stays} stays, all ${word}`;
  const others = Object.keys(BUCKET_WORDS).filter((key) => key !== bucket && item.counts[key]);
  const rest = item.stays - own === 1 && others.length === 1 ? `the other ${BUCKET_WORDS[others[0]]}` : `also ${others.map((key) => `${item.counts[key]} ${BUCKET_WORDS[key]}`).join(", ")}`;
  return `${own} of ${item.stays} stays, ${word} (${rest})`;
}

// Test names start with the population they test and whether the case should land in it: "DENEXFail …" tests
// the set-aside rules and should not be set aside. Spellings seen in test titles: IP or IPP, DENEX or DENX.
const TEST_PREFIX = /^(IPP?|DENE?X|NUMER)(Pass|Fail)$/;
export const TEST_GROUPS = Object.freeze({
  IP: Object.freeze({ heading: "Testing who's in the measure", Pass: "Built to be in the measure.", Fail: "Built to stay out of the measure." }),
  DENEX: Object.freeze({ heading: "Testing the set-aside rules", Pass: "Built so a set-aside rule applies.", Fail: "Built so a set-aside rule does not apply." }),
  NUMER: Object.freeze({ heading: "Testing the ways to pass", Pass: "Built so a way to pass applies.", Fail: "Built so no way to pass applies." }),
});
const GROUP_ORDER = ["IPPass", "IPFail", "DENEXPass", "DENEXFail", "NUMERPass", "NUMERFail"];
// Where a test's stays should land, by its prefix (Pass: in that population; Fail: not in it).
const EXPECTED_LISTS = Object.freeze({
  IPPass: ["excused", "met", "notMet"], IPFail: ["outside"],
  DENEXPass: ["excused"], DENEXFail: ["met", "notMet"],
  NUMERPass: ["met"], NUMERFail: ["notMet"],
});
// A group's grey line ends with where its stays landed in this list, when that is what the prefix expects.
const LANDED = Object.freeze({ outside: "Never qualified.", excused: "Set aside.", met: "Passed.", notMet: "Checked, and didn't pass." });
const LANDED_SOME = Object.freeze({ excused: ["was set aside", "were set aside"], met: ["passed", "passed"], notMet: ["didn't pass", "didn't pass"] });

// The test-name prefix of a case's title, or null: { population, outcome, key, written }.
export function testPrefix(title) {
  const written = String(title ?? "").trim().split(/\s+/)[0] ?? "";
  const match = written.match(TEST_PREFIX);
  if (!match) return null;
  const population = match[1].startsWith("IP") ? "IP" : match[1].startsWith("DEN") ? "DENEX" : "NUMER";
  return { population, outcome: match[2], key: `${population}${match[2]}`, written };
}

// Items grouped by the test-name prefix of their titles, in the order IP, DENEX, NUMER (Pass before Fail), the
// rest last under "Other tests"; null when no title has a prefix. Shared by the Story lists and FHIR DATA's case
// list, so both group the same way. Each group: { key, name, items } (name is the heading without its count).
export function groupByTestName(items, titleOf) {
  const prefixes = items.map((item) => testPrefix(titleOf(item)));
  if (!prefixes.some(Boolean)) return null;
  return [...GROUP_ORDER, null].map((key) => {
    const members = items.filter((_, index) => (prefixes[index]?.key ?? null) === key);
    if (!members.length) return null;
    const name = key ? `${TEST_GROUPS[key.replace(/(Pass|Fail)$/, "")].heading} (${key})` : STORY_LABELS.otherTests;
    return { key, name, items: members };
  }).filter(Boolean);
}

// The groups as a list shows them: only the shown items, empty groups left out. Each heading counts the group
// ("…: 76"), or, while searching, what is shown of it ("…: 4 of 76").
export function shownGroups(groups, shown, searching) {
  return groups.map((group) => {
    const items = group.items.filter((item) => shown.includes(item));
    return { key: group.key, heading: `${group.name}: ${searching ? `${items.length} of ${group.items.length}` : group.items.length}`, items };
  }).filter((group) => group.items.length);
}

// True when every stay of the case landed where its prefix says it should.
function landsAsExpected(item, prefix) {
  const expected = EXPECTED_LISTS[prefix.key];
  return Object.entries(item.counts).every(([bucket, count]) => count === 0 || expected.includes(bucket));
}

// The lists the Story opens: one per bucket, plus "checked" (passed and did not pass together, the fraction's 110).
export const LISTS = Object.freeze([...BUCKETS, "checked"]);
export function storyList(model, bucket) {
  if (!model?.buckets || !LISTS.includes(bucket)) return null;
  const own = (item) => (bucket === "checked" ? item.counts.met + item.counts.notMet : item.counts[bucket]);
  const cases = model.buckets.filter((item) => own(item) > 0);
  const stays = cases.reduce((total, item) => total + own(item), 0);
  const patients = plural(cases.length, "test patient", "test patients");
  const word = bucket === "checked" ? model.wording.checked : BUCKET_WORDS[bucket];
  const heading = bucket === "outside"
    ? `${patients} never ${cases.length === 1 ? "qualifies" : "qualify"}`
    : bucket === "checked" ? `${stays} ${word} (${patients})`
    : `${plural(stays, "stay", "stays")} ${word} (${patients})`;
  const kinds = model.exclusionKinds;
  // The list's short name, as its number reads on the Story ("33 did not pass"), for FHIR DATA's way back.
  const short = bucket === "outside" ? `${cases.length} never ${cases.length === 1 ? "qualifies" : "qualify"}` : `${stays} ${word}`;
  // Each row; "Result" only when it says more than the group does (2 stays, or a stay that landed against its prefix).
  const rows = cases.map((item) => {
    const prefix = testPrefix(item.title);
    const plain = prefix && item.stays <= 1 && landsAsExpected(item, prefix);
    return {
      id: item.id,
      number: item.number,
      label: `${item.number === null ? "—" : `#${item.number}`} · ${item.title || "(no title in README.txt)"}`,
      description: item.description,
      result: plain ? null : caseResult(item, bucket),
      spelling: prefix && prefix.written !== prefix.key ? model.wording.titleSpelling?.replace("{prefix}", prefix.written) ?? null : null,
      prefix,
    };
  });
  // Grouped by test-name prefix (when any title has one), in the order IP, DENEX, NUMER, Pass before Fail; the rest last.
  const groups = groupByTestName(rows, (row) => row.prefix?.written ?? "")?.map(({ key, name, items: grouped }) => {
    const members = [...grouped].sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity));
    const items = members.map((row) => cases.find((item) => item.id === row.id));
    const count = (key2) => items.reduce((total, item) => total + item.counts[key2], 0);
    let line = null;
    if (key) {
      const [population, outcome] = [key.replace(/(Pass|Fail)$/, ""), key.endsWith("Pass") ? "Pass" : "Fail"];
      const built = TEST_GROUPS[population][outcome];
      if (bucket === "checked") {
        line = `${built} ${count("met") + count("notMet")} checked: ${count("met")} passed, ${count("notMet")} didn't pass.`;
      } else if (EXPECTED_LISTS[key].includes(bucket)) {
        line = `${built} ${LANDED[bucket]}`;
      } else {
        const own = count(bucket), all = items.reduce((total, item) => total + item.stays, 0);
        line = `${built} ${own} of ${items.length === 1 ? "its" : "their"} ${all} stays ${LANDED_SOME[bucket][own === 1 ? 0 : 1]}.`;
      }
    }
    return { key, heading: `${name}: ${members.length}`, line, count: members.length, cases: members };
  }) ?? null;
  return {
    bucket,
    heading,
    backLabel: `${STORY_LABELS.backTo} ${short}`,
    stays,
    legend: groups ? STORY_LABELS.legendShort : STORY_LABELS.legend,
    descriptionsNote: rows.some((row) => row.description) ? model.wording.descriptionsNote ?? null : null,
    walkthrough: bucket === "excused" && kinds ? `See the ${kinds} kinds of set-aside, with the exact rules` : null,
    reasons: bucket === "met" ? model.wording.metReasons ?? null : null,
    cases: rows,
    groups,
  };
}

// The result bar and the fraction above it, for any proportion measure, from the expected MeasureReports only.
// The bar is the checked stays: passed and did not pass split it by count. Set aside sits apart, before it, on
// the same scale. Null (show nothing) when a count is missing or the parts don't add up.
export function resultBar(model) {
  const fraction = model?.fraction;
  if (!fraction || !isCount(model.cases) || model.cases === 0) return null;
  const { stays, excused, needed: checked, met, notMet } = fraction;
  if (![stays, excused, checked, met, notMet].every(isCount)) return null;
  if (excused + met + notMet !== stays || met + notMet !== checked || checked === 0) return null;
  const words = model.wording;
  const list = (key) => (model.buckets ? key : null);
  const rate = wholePercent(met / checked);
  const patients = plural(model.cases, "test patient", "test patients");
  const open = (key) => (list(key) ? STORY_LABELS.openList : null);
  const segment = (key, count, word, name = `${count} ${word}`) => ({ key, count, label: `${count} ${word}`, name, open: list(key), openLabel: open(key) });
  return {
    stays, excused, checked, met, notMet, patients: model.cases, rate,
    top: `${stays} ${words.stays}, from ${patients}`,
    bottom: `${checked} ${words.checked}`,
    aside: segment("excused", excused, words.excused, `${excused} ${words.excused}, ${STORY_LABELS.notChecked}`),
    bar: [segment("met", met, words.met), segment("notMet", notMet, words.notMet)],
    fraction: {
      top: { number: String(met), label: words.met, name: `${met} ${words.met}, ${STORY_LABELS.aboveLine}`, open: list("met"), openLabel: open("met") },
      bottom: { number: String(checked), label: words.checked, name: `${checked} ${words.checked}, ${STORY_LABELS.belowLine}`, open: list("checked"), openLabel: open("checked") },
      rate: `= ${rate}`,
      note: words.answerKey,
    },
    resultLine: words.resultLine ? words.resultLine.replace("{patients}", String(model.cases)).replace("{met}", String(met)).replace("{checked}", String(checked)).replace("{rate}", rate) : null,
  };
}

// The caption above the OVERVIEW ("overview") or LOGIC ("logic") image: { text, howTo }, or null when this
// measure has no caption (every KO without a Story, and any measure not in MEASURE_WORDING).
export function graphicCaption(model, kind) {
  const wording = model?.wording;
  const text = wording?.[`${kind}Caption`];
  const howTo = wording?.[`${kind}HowTo`];
  return text && howTo ? { text, howTo } : null;
}

// The card line and dialog title for a measure KO, from MEASURE_WORDING; null for any measure without them.
// Reads only the Measure resource, so the card does not build the whole story.
export function storyHeading(paths, read, objectName) {
  const name = measureFile(paths, read)?.measure?.name;
  const wording = typeof name === "string" && Object.hasOwn(MEASURE_WORDING, name) ? MEASURE_WORDING[name] : null;
  if (!wording?.dialogTitle || !wording.dialogSubtitle) return null;
  return { cardSubtitle: wording.cardSubtitle ?? null, cardLine: wording.cardLine ?? null, title: wording.dialogTitle, subtitle: wording.dialogSubtitle.replace("{name}", objectName) };
}
