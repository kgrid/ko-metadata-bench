import { expect, test } from "@playwright/test";

for (const [edition, url] of [
  ["server", "http://127.0.0.1:3100/"],
  ["standalone", new URL("../outputs/Knowledge-Object-Workbench.html", import.meta.url).href],
]) {
  test(`${edition} exposes the CMS108 files, Overview and Logic graphics, and core metadata without a KA or Runner`, async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.goto(url);
    await page.waitForFunction(() => Boolean(window.FDOBench?.access));
    await expect(page.getByRole("heading", { name: "Knowledge Objects", exact: true })).toBeVisible();
    await expect(page.getByText("Instrument set: 1 embedded knowledge object", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Knowledge Assembly", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^VTE Prophylaxis DQM KO Runner unavailable$/ })).toBeDisabled();
    for (const [kind, heading] of [["overview", "Knowledge Object Overview"], ["logic", "Knowledge Object Logic"]]) {
      const graphicButton = page.getByRole("button", { name: `Open VTE Prophylaxis DQM KO ${kind}`, exact: true });
      await expect(graphicButton).toBeVisible();
      await graphicButton.click();
      const dialog = page.getByRole("dialog").filter({ hasText: heading });
      await expect(dialog).toBeVisible();
      await expect(dialog.locator("img")).toHaveJSProperty("complete", true);
      await expect.poll(() => dialog.locator("img").evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
    }
    await page.getByRole("button", { name: /^Open VTE Prophylaxis DQM KO files$/ }).click();

    const picker = page.getByLabel("Browse files");
    await expect(picker.locator("option")).toHaveCount(1303);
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
    await page.getByRole("button", { name: "Open VTE Prophylaxis DQM KO FHIR test data", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "VTE Prophylaxis DQM KO" }).filter({ hasText: "FHIR Test Data" });
    await expect(dialog).toBeVisible();
    const caseButtons = dialog.getByRole("navigation", { name: "Test cases" }).getByRole("button");
    await expect(caseButtons).toHaveCount(140);
    await expect(dialog.getByText("140 of 140 test cases", { exact: true })).toBeVisible();
    await dialog.getByRole("searchbox", { name: "Search test cases" }).fill("b0932ba4");
    await expect(caseButtons).toHaveCount(1);
    await expect(dialog.getByText("1 of 140 test cases", { exact: true })).toBeVisible();
    await caseButtons.first().click();
    await expect(dialog.getByRole("heading", { name: "128 · DENXPass SCIPGenSurgRank1ProRvltDTDrgEnc" })).toBeVisible();

    const expected = dialog.getByRole("region", { name: "Expected test result" });
    await expect(expected.getByRole("heading", { name: "Expected test result (what CMS says the answer should be; not an input to the measure)" })).toBeVisible();
    for (const [label, count] of [["Initial Population", "1"], ["Denominator", "1"], ["Denominator Exclusions", "1"], ["Numerator", "0"]]) {
      await expect(expected.locator("dl > div").filter({ has: page.getByText(label, { exact: true }) }).locator("dd")).toHaveText(count);
    }
    await expect(dialog.getByRole("heading", { name: "CMS test description (as written)" })).toBeVisible();
    await expect(dialog.getByText("SCIP_ principal GenSurg with procedure datetime DuringEnc", { exact: true })).toBeVisible();
    await expect(dialog.getByRole("table", { name: "Encounters" }).getByRole("cell", { name: "2026-09-02T06:00:00.000+00:00", exact: true })).toBeVisible();
    await expect(expected.locator(".fhirOutcome, .fhir-outcome")).toHaveText("Expected outcome, per hospital stay (from the counts above): 1 stay: 0 met, 1 left out, 0 not met");
    await expect(caseButtons.first().locator(".fhirCaseOutcome, .fhir-case-outcome")).toHaveText("1 stay: 0 met, 1 left out, 0 not met");

    await dialog.getByRole("tab", { name: "Resources" }).click();
    await expect(dialog.locator(".fhirInventory h4, .fhir-inventory h4")).toHaveText(["Patient 1", "Encounter 1", "Procedure 1", "Claim 1", "Coverage 1", "Organization 1", "Practitioner 1"]);
    await expect(dialog.getByText(/MeasureReport\//)).toHaveCount(0);
    await dialog.getByRole("button", { name: /^Procedure\/31285a8f/ }).click();
    const detail = dialog.getByRole("article", { name: "Procedure/31285a8f-1076-43a5-8b99-2d1c33464bf4" });
    await expect(detail.getByRole("table", { name: "Codes" }).getByRole("cell", { name: "0F150D3", exact: true })).toBeVisible();
    await expect(detail.getByText("Raw JSON (as in the file)")).toBeVisible();
    await detail.getByRole("button", { name: "Patient/b0932ba4-4dfc-43ad-aa67-fbaee9638d3b", exact: true }).click();
    await expect(dialog.getByRole("article", { name: "Patient/b0932ba4-4dfc-43ad-aa67-fbaee9638d3b" })).toBeVisible();

    // Two-stay cases are shown stay by stay (CMS108 counts hospital stays).
    for (const [title, heading, counts, outcome] of [
      ["TestMultipleOccur2inNum", "95 · NUMERPass TestMultipleOccur2inNum", ["2", "2", "0", "2"], "2 stays: 2 met, 0 left out, 0 not met"],
      ["TestMultipleOccur1inExcl1inNum", "97 · NUMERPass TestMultipleOccur1inExcl1inNum", ["2", "2", "1", "1"], "2 stays: 1 met, 1 left out, 0 not met"],
    ]) {
      await dialog.getByRole("searchbox", { name: "Search test cases" }).fill(title);
      await expect(caseButtons).toHaveCount(1);
      await expect(caseButtons.first().locator(".fhirCaseOutcome, .fhir-case-outcome")).toHaveText(outcome);
      await caseButtons.first().click();
      await expect(dialog.getByRole("heading", { name: heading })).toBeVisible();
      await expect(expected.locator("dl > div dd")).toHaveText(counts);
      await expect(expected.locator(".fhirOutcome, .fhir-outcome")).toHaveText(`Expected outcome, per hospital stay (from the counts above): ${outcome}`);
    }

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
    await page.getByRole("button", { name: "Open VTE Prophylaxis DQM KO evaluation configuration", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "VTE Prophylaxis DQM KO" }).filter({ hasText: "Evaluation Configuration" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("tab")).toHaveText(["Settings", "Value sets", "Why 139 of 140", "Full VSAC access"]);
    await expect(dialog.getByRole("tab", { name: "Settings" })).toHaveAttribute("aria-selected", "true");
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
    await expect(dialog.locator("input[type=file], select")).toHaveCount(0);
    await dialog.getByRole("textbox", { name: "Look up a code" }).fill("0F150D3");
    await dialog.getByRole("button", { name: "Look up", exact: true }).click();
    await expect(dialog.getByText("0F150D3 is not listed in any of the 53 included value sets.")).toBeVisible();
    await expect(dialog.getByText("General Surgery: not among the 1,000 codes this copy lists of 3,608; absence here does not show the code is outside the full value set.")).toBeVisible();
    await dialog.getByRole("searchbox", { name: "Search value sets" }).fill("General Surgery");
    await expect(dialog.getByText("1 of 53 value sets", { exact: true })).toBeVisible();
    await expect(dialog.getByRole("table", { name: "Included value sets" }).getByRole("row")).toHaveCount(2);

    await dialog.getByRole("tab", { name: "Why 139 of 140" }).click();
    await expect(dialog.getByText("ICD-10-PCS 0F150D3", { exact: false }).first()).toBeVisible();
    await dialog.getByRole("tab", { name: "Full VSAC access" }).click();
    await expect(dialog.getByText("dqm.vs.20251117.json", { exact: true }).first()).toBeVisible();
    await expect(dialog.getByRole("cell", { name: "23eb88b3723c9eacf05d816d2b243bc058b2e04cb328996421bfcc9720eb978b" })).toBeVisible();

    await dialog.getByRole("tab", { name: "Why 139 of 140" }).click();
    await dialog.getByRole("button", { name: /^Open this case in FHIR DATA: Case 128/ }).click();
    const fhir = page.getByRole("dialog", { name: "VTE Prophylaxis DQM KO" }).filter({ hasText: "FHIR Test Data" });
    await expect(fhir).toBeVisible();
    await expect(fhir.getByRole("heading", { name: "128 · DENXPass SCIPGenSurgRank1ProRvltDTDrgEnc" })).toBeVisible();
    await expect(fhir.locator("[aria-current=true]")).toContainText("128 · DENXPass SCIPGenSurgRank1ProRvltDTDrgEnc");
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
    const sources = roles.getByRole("button", { name: "Show sources", exact: true });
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
    await expect(sde).toContainText("no (calculateSDEs: false at src/cli/evaluation-config.json:10, passed to the engine at cli:259)");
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
    const config = page.getByRole("dialog", { name: "VTE Prophylaxis DQM KO" }).filter({ hasText: "Evaluation Configuration" });
    await expect(config.getByRole("tab", { name: "Value sets" })).toHaveAttribute("aria-selected", "true");
    await expect(config.getByRole("searchbox", { name: "Search value sets" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });

  test(`${edition} Start here shows CMS108 as one row of steps, each part opening its detail`, async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    const story = page.getByRole("dialog", { name: "VTE Prophylaxis DQM KO" }).filter({ hasText: "Story" });
    const openStory = async () => {
      await page.goto(url);
      await page.waitForFunction(() => Boolean(window.FDOBench?.access));
      await page.getByRole("button", { name: "Start here with VTE Prophylaxis DQM KO", exact: true }).click();
      await expect(story).toBeVisible();
    };
    const steps = story.getByRole("list", { name: "From test patients to the rate" });
    const closeAll = async () => { await page.keyboard.press("Escape"); await expect(page.getByRole("dialog")).toHaveCount(0); };

    await page.goto(url);
    await page.waitForFunction(() => Boolean(window.FDOBench?.access));
    const headerButtons = page.locator(".koObjectShade > summary .koShadeGraphic, .ko-object-shade > summary .ko-shade-graphic");
    await expect(headerButtons.first()).toHaveText(/^start here$/i);
    const fill = (locator) => locator.evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(await fill(headerButtons.first())).toBe("rgb(29, 29, 31)");
    expect(await fill(page.getByRole("button", { name: "Open VTE Prophylaxis DQM KO FHIR test data", exact: true }))).toBe("rgb(255, 255, 255)");

    await openStory();
    await expect(story.getByText("Of hospital patients who needed blood-clot prevention, how many got it?", { exact: true })).toBeVisible();
    await expect(steps.locator(":scope > li strong")).toHaveText(["140", "138", "− 28", "110", "77", "= 70%"]);
    await expect(steps.locator(":scope > li :is(.storyStepCard, .story-step-card) span")).toHaveText(["test patients", "hospital stays", "excused", "needed prevention", "got it"]);
    await expect(steps.locator(".storyNote, .story-note")).toHaveText(["7 aren't in the measure; 5 have two stays", "or a documented reason it wasn't needed or given", "77 of 110"]);
    await expect(story.locator(".storyLine, .story-line")).toHaveText([
      "The rules (1 measure file + 6 shared helpers + code lists) decide where each stay lands.",
      "We ran the rules ourselves: same answer for 139 of 140 patients. Why one differs",
    ]);
    await expect(story.getByText("These are test patients, so 70% says nothing about real care.", { exact: true })).toBeVisible();
    await expect(story.locator(".storyBox, .story-box, table")).toHaveCount(0);
    await expect(story.getByText(/full VSAC/)).toHaveCount(0);
    expect(await story.innerText()).not.toMatch(/\bCQL\b|\bELM\b|FHIR|MeasureReport|populationBasis/);
    // Clickable: 140, 28, 110, 77 and the two links; 138 and the rate are not.
    await expect(steps.getByRole("button")).toHaveText(["140test patients", "− 28excused", "110needed prevention", "77got it"]);
    const tops = await steps.locator(":scope > li").evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().top)));
    expect(new Set(tops).size, `one row: ${tops}`).toBe(1);

    await steps.getByRole("button", { name: "140 test patients. Open the test patients", exact: true }).click();
    await expect(story).toHaveCount(0);
    await expect(page.getByRole("dialog", { name: "VTE Prophylaxis DQM KO" }).filter({ hasText: "FHIR Test Data" })).toBeVisible();
    await closeAll();

    await page.getByRole("button", { name: "Start here with VTE Prophylaxis DQM KO", exact: true }).click();
    await steps.getByRole("button", { name: "28 excused. Open the 6 exclusions", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "VTE Prophylaxis DQM KO" }).filter({ hasText: "Role in the measure" }).getByRole("navigation", { name: "Walkthrough" })).toBeVisible();
    await closeAll();

    await page.getByRole("button", { name: "Start here with VTE Prophylaxis DQM KO", exact: true }).click();
    await story.getByRole("button", { name: "Why one differs", exact: true }).click();
    const config = page.getByRole("dialog", { name: "VTE Prophylaxis DQM KO" }).filter({ hasText: "Evaluation Configuration" });
    await expect(config.getByRole("tab", { name: "Why 139 of 140" })).toHaveAttribute("aria-selected", "true");
    await closeAll();
    await page.getByRole("button", { name: "Open VTE Prophylaxis DQM KO evaluation configuration", exact: true }).click();
    await expect(config.getByRole("tab", { name: "Settings" })).toHaveAttribute("aria-selected", "true");
    await closeAll();

    // 110, 77 and the rules line each open the 7 rule files panel.
    const ruleFiles = page.getByRole("dialog", { name: "VTE Prophylaxis DQM KO" }).filter({ hasText: "Rule files" });
    for (const open of [
      () => steps.getByRole("button", { name: "110 needed prevention. Open the rules", exact: true }).click(),
      () => steps.getByRole("button", { name: "77 got it. Open the rules", exact: true }).click(),
      () => story.getByRole("button", { name: "The rules (1 measure file + 6 shared helpers + code lists) decide where each stay lands.", exact: true }).click(),
    ]) {
      await openStory();
      await open();
      await expect(story).toHaveCount(0);
      await expect(ruleFiles).toBeVisible();
      await expect(ruleFiles.getByRole("list", { name: "Rule files, from this measure's own to the most general" }).locator(":scope > li")).toHaveCount(6);
      await expect(ruleFiles.getByRole("list", { name: "Packaged, but not used for counting" }).locator(":scope > li")).toHaveCount(1);
      await closeAll();
    }

    // Narrow screens: the same steps as a vertical list.
    await page.setViewportSize({ width: 600, height: 1000 });
    await openStory();
    const stacked = await steps.locator(":scope > li").evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().top)));
    expect(stacked.every((top, index) => index === 0 || top > stacked[index - 1]), `stacked: ${stacked}`).toBe(true);
    expect(pageErrors).toEqual([]);
  });

  test(`${edition} rule files panel explains the 7 files in plain words, each row opening its exact lines`, async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    const story = page.getByRole("dialog", { name: "VTE Prophylaxis DQM KO" }).filter({ hasText: "Story" });
    const panel = page.getByRole("dialog", { name: "VTE Prophylaxis DQM KO" }).filter({ hasText: "Rule files" });
    const counted = panel.getByRole("list", { name: "Rule files, from this measure's own to the most general" });
    const notCounted = panel.getByRole("list", { name: "Packaged, but not used for counting" });
    const rows = panel.locator(":is(.ruleFilesRows, .rule-files-rows) > li");
    const openPanel = async () => {
      await page.goto(url);
      await page.waitForFunction(() => Boolean(window.FDOBench?.access));
      await page.getByRole("button", { name: "Start here with VTE Prophylaxis DQM KO", exact: true }).click();
      await story.getByRole("button", { name: "The rules (1 measure file + 6 shared helpers + code lists) decide where each stay lands.", exact: true }).click();
      await expect(panel).toBeVisible();
    };
    const ROWS = [
      ["This measure's own rules", "CMS108FHIRVTEProphylaxis", "who counts, the 6 exclusions, and the ways a stay passes", "there is no measure.", "Initial Population", "Defined at: src/cql/CMS108FHIRVTEProphylaxis.cql:69-70"],
      ["Blood-clot rules", "VTE", "the starting list of adult hospital stays with no clot or pregnancy", "there is nothing to count.", "Encounter With Age Range And Without VTE Diagnosis Or Obstetrical Conditions", "Defined at: src/cql/VTE.cql:31-33"],
      ["Joint Commission rules, mostly stroke and comfort care", "TJCOverall", "only the \"day of or day after\" timing rule", "on-time checks fail.", "calendarDayOfOrDayAfter", "Defined at: src/cql/TJCOverall.cql:55-56"],
      ["Hospital-stay rules", "CQMCommon", "length of stay, ICU location, main diagnosis, the full hospitalization", "no stays can be found at all.", "lengthInDays", "Defined at: src/cql/CQMCommon.cql:69-70"],
      ["Health-record helpers", "QICoreCommon", "time spans, earliest time, links between records, status codes like \"ruled out\"", "times can't be compared and ruled-out diagnoses can't be skipped.", "toInterval", "Defined at: src/cql/QICoreCommon.cql:362-375"],
      ["Data readers", "FHIRHelpers", "turning recorded dates, codes and amounts into values the rules can compare, added automatically 396 times", "nothing can be read.", "ToConcept", "Defined at: src/cql/FHIRHelpers.cql:152"],
      ["Reporting details: race, ethnicity, sex, payer", "SupplementalDataElements", "passing these details along; no count uses them", "no count depends on it, but the measure won't load.", "SDE Ethnicity", "Defined at: src/cql/SupplementalDataElements.cql:23-28"],
    ];

    await openPanel();
    await expect(panel.locator(".ruleFilesIntro, .rule-files-intro")).toHaveText("1 file has this measure's own rules. The other 6 hold shared rules, from the most specific (blood clots) to the most general (reading any health record).");
    await expect(panel.locator(".ruleFilesNote, .rule-files-note")).toHaveText([
      "CMS doesn't document why the rules are split this way; this is what the files show.",
      "Remove any one file and the measure won't run, because this measure's file loads all 6. 'Without it' says which results depend on that file.",
    ]);
    await expect(rows.locator(":is(.ruleFilesHead, .rule-files-head) strong")).toHaveText(ROWS.map((row) => row[0]));
    await expect(rows.locator(":is(.ruleFilesHead, .rule-files-head) small")).toHaveText(ROWS.map((row) => row[1]));
    // The 6 used for counting keep the specific-to-general order; SupplementalDataElements comes last, below a divider.
    await expect(counted.locator(":scope > li :is(.ruleFilesHead, .rule-files-head) small")).toHaveText(ROWS.slice(0, 6).map((row) => row[1]));
    await expect(notCounted.locator(":scope > li :is(.ruleFilesHead, .rule-files-head) small")).toHaveText(["SupplementalDataElements"]);
    const divider = panel.locator(".ruleFilesDivider, .rule-files-divider");
    await expect(divider).toHaveText("Packaged, but not used for counting");
    const [lastCounted, dividerBox, sdeBox] = await Promise.all([counted.locator(":scope > li").last().boundingBox(), divider.boundingBox(), notCounted.locator(":scope > li").first().boundingBox()]);
    expect(dividerBox.y).toBeGreaterThanOrEqual(lastCounted.y + lastCounted.height - 1);
    expect(sdeBox.y).toBeGreaterThanOrEqual(dividerBox.y + dividerBox.height - 1);
    expect(await divider.evaluate((element) => getComputedStyle(element).borderTopStyle)).toBe("solid");
    await expect(rows.locator(":is(.ruleFilesPart, .rule-files-part)")).toHaveText(ROWS.flatMap((row) => [`CMS108 uses it for: ${row[2]}`, `Without it: ${row[3]}`]));
    await expect(rows.getByRole("button")).toHaveText(Array(7).fill("see the exact lines"));
    const panelText = (await panel.locator(".ruleFilesBody, .rule-files-body").innerText()).replace(/\b(CMS108FHIRVTEProphylaxis|FHIRHelpers)\b/g, "");
    expect(panelText).not.toMatch(/\bCQL\b|\bELM\b|FHIR|MeasureReport|populationBasis/);
    const overflow = await panel.locator(".ruleFilesBody, .rule-files-body").evaluate((element) => element.scrollWidth - element.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    const roles = page.getByRole("dialog", { name: "VTE Prophylaxis DQM KO" }).filter({ hasText: "Role in the measure" });
    for (const [, library, , , title, defined] of ROWS) {
      await openPanel();
      await panel.getByRole("button", { name: `see the exact lines: ${library}`, exact: true }).click();
      await expect(panel).toHaveCount(0);
      await expect(roles).toBeVisible();
      await expect(roles.getByRole("heading", { name: title, exact: true })).toBeVisible();
      await expect(roles.getByRole("region", { name: defined, exact: true })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }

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
