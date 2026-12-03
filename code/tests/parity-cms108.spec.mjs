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
    await expect(picker.locator("option")).toHaveCount(1302);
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
}
