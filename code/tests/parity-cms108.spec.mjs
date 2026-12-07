import { expect, test } from "@playwright/test";

const CAPTIONS = {
  overview: ["One picture of the whole measure: which hospital stays count, what makes a stay pass, and what sets a stay aside.", "How to read this picture: Read top to bottom. The four boxes are the ways a stay passes; any one is enough. The grey chips are the reasons a stay is set aside."],
  logic: ["The same rules as a flowchart, following one test patient (case 66) through them.", "How to read this picture: Start at question 1 and follow the arrows. Questions 3 to 5 are drawn in order, but the rules check them all at once: any one yes is a pass. The bar at the bottom shows which days count as on time."],
};

for (const [edition, url] of [
  ["server", "http://127.0.0.1:3100/"],
  ["standalone", new URL("../outputs/Knowledge-Object-Workbench.html", import.meta.url).href],
]) {
  // The CMS108 card has one door, START HERE; every other card button sits under "More details".
  // The Story's first view; everything else sits under "More about this".
  const openStoryMore = async (story) => {
    const more = story.getByRole("button", { name: "More about this", exact: true });
    if (await more.getAttribute("aria-expanded") !== "true") await more.click();
    await expect(more).toHaveAttribute("aria-expanded", "true");
  };
  // The CMS108 dialogs: one title, with a grey KO line under it that is also the dialog's description.
  const expectTitled = async (dialog) => {
    await expect(dialog.locator("header h2")).toHaveText("Blood-clot prevention in hospital");
    await expect(dialog.locator(":is(.koDialogSubtitle, .ko-dialog-subtitle)")).toHaveText("CMS108 · VTE Prophylaxis DQM KO");
    await expect(dialog).toHaveAccessibleName("Blood-clot prevention in hospital");
    await expect(dialog).toHaveAccessibleDescription("CMS108 · VTE Prophylaxis DQM KO");
  };
  const openMore = async (page) => {
    const more = page.getByRole("button", { name: "More details for VTE Prophylaxis DQM KO", exact: true });
    if (await more.getAttribute("aria-expanded") !== "true") await more.click();
    await expect(more).toHaveAttribute("aria-expanded", "true");
  };
  test(`${edition} exposes the CMS108 files, Overview and Logic graphics, and core metadata without a KA or Runner`, async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.goto(url);
    await page.waitForFunction(() => Boolean(window.FDOBench?.access));
    await expect(page.getByRole("heading", { name: "Knowledge Objects", exact: true })).toBeVisible();
    await expect(page.getByText("Instrument set: 1 embedded knowledge object", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Knowledge Assembly", exact: true })).toHaveCount(0);

    // One door: closed by default, the card shows START HERE and the "More details" toggle only.
    const summary = page.locator(":is(.koObjectShade, .ko-object-shade) > summary").filter({ hasText: "VTE Prophylaxis DQM KO" });
    const more = summary.getByRole("button", { name: "More details for VTE Prophylaxis DQM KO", exact: true });
    // The card's own buttons (the acronym bubbles inside the name are left out).
    const cardButtons = () => summary.locator(":scope > button, :scope > :is(.koShadeMoreItems, .ko-shade-more-items) > button").evaluateAll((buttons) => buttons.filter((button) => button.checkVisibility()).map((button) => button.getAttribute("aria-label")));
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await expect(more).toHaveText("More details ▸");
    // One plain line under the name, between the name and the buttons.
    const cardLine = summary.locator(":is(.koShadeLine, .ko-shade-line)");
    await expect(cardLine).toHaveText("How hospitals are checked on preventing blood clots during a hospital stay.");
    const [nameBox, lineBox, doorTop] = [await summary.locator("strong").boundingBox(), await cardLine.boundingBox(), await summary.getByRole("button", { name: "Start here with VTE Prophylaxis DQM KO", exact: true }).boundingBox()];
    expect(lineBox.y).toBeGreaterThanOrEqual(nameBox.y + nameBox.height - 1);
    expect(doorTop.y).toBeGreaterThanOrEqual(lineBox.y + lineBox.height - 1);
    expect(await cardButtons()).toEqual(["Start here with VTE Prophylaxis DQM KO", "More details for VTE Prophylaxis DQM KO"]);
    await more.click();
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await expect(more).toHaveText("More details ▾");
    expect(await page.locator(":is(.koObjectShade, .ko-object-shade)").evaluate((details) => details.open)).toBe(false);
    const moreItems = page.locator(`#${await more.getAttribute("aria-controls")}`);
    expect(await moreItems.getByRole("button").evaluateAll((buttons) => buttons.map((button) => button.textContent.trim().toUpperCase()))).toEqual(["WHAT'S IN THE BOX", "FHIR DATA", "CONFIG", "OVERVIEW", "LOGIC", "RUN", "1304 FILES"]);
    expect((await cardButtons()).length).toBe(9);
    // The opened row sits below START HERE.
    const [doorBox, firstItemBox] = await Promise.all([summary.getByRole("button", { name: "Start here with VTE Prophylaxis DQM KO", exact: true }).boundingBox(), moreItems.getByRole("button").first().boundingBox()]);
    expect(firstItemBox.y).toBeGreaterThan(doorBox.y + doorBox.height - 1);
    await more.click();
    await expect(more).toHaveAttribute("aria-expanded", "false");
    expect(await cardButtons()).toEqual(["Start here with VTE Prophylaxis DQM KO", "More details for VTE Prophylaxis DQM KO"]);
    await more.click();

    await expect(page.getByRole("button", { name: /^VTE Prophylaxis DQM KO Runner unavailable$/ })).toBeDisabled();
    for (const [kind, heading] of [["overview", "Knowledge Object Overview"], ["logic", "Knowledge Object Logic"]]) {
      const graphicButton = page.getByRole("button", { name: `Open VTE Prophylaxis DQM KO ${kind}`, exact: true });
      await expect(graphicButton).toBeVisible();
      await graphicButton.click();
      const dialog = page.getByRole("dialog").filter({ hasText: heading });
      await expect(dialog).toBeVisible();
      await expect(dialog.locator(":is(.koGraphicCaption, .ko-graphic-caption) p")).toHaveText(CAPTIONS[kind]);
      await expectTitled(dialog);
      await expect(dialog.locator("img")).toHaveJSProperty("complete", true);
      await expect.poll(() => dialog.locator("img").evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
    }
    await page.getByRole("button", { name: /^Open VTE Prophylaxis DQM KO files$/ }).click();

    const picker = page.getByLabel("Browse files");
    await expect(picker.locator("option")).toHaveCount(1304);
    await picker.selectOption("specs/CMS108FHIR-v1.0.000-FHIR.html");
    await expect(page.locator(".koReader code, .ko-reader code").last()).toContainText("<!DOCTYPE html>");
    await picker.selectOption("src/cli/run_cms108.js");
    await expect(page.locator(".koReader code, .ko-reader code").last()).toContainText("fqm-execution");
    await page.getByRole("button", { name: "Close knowledge object files" }).click();
    await page.getByRole("button", { name: "Metadata Rig", exact: true }).click();
    await expect(page.getByRole("button", { name: "Interact", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "K exercise", exact: true }).click();
    await page.getByRole("button", { name: /^Explore VTE Prophylaxis DQM KO/ }).click();
    await expect(page.getByRole("group", { name: "Knowledge element: CMS108FHIR VTE Prophylaxis measure logic" })).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test(`${edition} FHIR Data explorer shows the 140 test cases read-only, with the expected result kept apart`, async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.goto(url);
    await page.waitForFunction(() => Boolean(window.FDOBench?.access));
    await openMore(page);
    await page.getByRole("button", { name: "Open VTE Prophylaxis DQM KO FHIR test data", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Blood-clot prevention in hospital", exact: true }).filter({ hasText: "FHIR Test Data" });
    await expect(dialog).toBeVisible();
    await expectTitled(dialog);
    const caseButtons = dialog.getByRole("navigation", { name: "Test cases" }).getByRole("button");
    await expect(caseButtons).toHaveCount(140);
    await expect(dialog.getByText("140 of 140 test cases", { exact: true })).toBeVisible();
    await dialog.getByRole("searchbox", { name: "Search test cases" }).fill("b0932ba4");
    await expect(caseButtons).toHaveCount(1);
    await expect(dialog.getByText("1 of 140 test cases", { exact: true })).toBeVisible();
    // One line per case: number, plain result, title as written.
    await expect(caseButtons.first()).toHaveText("128 · set aside · DENXPass SCIPGenSurgRank1ProRvltDTDrgEnc");
    await caseButtons.first().click();
    // The case header: the plain sentence is the heading and the largest line; the code name and ID sit under it, small and grey.
    const caseHeader = dialog.locator(":is(.fhirCaseHeader, .fhir-case-header)");
    await expect(caseHeader.getByRole("heading", { level: 3 })).toHaveText("Test patient #128: 1 hospital stay. CMS's answer key says it was set aside.");
    await expect(caseHeader.locator(":is(.fhirCaseCode, .fhir-case-code)")).toHaveText(/^128 · DENXPass SCIPGenSurgRank1ProRvltDTDrgEnc · [0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(await caseHeader.locator(":scope > *").evaluateAll((items) => items.map((item) => item.tagName))).toEqual(["H3", "P"]);
    const [headSize, codeSize, codeColor] = await Promise.all([
      caseHeader.getByRole("heading", { level: 3 }).evaluate((element) => parseFloat(getComputedStyle(element).fontSize)),
      caseHeader.locator(":is(.fhirCaseCode, .fhir-case-code)").evaluate((element) => parseFloat(getComputedStyle(element).fontSize)),
      caseHeader.locator(":is(.fhirCaseCode, .fhir-case-code)").evaluate((element) => getComputedStyle(element).color),
    ]);
    expect(headSize).toBe(20);
    expect(codeSize).toBe(12);
    expect(codeColor).toBe("rgb(110, 110, 115)");
    const biggest = await dialog.locator(":is(.fhirCaseMain, .fhir-case-main)").evaluate((main) => Math.max(...[...main.querySelectorAll("*")].filter((element) => element.childElementCount === 0 && element.textContent.trim()).map((element) => parseFloat(getComputedStyle(element).fontSize))));
    expect(biggest, "the sentence is the largest line in the case").toBe(headSize);
    // No way back when FHIR DATA was opened from the card.
    await expect(dialog.getByRole("button", { name: /^← Back to/ })).toHaveCount(0);

    // The case opens on one sentence, CMS's description, and the facts its records hold; the rest is closed.
    const top = dialog.getByRole("region", { name: "This test patient" });
    await expect(top.locator("p")).toHaveText([
      "CMS test description (as written): SCIP_ principal GenSurg with procedure datetime DuringEnc",
      "These are the records the rules read for this patient.",
    ]);
    const facts = dialog.getByRole("region", { name: "What the records say" });
    await expect(facts.locator("li")).toHaveText([
      /^Age at admission: 25 at admission on 2026-09-02 \(born 2001-09-01\) Patient\/b0932ba4 Encounter\/b361588d$/,
      /^Hospital stay in the records: 2026-09-02 to 2026-12-31, 120 calendar days Encounter\/b361588d$/,
      /^Procedure done: Bypass Right Hepatic Duct to Duodenum with Intraluminal Device, Open Approach, 2026-09-02 Procedure\/31285a8f$/,
    ]);
    // Why it landed here: open, per stay, from the KO's recorded run; #128 is the declared known miss.
    const whyBox = dialog.locator("details.fhirWhy, details.fhir-why");
    const why = dialog.getByRole("region", { name: "Why it landed here" });
    await expect(whyBox).toHaveAttribute("open", "");
    await expect(whyBox.locator("summary")).toHaveText("Why it landed here");
    await expect(why.locator(":is(.fhirWhyStay, .fhir-why-stay)")).toHaveCount(1);
    await expect(why.getByRole("group", { name: "Stay 2026-09-02 to 2026-12-31" }).locator("p")).toHaveText([
      "Stay 2026-09-02 to 2026-12-31 Encounter/b361588d",
      "Result: did not pass.",
      "Set aside? No: none of the 6 reasons applied.",
      "Passed? No: none of the 5 ways to pass applied.",
    ]);
    await expect(why.locator(":is(.fhirWhyAnswerKey, .fhir-why-answer-key)")).toHaveText("This run differs from CMS's answer key, which says it was set aside.");
    await expect(why.locator(":is(.fhirWhyKnown, .fhir-why-known)")).toHaveText("Known difference, declared by this knowledge object: \u201cThe principal procedure code, ICD-10-PCS 0F150D3, is in the full General Surgery value set but absent from the cut-off copy (first 1,000 of 3,608 codes), so the stay is not excluded.\u201d src/cli/known-limitations.json:18");
    const countsBox = dialog.locator("details.fhirExpected, details.fhir-expected");
    const records = dialog.locator("details.fhirRecords, details.fhir-records");
    await expect(countsBox.locator("summary")).toHaveText("Show the answer-key counts");
    await expect(records.locator("summary")).toHaveText("Show the records (7)");
    for (const box of [countsBox, records]) await expect(box).not.toHaveAttribute("open", "");
    const expected = dialog.getByRole("region", { name: "Expected test result" });
    await expect(expected).toBeHidden();
    await expect(dialog.getByRole("table", { name: "Encounters" })).toBeHidden();

    await countsBox.locator("summary").click();
    await expect(expected.getByRole("heading", { name: "Expected test result (what CMS says the answer should be; not an input to the measure)" })).toBeVisible();
    for (const [label, count] of [["Initial Population", "1"], ["Denominator", "1"], ["Denominator Exclusions", "1"], ["Numerator", "0"]]) {
      await expect(expected.locator("dl > div").filter({ has: page.getByText(label, { exact: true }) }).locator("dd")).toHaveText(count);
    }
    await expect(expected.locator(".fhirOutcome, .fhir-outcome")).toHaveText("Expected outcome, per hospital stay (from the counts above): set aside");
    await records.locator("summary").click();
    await expect(dialog.getByRole("table", { name: "Encounters" }).getByRole("cell", { name: "2026-09-02T06:00:00.000+00:00", exact: true })).toBeVisible();

    await dialog.getByRole("tab", { name: "Resources" }).click();
    await expect(dialog.locator(".fhirInventory h4, .fhir-inventory h4")).toHaveText(["Patient 1", "Encounter 1", "Procedure 1", "Claim 1", "Coverage 1", "Organization 1", "Practitioner 1"]);
    await expect(dialog.getByText(/MeasureReport\//)).toHaveCount(0);
    await dialog.getByRole("button", { name: /^Procedure\/31285a8f/ }).click();
    const detail = dialog.getByRole("article", { name: "Procedure/31285a8f-1076-43a5-8b99-2d1c33464bf4" });
    await expect(detail.getByRole("table", { name: "Codes" }).getByRole("cell", { name: "0F150D3", exact: true })).toBeVisible();
    await expect(detail.getByText("Raw JSON (as in the file)")).toBeVisible();
    await expect(detail.locator("details.fhirRaw, details.fhir-raw")).not.toHaveAttribute("open", "");
    await expect(detail.locator("pre")).toBeHidden();
    await detail.getByRole("button", { name: "Patient/b0932ba4-4dfc-43ad-aa67-fbaee9638d3b", exact: true }).click();
    await expect(dialog.getByRole("article", { name: "Patient/b0932ba4-4dfc-43ad-aa67-fbaee9638d3b" })).toBeVisible();

    // Two-stay cases are shown stay by stay (CMS108 counts hospital stays).
    for (const [title, heading, counts, outcome, headline] of [
      ["TestMultipleOccur2inNum", "95 · NUMERPass TestMultipleOccur2inNum", ["2", "2", "0", "2"], "2 stays: 2 passed", "Test patient #95: 2 hospital stays. CMS's answer key says 2 passed."],
      ["TestMultipleOccur1inExcl1inNum", "97 · NUMERPass TestMultipleOccur1inExcl1inNum", ["2", "2", "1", "1"], "2 stays: 1 passed, 1 set aside", "Test patient #97: 2 hospital stays. CMS's answer key says 1 passed and 1 was set aside."],
    ]) {
      await dialog.getByRole("searchbox", { name: "Search test cases" }).fill(title);
      await expect(caseButtons).toHaveCount(1);
      await expect(caseButtons.first()).toHaveText(`${heading.split(" · ")[0]} · ${outcome} · ${heading.split(" · ")[1]}`);
      await caseButtons.first().click();
      await expect(dialog.getByRole("heading", { level: 3, name: headline, exact: true })).toBeVisible();
      await expect(dialog.locator(":is(.fhirCaseCode, .fhir-case-code)")).toHaveText(new RegExp(`^${heading} · [0-9a-f-]{36}$`));
      // Choosing another case closes both sections again.
      for (const box of [countsBox, records]) await expect(box).not.toHaveAttribute("open", "");
      await countsBox.locator("summary").click();
      await expect(expected.locator("dl > div dd")).toHaveText(counts);
      await expect(expected.locator(".fhirOutcome, .fhir-outcome")).toHaveText(`Expected outcome, per hospital stay (from the counts above): ${outcome}`);
      await expect(whyBox).toHaveAttribute("open", "");
      await expect(why.locator(":is(.fhirWhyStay, .fhir-why-stay)")).toHaveCount(2);
      await expect(why.locator(":is(.fhirWhyAnswerKey, .fhir-why-answer-key)")).toHaveText("CMS's answer key agrees.");
    }
    // #97, stay by stay: the named part that set one aside and the one that passed the other.
    await expect(why.getByRole("group", { name: "Stay 2026-04-01 to 2026-04-05" }).locator("p, li")).toHaveText([
      "Stay 2026-04-01 to 2026-04-05 Encounter/e8aa2b12", "Result: set aside.", "Set aside, because:",
      "Comfort care was ordered or given between the start of the hospitalization and the day after admission. main:131-134",
    ]);
    await expect(why.getByRole("group", { name: "Stay 2026-11-01 to 2026-11-26" }).locator("li")).toHaveText(/^A blood-thinning medicine or a leg device \(such as compression\) was given .* main:170-185$/);
    // A stay's record name opens the records on that stay.
    await why.getByRole("button", { name: "Open Encounter/e8aa2b12-b4bb-4749-a2ed-d51441efdbda", exact: true }).click();
    await expect(records).toHaveAttribute("open", "");
    await expect(dialog.getByRole("article", { name: "Encounter/e8aa2b12-b4bb-4749-a2ed-d51441efdbda" })).toBeVisible();

    // A test patient with no stay in the measure: one sentence, nothing more.
    await dialog.getByRole("searchbox", { name: "Search test cases" }).fill("EncDxVTE");
    await caseButtons.filter({ hasText: /^7 · / }).click();
    await expect(whyBox).toHaveAttribute("open", "");
    await expect(why.locator("p")).toHaveText(["No stay qualified for this measure in this run."]);

    // A fact's record name opens the records on that record.
    await dialog.getByRole("searchbox", { name: "Search test cases" }).fill("INR30");
    await caseButtons.first().click();
    await expect(dialog.getByRole("heading", { level: 3, name: "Test patient #114: 1 hospital stay. CMS's answer key says it did not pass.", exact: true })).toBeVisible();
    await expect(facts.locator("li").last()).toHaveText(/^Test: 34714-6 \(LOINC\) · in code list: INR; result: 3 \{INR\}, 2026-11-01 Observation\/44df2e9f$/);
    await facts.getByRole("button", { name: /^Open Observation\/44df2e9f/ }).click();
    await expect(records).toHaveAttribute("open", "");
    await expect(dialog.getByRole("article", { name: /^Observation\/44df2e9f/ })).toBeVisible();
    await expect(dialog.getByRole("tab", { name: "Resource detail" })).toHaveAttribute("aria-selected", "true");

    const legend = dialog.locator("details.fhirPrefixLegend, details.fhir-prefix-legend");
    await expect(legend).toHaveCount(1);
    await expect(legend).not.toHaveAttribute("open", "");
    await legend.getByText("What the title prefixes mean", { exact: true }).click();
    await expect(legend.getByText("A prefix names the population a case tests. \u201cPass\u201d means the case expects its stay to be counted in that population; \u201cFail\u201d means it expects it not to be. \u201cPass\u201d does not mean the care standard was met.", { exact: true })).toBeVisible();
    await expect(legend.locator("tbody tr")).toHaveText([/^IPPassInitial Population3$/, /^IPFailInitial Population7$/, /^DENEXPassDenominator Exclusions26$/, /^DENXPassDenominator Exclusions1$/, /^DENEXFailDenominator Exclusions12$/, /^NUMERPassNumerator76$/, /^NUMERFailNumerator15$/]);
    await expect(legend.locator("cite")).toHaveText(["auxiliary/experiments/05-test-case-coverage/NOTEBOOK.md:20", "auxiliary/experiments/05-test-case-coverage/NOTEBOOK.md:26"]);
    await expect(legend.locator("blockquote").first()).toContainText("which says which population a case is about but not which part of it.");
    await expect(legend.locator("blockquote").nth(1)).toContainText("\"In\" means the case expects the stay to be counted in that population");

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });

  test(`${edition} CONFIG panel shows the declared evaluation conditions, read-only, with no full-VSAC control`, async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.goto(url);
    await page.waitForFunction(() => Boolean(window.FDOBench?.access));
    await openMore(page);
    await page.getByRole("button", { name: "Open VTE Prophylaxis DQM KO evaluation configuration", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Blood-clot prevention in hospital", exact: true }).filter({ hasText: "Evaluation Configuration" });
    await expect(dialog).toBeVisible();
    await expectTitled(dialog);
    await expect(dialog.getByRole("tab")).toHaveText(["Settings", "Value sets", "Why 139 of 140", "Full VSAC access"]);
    await expect(dialog.getByRole("tab", { name: "Settings" })).toHaveAttribute("aria-selected", "true");
    // Each tab opens on one plain sentence; the full declarations sit under "Show details", closed.
    await expect(dialog.locator(".cfgTop, .cfg-top")).toHaveText("How our run was set up: which engine, which year, which code lists.");
    await expect(dialog.locator(":is(.cfgSummary, .cfg-summary) > div")).toHaveText([
      "Enginefqm-execution 1.8.5",
      "Yeareach test case's own period: 2026-01-01 to 2026-12-31 (140 of 140)",
      "Code lists53 included, CMS's copies; 3 cut short",
      "Result139 of 140 test cases match CMS's answer key",
    ]);
    const details = dialog.locator("details.cfgDetails, details.cfg-details");
    await expect(details).not.toHaveAttribute("open", "");
    await expect(dialog.getByRole("heading", { name: "Full VSAC expansions: not distributed" })).toBeHidden();
    await details.locator("summary", { hasText: "Show details" }).click();
    for (const text of [
      "140 of 140 expected MeasureReports: 2026-01-01 to 2026-12-31",
      "53 value sets in valuesets/cms-cutoff-c55c7058/",
      "General Surgery: 1,000 of 3,608 codes listed (declared expansion.total 3,608)",
      "Not run in the Bench (no browser runner).",
      "Recorded CLI result with the included CMS copies: 139/140",
    ]) await expect(dialog.getByText(text, { exact: false }).first()).toBeVisible();
    await expect(dialog.getByRole("heading", { name: "Full VSAC expansions: not distributed" })).toBeVisible();
    await expect(dialog.getByText("These expansions are excluded because this package is not authorized to redistribute them.", { exact: false }).first()).toBeVisible();
    const fullVsacResult = dialog.locator("li").filter({ hasText: "140/140" });
    await expect(fullVsacResult).toHaveCount(1);
    await expect(fullVsacResult).toContainText("Recorded run with the external VSAC release, not reproducible from this package: 140/140");
    await expect(dialog.locator("input[type=file], select")).toHaveCount(0);

    await dialog.getByRole("tab", { name: "Value sets" }).click();
    await expect(dialog.locator(".cfgTop, .cfg-top")).toHaveText("The lists of medical codes the rules check against; 3 are cut short.");
    await expect(dialog.locator("input[type=file], select")).toHaveCount(0);
    await dialog.getByRole("textbox", { name: "Look up a code" }).fill("0F150D3");
    await dialog.getByRole("button", { name: "Look up", exact: true }).click();
    await expect(dialog.getByText("0F150D3 is not listed in any of the 53 included value sets.")).toBeVisible();
    await expect(dialog.getByText("General Surgery: not among the 1,000 codes this copy lists of 3,608; absence here does not show the code is outside the full value set.")).toBeVisible();
    await expect(details).not.toHaveAttribute("open", "");
    await expect(dialog.getByRole("table", { name: "Included value sets" })).toBeHidden();
    await details.locator("summary", { hasText: "Show details" }).click();
    await dialog.getByRole("searchbox", { name: "Search value sets" }).fill("General Surgery");
    await expect(dialog.getByText("1 of 53 value sets", { exact: true })).toBeVisible();
    await expect(dialog.getByRole("table", { name: "Included value sets" }).getByRole("row")).toHaveCount(2);

    await dialog.getByRole("tab", { name: "Why 139 of 140" }).click();
    await expect(dialog.getByText("ICD-10-PCS 0F150D3", { exact: false }).first()).toBeVisible();
    await dialog.getByRole("tab", { name: "Full VSAC access" }).click();
    await expect(dialog.locator(".cfgTop, .cfg-top")).toHaveText("Why the full code lists aren't included, and how to get them.");
    await expect(dialog.getByText("dqm.vs.20251117.json", { exact: true }).first()).toBeVisible();
    await expect(dialog.getByText("These expansions are excluded because this package is not authorized to redistribute them.", { exact: false }).first()).toBeVisible();
    for (const label of ["File", "Release", "Access route", "License"]) await expect(dialog.locator(":is(.cfgBody, .cfg-body) section > dl > div > dt", { hasText: new RegExp(`^${label}$`) })).toBeVisible();
    const sha = dialog.getByRole("cell", { name: "23eb88b3723c9eacf05d816d2b243bc058b2e04cb328996421bfcc9720eb978b" });
    await expect(details).not.toHaveAttribute("open", "");
    await expect(sha).toBeHidden();
    await details.locator("summary", { hasText: "Show details" }).click();
    await expect(sha).toBeVisible();

    await dialog.getByRole("tab", { name: "Why 139 of 140" }).click();
    await dialog.getByRole("button", { name: /^Open this case in FHIR DATA: Case 128/ }).click();
    const fhir = page.getByRole("dialog", { name: "Blood-clot prevention in hospital", exact: true }).filter({ hasText: "FHIR Test Data" });
    await expect(fhir).toBeVisible();
    await expect(fhir.getByRole("heading", { level: 3, name: "Test patient #128: 1 hospital stay. CMS's answer key says it was set aside.", exact: true })).toBeVisible();
    await expect(fhir.locator(":is(.fhirCaseCode, .fhir-case-code)")).toHaveText(/^128 · DENXPass SCIPGenSurgRank1ProRvltDTDrgEnc · /);
    await expect(fhir.locator("[aria-current=true]")).toHaveText("128 · set aside · DENXPass SCIPGenSurgRank1ProRvltDTDrgEnc");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });

  test(`${edition} K view explains each library's role from library-roles.json, with CQL lines and a walkthrough`, async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.goto(url);
    await page.waitForFunction(() => Boolean(window.FDOBench?.access));
    await page.getByRole("button", { name: "K exercise", exact: true }).click();
    const card = page.locator("details").filter({ has: page.getByText("VTE Prophylaxis DQM KO", { exact: true }) }).first();
    await card.locator(":scope > summary").click();
    await expect(card.getByRole("region", { name: "Evidential Sources facet" })).toBeVisible();
    const roles = card.getByRole("region", { name: "Role in the measure" });
    await expect(roles).toBeVisible();
    for (const [library, label] of [["CMS108FHIRVTEProphylaxis", "Main measure"], ["VTE", "Shared VTE logic"], ["TJCOverall", "Day-window helper"], ["CQMCommon", "Hospital definitions"], ["QICoreCommon", "Data and timing helpers"], ["FHIRHelpers", "Data type conversions"], ["SupplementalDataElements", "Supplemental reporting"]]) {
      const article = roles.getByRole("article", { name: `${library} role` });
      await expect(article.locator(".knowledgeRoleLabel, .knowledge-role-label")).toHaveText(label);
      await expect(article.locator(".knowledgeRoleSentence, .knowledge-role-sentence")).toBeVisible();
    }
    await expect(roles.getByRole("button", { name: "Open the 6 exclusions", exact: true })).toBeVisible();
    await expect(roles.getByRole("button", { name: "Open walkthrough and CQL" })).toHaveCount(0);
    const sources = roles.getByRole("button", { name: "Show file and line numbers", exact: true });
    await expect(sources).toHaveAttribute("aria-pressed", "false");
    const tjcSentence = roles.getByRole("article", { name: "TJCOverall role" }).locator(".knowledgeRoleSentence, .knowledge-role-sentence");
    await expect(tjcSentence).toHaveText("Supplies one date rule CMS108 uses: the window made of a given day and the day after it.", { useInnerText: true });
    await expect(roles.locator(".rolesSource, .roles-source").first()).toBeHidden();
    await expect(tjcSentence.getByRole("button", { name: "TJC:55-56", exact: true })).toBeHidden();
    const sde = roles.getByRole("article", { name: "SupplementalDataElements role" });
    await expect(sde).toContainText("Used by a population");
    await expect(sde).toContainText("Computed by the CLI");
    await expect(sde.locator("dt", { hasText: /^How we know$/ })).toHaveCount(1);
    await expect(roles.locator("dt", { hasText: /^Evidence$/ })).toHaveCount(0);
    await expect(sde).toContainText("no (calculateSDEs: false at src/cli/evaluation-config.json:10, passed to the engine at cli:336)");
    // The only such word is in the KO's own negation, which the section shows under "How these roles were checked".
    const shownText = (await roles.innerText()).replace("Nothing in this file says a library was evaluated in a run.", "");
    expect(shownText).not.toMatch(/\b(evaluated|executed|ran)\b|\bwas run\b/i);
    const fhirHelpers = roles.getByRole("article", { name: "FHIRHelpers role" });
    await fhirHelpers.getByText("Definitions it supplies", { exact: true }).click();
    await expect(fhirHelpers.getByText("These lines show where a translator-inserted conversion's expression sits, not a call written in the CQL.")).toBeVisible();
    await expect(roles.getByRole("article", { name: "CMS108 value sets role" })).toContainText("Code lists the rules check against, not a CQL library. See CONFIG → Value sets.");

    const tjc = roles.getByRole("article", { name: "TJCOverall role" });
    await tjc.getByText("Why CMS108 includes it", { exact: true }).click();
    await expect(tjc.getByText("Its day-of-or-day-after window sets the timing in two exclusions", { exact: false })).toBeVisible();
    await tjc.getByText("Definitions it supplies", { exact: true }).click();
    await tjc.getByRole("button", { name: "Where can I see that?" }).click();
    const dialog = page.getByRole("dialog", { name: "VTE Prophylaxis DQM KO" }).filter({ hasText: "Role in the measure" });
    await expect(dialog).toBeVisible();
    const defined = dialog.getByRole("region", { name: "Defined at: src/cql/TJCOverall.cql:55-56" });
    await expect(defined.locator("[data-line].rolesHighlight, [data-line].roles-highlight")).toHaveCount(2);
    await expect(defined.locator("[data-line='55']")).toContainText("define fluent function calendarDayOfOrDayAfter");
    const calling = dialog.getByRole("region", { name: "Calling lines in the main library" });
    await expect(calling.locator("[data-line]")).toHaveCount(9);
    await expect(calling.locator("[data-line='93']")).toContainText("calendarDayOfOrDayAfter");
    await defined.getByRole("button", { name: "Open full file" }).click();
    const viewer = page.getByRole("dialog", { name: /TJCOverall\.cql/ });
    await expect(viewer.locator("mark.knowledgePassageHighlight").first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0);
    await expect(dialog).toBeVisible();

    await dialog.getByRole("button", { name: /^2\. Encounter With ICU Location Stay 1 Day Or More/ }).click();
    const walk = dialog.getByRole("navigation", { name: "Walkthrough" });
    await expect(walk.locator(".rolesHop, .roles-hop")).toHaveCount(4);
    await expect(walk.locator("li.onPath, li.on-path")).toHaveCount(1);
    await expect(walk.locator("li.offPath, li.off-path")).toHaveCount(5);
    await walk.getByRole("button", { name: /^Look up the room/ }).click();
    await expect(dialog.getByRole("region", { name: "Called at: src/cql/CMS108FHIRVTEProphylaxis.cql:90" }).locator("[data-line='90']")).toContainText("getLocation");
    await expect(dialog.getByRole("region", { name: "Defined at (CQMCommon): src/cql/CQMCommon.cql:446-449" }).locator("[data-line].rolesHighlight, [data-line].roles-highlight")).toHaveCount(4);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Switch sources on before clicking a citation; the citation opens its own lines.
    await sources.click();
    await expect(sources).toHaveAttribute("aria-pressed", "true");
    await expect(tjcSentence).toHaveText("Supplies one date rule CMS108 uses: the window made of a given day and the day after it. TJC:55-56", { useInnerText: true });
    await expect(tjc.locator("th", { hasText: "Defined at" })).toBeVisible();
    await tjcSentence.getByRole("button", { name: "TJC:55-56", exact: true }).click();
    const cited = page.getByRole("dialog", { name: "VTE Prophylaxis DQM KO" }).filter({ hasText: "Role in the measure" }).getByRole("region", { name: "Cited lines: src/cql/TJCOverall.cql:55-56" });
    await expect(cited.locator("[data-line].rolesHighlight, [data-line].roles-highlight")).toHaveCount(2);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await sources.click();
    await expect(sources).toHaveAttribute("aria-pressed", "false");
    await expect(tjcSentence.getByRole("button", { name: "TJC:55-56", exact: true })).toBeHidden();

    await roles.getByRole("button", { name: "Open CONFIG → Value sets" }).click();
    const config = page.getByRole("dialog", { name: "Blood-clot prevention in hospital", exact: true }).filter({ hasText: "Evaluation Configuration" });
    await expect(config.getByRole("tab", { name: "Value sets" })).toHaveAttribute("aria-selected", "true");
    await config.locator("details.cfgDetails, details.cfg-details").locator("summary", { hasText: "Show details" }).click();
    await expect(config.getByRole("searchbox", { name: "Search value sets" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });

  test(`${edition} Start here shows CMS108 as one row of steps; 7, 28, 77 and 33 open their test patients`, async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    const story = page.getByRole("dialog", { name: "Blood-clot prevention in hospital", exact: true }).filter({ hasText: "Story" });
    const body = story.locator(".storyBody, .story-body");
    const openStory = async () => {
      await page.goto(url);
      await page.waitForFunction(() => Boolean(window.FDOBench?.access));
      await page.getByRole("button", { name: "Start here with VTE Prophylaxis DQM KO", exact: true }).click();
      await expect(story).toBeVisible();
    };
    const steps = story.getByRole("list", { name: "From hospital stays to the rate" });
    const closeAll = async () => { await page.keyboard.press("Escape"); await expect(page.getByRole("dialog")).toHaveCount(0); };
    const sideways = (locator) => locator.evaluate((element) => element.scrollWidth - element.clientWidth);

    await page.goto(url);
    await page.waitForFunction(() => Boolean(window.FDOBench?.access));
    const headerButtons = page.locator(".koObjectShade > summary .koShadeGraphic, .ko-object-shade > summary .ko-shade-graphic");
    await expect(headerButtons.first()).toHaveText(/^start here$/i);
    const fill = (locator) => locator.evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(await fill(headerButtons.first())).toBe("rgb(29, 29, 31)");
    await openMore(page);
    expect(await fill(page.getByRole("button", { name: "Open VTE Prophylaxis DQM KO FHIR test data", exact: true }))).toBe("rgb(255, 255, 255)");

    await openStory();
    // Title and grey KO line.
    await expect(story.locator("header h2")).toHaveText("Blood-clot prevention in hospital");
    await expect(story.locator(":is(.koDialogSubtitle, .ko-dialog-subtitle)")).toHaveText("CMS108 · VTE Prophylaxis DQM KO");
    await expect(story).toHaveAccessibleDescription("CMS108 · VTE Prophylaxis DQM KO");
    // First view: the question, the unit line, the row, one line, and the closed "More about this".
    const storyMore = story.getByRole("button", { name: "More about this", exact: true });
    await expect(storyMore).toHaveAttribute("aria-expanded", "false");
    await expect(storyMore).toHaveText("More about this ▸");
    expect((await body.innerText()).replace(/\s+/g, " ").trim()).toBe("For adult hospital stays, was clot prevention given by the day after admission, or did the chart record why not? We count hospital stays, not people. 138 hospital stays from 140 test patients − 28 set aside see who › 110 stays checked 77 passed see who › 33 did not pass see who › = 70% 77 of 110 Test patients, not real care. Click any number to see who's in it. More about this ▸");
    await expect(steps.locator(":is(.storyStepCard, .story-step-card) strong")).toHaveText(["138", "− 28", "110", "77", "33", "= 70%"]);
    await expect(steps.locator(":is(.storyStepCard, .story-step-card) span")).toHaveText(["hospital stays", "set aside", "stays checked", "passed", "did not pass"]);
    await expect(steps.locator(".storyNote, .story-note")).toHaveText(["from 140 test patients", "77 of 110"]);
    for (const hidden of [
      "For stays where general, spinal or epidural anesthesia ends the day after admission, that day and the next also count.",
      "To get the rate, a program runs these rules on each test patient's records and reports where each stay lands. Adding those up gives the rate.",
    ]) await expect(story.getByText(hidden, { exact: true })).toBeHidden();
    // Clickable in the row: 28, 77 and 33, each in a white card that says "see who"; 138, 110 and the rate are plain.
    const clickable = steps.getByRole("button");
    await expect(clickable).toHaveText(["− 28set asidesee who ›", "77passedsee who ›", "33did not passsee who ›"]);
    await page.mouse.move(0, 0);
    const look = (locator, ...names) => locator.evaluateAll((items, keys) => items.map((item) => keys.map((name) => getComputedStyle(item)[name]).join(" | ")), names);
    // 33 keeps its existing light grey fill, as the smaller card beside 77.
    expect(await look(clickable, "cursor", "backgroundColor")).toEqual(["pointer | rgb(255, 255, 255)", "pointer | rgb(255, 255, 255)", "pointer | rgb(245, 245, 247)"]);
    expect(await look(clickable.locator(":is(.storySeeWho, .story-see-who)"), "color", "textDecorationLine", "fontSize")).toEqual(Array(3).fill("rgb(0, 88, 176) | underline | 12px"));
    const plain = steps.locator(":is(.storyStepStatic, .story-step-static)");
    await expect(plain).toHaveText(["138hospital stays", "110stays checked", "= 70%"]);
    expect(await look(plain, "backgroundColor", "borderTopColor", "cursor")).toEqual(Array(3).fill("rgba(0, 0, 0, 0) | rgba(0, 0, 0, 0) | auto"));
    await expect(plain.locator(":is(.storySeeWho, .story-see-who)")).toHaveCount(0);
    // Hover: the existing darker border and light grey fill.
    await clickable.first().hover();
    expect(await look(clickable.first(), "borderTopColor", "backgroundColor")).toEqual(["rgb(29, 29, 31) | rgb(245, 245, 247)"]);
    await page.mouse.move(0, 0);
    // 33 sits directly under 77; nothing follows 33.
    const forkParts = steps.locator(":is(.storyFork, .story-fork) > *");
    await expect(forkParts).toHaveCount(2);
    const [cardBox, besideBox] = [await forkParts.nth(0).boundingBox(), await forkParts.nth(1).boundingBox()];
    expect(besideBox.y).toBeGreaterThanOrEqual(cardBox.y + cardBox.height - 1);
    await expect(steps.locator(".storyStep-met > .storyNote, .story-step-met > .story-note")).toHaveCount(0);

    // "More about this": everything else, in this order.
    await storyMore.click();
    await expect(storyMore).toHaveAttribute("aria-expanded", "true");
    await expect(storyMore).toHaveText("More about this ▾");
    await expect(story.locator(`#${await storyMore.getAttribute("aria-controls")} > *`)).toHaveText([
      "Blood clots in the leg veins, which can travel to the lungs, are a known risk of being in hospital. Medicine, or devices that squeeze the legs, can lower that risk. From the measure's own rationale",
      "For stays where general, spinal or epidural anesthesia ends the day after admission, that day and the next also count.",
      "28 set aside: stay under 2 calendar days, early intensive care, comfort care only, main diagnosis of stroke or a mental health condition, certain surgeries.",
      "77 passed: prevention given in time, or a recorded reason why not.",
      "Of the 140 test patients: 7 never qualify (see who), 5 have two stays.",
      "The cover sheet, 7 rule files and 53 code lists are what the computer uses to sort each stay.",
      "To get the rate, a program runs these rules on each test patient's records and reports where each stay lands. Adding those up gives the rate.",
      "CMS's answer key: 77 of 110 = 70%. Our own run matched CMS for 139 of 140 patients; one set-aside stay is missed, so our run gives 69.4%. Why one differs",
      "These test patients come with the measure, built to check its rules. 70% describes the test set, not any hospital. The measure checks whether prevention was given, not whether anyone got a clot.",
    ], { useInnerText: true });
    await expect(story.getByRole("button", { name: "7 never qualify. Open the list", exact: true })).toHaveText("7 never qualify (see who)");
    await expect(story.getByText(/full VSAC/)).toHaveCount(0);
    expect(await body.innerText()).not.toMatch(/\bCQL\b|\bELM\b|FHIR|MeasureReport|populationBasis|VSAC/);
    const tops = await steps.locator(":scope > li").evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().top)));
    expect(new Set(tops).size, `one row: ${tops}`).toBe(1);
    expect(await sideways(body)).toBeLessThanOrEqual(0);

    // Each group opens its list over the story; closing it returns to the story.
    const lists = [
      ["7 never qualify. Open the list", "7 test patients never qualify", 7],
      ["28 set aside. Open the list", "28 stays set aside (28 test patients)", 28],
      ["77 passed. Open the list", "77 stays passed (76 test patients)", 76],
      ["33 did not pass. Open the list", "33 stays did not pass (31 test patients)", 31],
    ];
    for (const [button, heading, rows] of lists) {
      await story.getByRole("button", { name: button, exact: true }).click();
      const list = page.getByRole("dialog", { name: heading, exact: true });
      await expect(list).toBeVisible();
      await expect(list.getByText("A test name's first part says what it tests: IP = in the measure, DENEX = set aside, NUMER = passed. Pass/Fail says whether the case should land there. So DENEXFail means 'not set aside'.", { exact: true })).toBeVisible();
      await expect(list.getByRole("list", { name: "Test patients in this group" }).locator(":scope > li")).toHaveCount(rows);
      await expect(list.getByRole("button", { name: "See the 6 kinds of set-aside, with the exact rules", exact: true })).toHaveCount(heading.startsWith("28 ") ? 1 : 0);
      expect(await sideways(list.locator(".storyListBody, .story-list-body"))).toBeLessThanOrEqual(0);
      // "← Back to Story" sits first in the list; it closes the list, like Escape.
      const backToStory = list.getByRole("button", { name: "← Back to Story", exact: true });
      await expect(list.locator(":is(.storyListBody, .story-list-body) > *").first()).toHaveText("← Back to Story");
      expect(await look(backToStory, "color", "textDecorationLine", "fontSize")).toEqual(["rgb(0, 88, 176) | underline | 13px"]);
      if (rows === 7) await backToStory.click(); else await page.keyboard.press("Escape");
      await expect(list).toHaveCount(0);
      await expect(story).toBeVisible();
    }
    const passed = page.getByRole("dialog", { name: "77 stays passed (76 test patients)", exact: true });
    await story.getByRole("button", { name: "77 passed. Open the list", exact: true }).click();
    await expect(passed.locator(".storyReasons, .story-reasons")).toHaveText("Recorded reasons that also pass: low clot risk, already on certain strong hospital blood thinners, blood already thin on testing, a medical reason against both medicine and leg devices, or the patient said no.");
    const reasonsBox = await passed.locator(".storyReasons, .story-reasons").boundingBox();
    const legendBox = await passed.locator(".storyLegend, .story-legend").boundingBox();
    expect(reasonsBox.y).toBeGreaterThanOrEqual(legendBox.y + legendBox.height - 1);
    const twoStays = passed.locator(":is(.storyCase, .story-case)").filter({ hasText: "#96 · NUMERPass TestMultipleOccur1inDen1inNum" });
    await expect(twoStays.locator(":is(.storyCasePart, .story-case-part)").last()).toHaveText("Result: 1 of 2 stays, passed (the other did not pass)");
    await passed.getByRole("button", { name: "Close the list", exact: true }).click();
    await expect(passed).toHaveCount(0);
    await expect(story).toBeVisible();

    // "Open in FHIR DATA" lands on that case.
    await story.getByRole("button", { name: "33 did not pass. Open the list", exact: true }).click();
    const failed = page.getByRole("dialog", { name: "33 stays did not pass (31 test patients)", exact: true });
    const inr = failed.locator(":is(.storyCase, .story-case)").filter({ hasText: "#114 · NUMERFail INR30" });
    await expect(inr.locator(":is(.storyCasePart, .story-case-part)")).toHaveText(["CMS test description (as written): >18, LOS<120 day.Lab INR=3.0", "Result: 1 stay, did not pass"]);
    await inr.getByRole("button", { name: "Open in FHIR DATA: #114 · NUMERFail INR30", exact: true }).click();
    const fhir = page.getByRole("dialog", { name: "Blood-clot prevention in hospital", exact: true }).filter({ hasText: "FHIR Test Data" });
    await expect(fhir).toBeVisible();
    await expect(story).toHaveCount(0);
    await expect(fhir.locator("[aria-current=true]")).toHaveText("114 · did not pass · NUMERFail INR30");
    // Arriving from the Story, the case reads in one sentence; the records stay closed.
    await expect(fhir.locator(":is(.fhirCaseHeader, .fhir-case-header)").getByRole("heading", { level: 3 })).toHaveText("Test patient #114: 1 hospital stay. CMS's answer key says it did not pass.");
    await expect(fhir.locator(":is(.fhirCaseCode, .fhir-case-code)")).toHaveText(/^114 · NUMERFail INR30 · 04048fd6-/);
    await expect(fhir.locator("details.fhirRecords, details.fhir-records")).not.toHaveAttribute("open", "");
    await expect(fhir.locator("details.fhirWhy, details.fhir-why")).toHaveAttribute("open", "");
    await expect(fhir.getByRole("region", { name: "Why it landed here" }).locator(":is(.fhirWhyResult, .fhir-why-result)")).toHaveText("Result: did not pass.");
    // Opened from a list: the way back names that list and returns to it, with the Story under it.
    const backToList = fhir.getByRole("button", { name: "← Back to 33 did not pass", exact: true });
    await expect(backToList).toBeVisible();
    await expect(fhir.getByRole("button", { name: "← Back to Story", exact: true })).toHaveCount(0);
    await backToList.click();
    await expect(fhir).toHaveCount(0);
    await expect(failed).toBeVisible();
    await expect(story).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(failed).toHaveCount(0);
    await closeAll();

    // The 28 list links to the 6 kinds of set-aside.
    await openStory();
    await story.getByRole("button", { name: "28 set aside. Open the list", exact: true }).click();
    await page.getByRole("button", { name: "See the 6 kinds of set-aside, with the exact rules", exact: true }).click();
    await expect(story).toHaveCount(0);
    await expect(page.getByRole("dialog", { name: "VTE Prophylaxis DQM KO" }).filter({ hasText: "Role in the measure" }).getByRole("navigation", { name: "Walkthrough" })).toBeVisible();
    await closeAll();

    // The source link opens the Measure's own rationale.
    await openStory();
    await openStoryMore(story);
    await story.getByRole("button", { name: "From the measure's own rationale", exact: true }).click();
    const why = page.getByRole("dialog", { name: "From the measure's own rationale", exact: true });
    await expect(why.getByText("src/measure/CMS108FHIRVTEProphylaxis.json, line 2064", { exact: true })).toBeVisible();
    await expect(why.locator(".storyRationale, .story-rationale")).toHaveCount(4);
    await expect(why.locator(".storyRationale, .story-rationale").first()).toHaveText(/^The estimated annual incidence of deep-vein thrombosis \(DVT\) and pulmonary embolism \(PE\)/);
    await page.keyboard.press("Escape");
    await expect(why).toHaveCount(0);
    await expect(story).toBeVisible();

    // The rules line opens "What's in the box"; "Why one differs" opens CONFIG on that tab.
    await openStoryMore(story);
    await story.getByRole("button", { name: "The cover sheet, 7 rule files and 53 code lists are what the computer uses to sort each stay.", exact: true }).click();
    await expect(story).toHaveCount(0);
    await expect(page.getByRole("dialog", { name: "Blood-clot prevention in hospital", exact: true }).filter({ hasText: "What's in the box" })).toBeVisible();
    await closeAll();
    await openStory();
    await openStoryMore(story);
    await story.getByRole("button", { name: "Why one differs", exact: true }).click();
    const config = page.getByRole("dialog", { name: "Blood-clot prevention in hospital", exact: true }).filter({ hasText: "Evaluation Configuration" });
    await expect(config.getByRole("tab", { name: "Why 139 of 140" })).toHaveAttribute("aria-selected", "true");
    await closeAll();
    await openMore(page);
    await page.getByRole("button", { name: "Open VTE Prophylaxis DQM KO evaluation configuration", exact: true }).click();
    await expect(config.getByRole("tab", { name: "Settings" })).toHaveAttribute("aria-selected", "true");
    await closeAll();

    // Narrow screens: the same steps as a vertical list, with 77 and 33 side by side; nothing scrolls sideways.
    await page.setViewportSize({ width: 600, height: 1000 });
    await openStory();
    const stacked = await steps.locator(":scope > li").evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().top)));
    expect(stacked.every((top, index) => index === 0 || top > stacked[index - 1]), `stacked: ${stacked}`).toBe(true);
    const fork = steps.locator(":is(.storyFork, .story-fork) > *");
    await expect(fork).toHaveCount(2);
    const [passedBox, notPassedBox] = [await fork.nth(0).boundingBox(), await fork.nth(1).boundingBox()];
    expect(Math.round(passedBox.y)).toBe(Math.round(notPassedBox.y));
    expect(notPassedBox.x).toBeGreaterThan(passedBox.x + passedBox.width - 1);
    expect(await sideways(body)).toBeLessThanOrEqual(0);
    await story.getByRole("button", { name: "33 did not pass. Open the list", exact: true }).click();
    expect(await sideways(page.locator(".storyListBody, .story-list-body"))).toBeLessThanOrEqual(0);

    // Back from FHIR DATA lands where the reader was: "More about this" as it was, the list, and the same scroll in both.
    await page.keyboard.press("Escape");
    await openStoryMore(story);
    await body.evaluate((element) => { element.scrollTop = element.scrollHeight; });
    await story.getByRole("button", { name: "33 did not pass. Open the list", exact: true }).click();
    const narrowList = page.getByRole("dialog", { name: "33 stays did not pass (31 test patients)", exact: true });
    await expect(narrowList).toBeVisible();
    // Where the Story stands when the reader leaves (clicking 33 may have scrolled it a little).
    const storyScroll = await body.evaluate((element) => element.scrollTop);
    expect(storyScroll).toBeGreaterThan(0);
    const listBody = narrowList.locator(".storyListBody, .story-list-body");
    const openCase = narrowList.getByRole("button", { name: "Open in FHIR DATA: #114 · NUMERFail INR30", exact: true });
    await openCase.scrollIntoViewIfNeeded();
    const listScroll = await listBody.evaluate((element) => element.scrollTop);
    expect(listScroll).toBeGreaterThan(0);
    await openCase.click();
    await fhir.getByRole("button", { name: "← Back to 33 did not pass", exact: true }).click();
    await expect(narrowList).toBeVisible();
    expect(Math.abs(await listBody.evaluate((element) => element.scrollTop) - listScroll)).toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape");
    await expect(narrowList).toHaveCount(0);
    await expect(story.getByRole("button", { name: "More about this", exact: true })).toHaveAttribute("aria-expanded", "true");
    expect(Math.abs(await body.evaluate((element) => element.scrollTop) - storyScroll)).toBeLessThanOrEqual(1);
    expect(pageErrors).toEqual([]);
  });

  test(`${edition} What's in the box explains the cover sheet, the 7 rule files and the code lists in plain words, each row opening its lines or the code lists`, async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    const story = page.getByRole("dialog", { name: "Blood-clot prevention in hospital", exact: true }).filter({ hasText: "Story" });
    const panel = page.getByRole("dialog", { name: "Blood-clot prevention in hospital", exact: true }).filter({ hasText: "What's in the box" });
    const counted = panel.getByRole("list", { name: "What's in the box, from the cover sheet to the code lists" });
    const notCounted = panel.getByRole("list", { name: "Packaged, but not used for counting" });
    const rows = panel.locator(":is(.ruleFilesRows, .rule-files-rows) > li");
    const openPanel = async () => {
      await page.goto(url);
      await page.waitForFunction(() => Boolean(window.FDOBench?.access));
      await page.getByRole("button", { name: "Start here with VTE Prophylaxis DQM KO", exact: true }).click();
      await openStoryMore(story);
      await story.getByRole("button", { name: "The cover sheet, 7 rule files and 53 code lists are what the computer uses to sort each stay.", exact: true }).click();
      await expect(panel).toBeVisible();
    };
    // [label, small name, uses it for, without it, lines title, first lines block]; the code lists open CONFIG instead.
    const ROWS = [
      ["Cover sheet: the Measure file", "CMS108FHIRVTEProphylaxis.json (Measure)", "the measure's name and year, which rule file to start from, which 4 rules make the fraction, and that it counts hospital stays", "the program stops before it starts: it doesn't know which rules to run or what to count.", "measure:2066-2158", "Cited lines: src/measure/CMS108FHIRVTEProphylaxis.json:2066-2158"],
      ["This measure's own rules", "CMS108FHIRVTEProphylaxis", "who counts, the 6 exclusions, and the ways a stay passes", "there is no measure.", "Initial Population", "Defined at: src/cql/CMS108FHIRVTEProphylaxis.cql:69-70"],
      ["Blood-clot rules", "VTE", "the starting list of adult hospital stays with no clot or pregnancy", "there is nothing to count.", "Encounter With Age Range And Without VTE Diagnosis Or Obstetrical Conditions", "Defined at: src/cql/VTE.cql:31-33"],
      ["Joint Commission rules, mostly stroke and comfort care", "TJCOverall", "only the \"day of or day after\" timing rule", "on-time checks fail.", "calendarDayOfOrDayAfter", "Defined at: src/cql/TJCOverall.cql:55-56"],
      ["Hospital-stay rules", "CQMCommon", "length of stay, ICU location, main diagnosis, the full hospitalization", "no stays can be found at all.", "lengthInDays", "Defined at: src/cql/CQMCommon.cql:69-70"],
      ["Health-record helpers", "QICoreCommon", "time spans, earliest time, links between records, status codes like \"ruled out\"", "times can't be compared and ruled-out diagnoses can't be skipped.", "toInterval", "Defined at: src/cql/QICoreCommon.cql:362-375"],
      ["Data readers", "FHIRHelpers", "turning recorded dates, codes and amounts into values the rules can compare, added automatically 396 times", "nothing can be read.", "ToConcept", "Defined at: src/cql/FHIRHelpers.cql:152"],
      ["Code lists", "valuesets/cms-cutoff-c55c7058", "the lists of medical codes the rules check against (53 lists, CMS's own copies; 3 are cut short at 1,000 codes)", "the program can't check a single patient: no diagnosis, drug or procedure can be recognised.", null, null],
      ["Reporting details: race, ethnicity, sex, payer", "SupplementalDataElements", "passing these details along; no count uses them", "no count depends on it, but the measure won't load.", "SDE Ethnicity", "Defined at: src/cql/SupplementalDataElements.cql:23-28"],
    ];

    await openPanel();
    await expect(panel.locator(".ruleFilesIntro, .rule-files-intro")).toHaveText("1 cover sheet says what to count. 1 file has this measure's own rules; the other 6 hold shared rules, from the most specific (blood clots) to the most general (reading any health record). 53 code lists say which medical codes count.");
    await expect(panel.locator(".ruleFilesNote, .rule-files-note")).toHaveText([
      "CMS doesn't document why the rules are split this way; this is what the files show.",
      "Remove the cover sheet, any one rule file or the code lists, and the measure won't run. 'Without it' says what depends on each.",
    ]);
    await expect(rows.locator(":is(.ruleFilesHead, .rule-files-head) strong")).toHaveText(ROWS.map((row) => row[0]));
    await expect(rows.locator(":is(.ruleFilesHead, .rule-files-head) small")).toHaveText(ROWS.map((row) => row[1]));
    // The cover sheet first; the 6 used for counting keep the specific-to-general order; the code lists next; SupplementalDataElements last, below a divider.
    await expect(counted.locator(":scope > li :is(.ruleFilesHead, .rule-files-head) small")).toHaveText(ROWS.slice(0, 8).map((row) => row[1]));
    await expect(notCounted.locator(":scope > li :is(.ruleFilesHead, .rule-files-head) small")).toHaveText(["SupplementalDataElements"]);
    const divider = panel.locator(".ruleFilesDivider, .rule-files-divider");
    await expect(divider).toHaveText("Packaged, but not used for counting");
    const [lastCounted, dividerBox, sdeBox] = await Promise.all([counted.locator(":scope > li").last().boundingBox(), divider.boundingBox(), notCounted.locator(":scope > li").first().boundingBox()]);
    expect(dividerBox.y).toBeGreaterThanOrEqual(lastCounted.y + lastCounted.height - 1);
    expect(sdeBox.y).toBeGreaterThanOrEqual(dividerBox.y + dividerBox.height - 1);
    expect(await divider.evaluate((element) => getComputedStyle(element).borderTopStyle)).toBe("solid");
    await expect(rows.locator(":is(.ruleFilesPart, .rule-files-part)")).toHaveText(ROWS.flatMap((row) => [`CMS108 uses it for: ${row[2]}`, `Without it: ${row[3]}`]));
    await expect(rows.getByRole("button")).toHaveText(ROWS.map((row) => row[4] ? "see the exact lines" : "see the code lists"));
    // The run line closes the panel, below the last row.
    const runLine = panel.locator(".ruleFilesRun, .rule-files-run");
    await expect(runLine).toHaveText("To get the rate, a program runs these rules on each test patient's records and reports where each stay lands. Adding those up gives the rate.");
    const [lastRow, runBox] = await Promise.all([rows.last().boundingBox(), runLine.boundingBox()]);
    expect(runBox.y).toBeGreaterThanOrEqual(lastRow.y + lastRow.height - 1);
    const panelText = (await panel.locator(".ruleFilesBody, .rule-files-body").innerText()).replace(/\b(CMS108FHIRVTEProphylaxis|FHIRHelpers)\b/g, "");
    expect(panelText).not.toMatch(/\bCQL\b|\bELM\b|FHIR|MeasureReport|populationBasis/);
    const overflow = await panel.locator(".ruleFilesBody, .rule-files-body").evaluate((element) => element.scrollWidth - element.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    const roles = page.getByRole("dialog", { name: "VTE Prophylaxis DQM KO" }).filter({ hasText: "Role in the measure" });
    for (const [, library, , , title, defined] of ROWS.filter((row) => row[4])) {
      await openPanel();
      await panel.getByRole("button", { name: `see the exact lines: ${library}`, exact: true }).click();
      await expect(panel).toHaveCount(0);
      await expect(roles).toBeVisible();
      await expect(roles.getByRole("heading", { name: title, exact: true })).toBeVisible();
      await expect(roles.getByRole("region", { name: defined, exact: true })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }

    // The card's header row opens the same panel: first button under "More details", which sits right after Start here.
    await page.goto(url);
    await page.waitForFunction(() => Boolean(window.FDOBench?.access));
    const doorButtons = await page.getByRole("button", { name: "Start here with VTE Prophylaxis DQM KO", exact: true }).locator("xpath=..").locator(":scope > button").evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label")));
    expect(doorButtons.indexOf("More details for VTE Prophylaxis DQM KO")).toBe(doorButtons.indexOf("Start here with VTE Prophylaxis DQM KO") + 1);
    await openMore(page);
    const boxButton = page.getByRole("button", { name: "Open What's in the box for VTE Prophylaxis DQM KO", exact: true });
    await expect(boxButton).toHaveText(/^What's in the box$/i);
    const headerButtons = await boxButton.locator("xpath=..").locator(":scope > button").evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label")));
    expect(headerButtons[0]).toBe("Open What's in the box for VTE Prophylaxis DQM KO");
    await boxButton.click();
    await expect(panel).toBeVisible();
    await expectTitled(panel);
    await expect(rows).toHaveCount(ROWS.length);
    await expect(panel.locator(".ruleFilesIntro, .rule-files-intro")).toHaveText(/^1 cover sheet says what to count\./);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // "see the code lists" opens CONFIG on its Value sets tab.
    await openPanel();
    await panel.getByRole("button", { name: "see the code lists", exact: true }).click();
    await expect(panel).toHaveCount(0);
    const config = page.getByRole("dialog", { name: "Blood-clot prevention in hospital", exact: true }).filter({ hasText: "Evaluation Configuration" });
    await expect(config.getByRole("tab", { name: "Value sets" })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Narrow screens: the link drops under the row's text; nothing scrolls sideways.
    await page.setViewportSize({ width: 600, height: 1000 });
    await openPanel();
    const first = rows.first();
    const [textBox, linkBox] = await Promise.all([first.locator(".ruleFilesText, .rule-files-text").boundingBox(), first.getByRole("button").boundingBox()]);
    expect(linkBox.y).toBeGreaterThanOrEqual(textBox.y + textBox.height - 1);
    expect(await panel.locator(".ruleFilesBody, .rule-files-body").evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
    expect(pageErrors).toEqual([]);
  });
}
