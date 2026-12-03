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

    await dialog.getByRole("tab", { name: "Resources" }).click();
    await expect(dialog.locator(".fhirInventory h4, .fhir-inventory h4")).toHaveText(["Patient 1", "Encounter 1", "Procedure 1", "Claim 1", "Coverage 1", "Organization 1", "Practitioner 1"]);
    await expect(dialog.getByText(/MeasureReport\//)).toHaveCount(0);
    await dialog.getByRole("button", { name: /^Procedure\/31285a8f/ }).click();
    const detail = dialog.getByRole("article", { name: "Procedure/31285a8f-1076-43a5-8b99-2d1c33464bf4" });
    await expect(detail.getByRole("table", { name: "Codes" }).getByRole("cell", { name: "0F150D3", exact: true })).toBeVisible();
    await expect(detail.getByText("Raw JSON (as in the file)")).toBeVisible();
    await detail.getByRole("button", { name: "Patient/b0932ba4-4dfc-43ad-aa67-fbaee9638d3b", exact: true }).click();
    await expect(dialog.getByRole("article", { name: "Patient/b0932ba4-4dfc-43ad-aa67-fbaee9638d3b" })).toBeVisible();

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
}
