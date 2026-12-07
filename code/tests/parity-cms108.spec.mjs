import { expect, test } from "@playwright/test";

const CAPTIONS = {
  overview: ["One picture of the whole measure: which hospital stays count, what makes a stay pass, and what sets a stay aside.", "How to read this picture: Read top to bottom. The four boxes are the ways a stay passes; any one is enough. The grey chips are the reasons a stay is set aside."],
  logic: ["The same rules as a flowchart, following one test patient (case 66) through them.", "How to read this picture: Start at question 1 and follow the arrows. Questions 3 to 5 are drawn in order, but the rules check them all at once: any one yes is a pass. The bar at the bottom shows which days count as on time."],
};

// The result bar's geometry, colours and labels, read from the page (both editions' class names).
const barFacts = (bar) => bar.evaluate((root) => {
  const pick = (scope, server, standalone) => scope.querySelector(`:is(.${server}, .${standalone})`);
  const rect = (element) => { const box = element.getBoundingClientRect(); return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width }; };
  const kinds = [["excused", "excused"], ["met", "met"], ["notMet", "not-met"]];
  const parts = Object.fromEntries(kinds.map(([kind, dashed]) => {
    const segment = pick(root, `resultBar-${kind}`, `result-bar-${dashed}`);
    const fill = pick(segment, "resultBarFill", "result-bar-fill");
    const label = pick(segment, "resultBarLabel", "result-bar-label");
    const text = label.firstElementChild;
    const fillStyle = getComputedStyle(fill), textStyle = getComputedStyle(text), labelStyle = getComputedStyle(label);
    return [kind, {
      segment: rect(segment), fill: rect(fill), text: rect(text),
      below: segment.classList.contains("isBelow") || segment.classList.contains("is-below"),
      clipped: label.scrollWidth > label.clientWidth + 0.5,
      fillColor: fillStyle.backgroundColor, fillImage: fillStyle.backgroundImage, fillBorder: fillStyle.borderTopStyle,
      textColor: labelStyle.color, textBacking: textStyle.backgroundColor,
    }];
  }));
  const top = pick(root, "resultBarBracketTop", "result-bar-bracket-top");
  const bottom = pick(root, "resultBarBracketBottom", "result-bar-bracket-bottom");
  return { parts, segments: rect(pick(root, "resultBarSegments", "result-bar-segments")), top: top && rect(top), bottom: bottom && rect(bottom) };
});
// WCAG contrast of two rgb() colours.
const contrast = (a, b) => {
  const lum = (color) => { const [r, g, b2] = color.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map((value) => { const c = value / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b2; };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
// The bar is honest: passed fills 77/110 of the bar, did not pass the rest; set aside stands apart on the same
// scale; brackets span what they name; every label is whole, inside its segment or directly under it.
const expectHonestBar = async (bar, { minGap = 10 } = {}) => {
  // Measure what is painted: labels are refitted when the bar's width changes, before the next frame.
  await bar.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const { parts, segments, top, bottom } = await barFacts(bar);
  const { excused, met, notMet } = parts;
  expect(Math.abs(met.fill.width - segments.width * 77 / 110), "passed = 77/110 of the bar").toBeLessThanOrEqual(1);
  expect(Math.abs(met.fill.width + notMet.fill.width - segments.width), "passed + did not pass = the bar").toBeLessThanOrEqual(1);
  expect(Math.abs(met.fill.left - segments.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(notMet.fill.right - segments.right)).toBeLessThanOrEqual(1);
  expect(Math.abs(excused.fill.width - segments.width * 28 / 110), "set aside on the same scale").toBeLessThanOrEqual(1);
  expect(met.fill.left - excused.fill.right, "set aside is detached from the bar").toBeGreaterThanOrEqual(minGap);
  {
    expect(Math.abs(top.left - excused.fill.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(top.right - segments.right)).toBeLessThanOrEqual(1);
    expect(top.bottom).toBeLessThanOrEqual(excused.fill.top);
    expect(Math.abs(bottom.left - segments.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(bottom.right - segments.right)).toBeLessThanOrEqual(1);
    // The 110 bracket sits under the checked segments and any label placed under them.
    expect(bottom.top).toBeGreaterThanOrEqual(Math.max(...[met, notMet].map((part) => part.below ? part.text.bottom : part.fill.bottom)));
    if (excused.below) expect(excused.text.right, "the 28 label stays in its own column").toBeLessThanOrEqual(met.fill.left);
  }
  for (const [kind, part] of Object.entries(parts)) {
    if (part.below) {
      expect(part.text.top, `${kind} label directly under its segment`).toBeGreaterThanOrEqual(part.fill.bottom - 0.5);
      expect(part.text.top - part.fill.bottom, `${kind} label directly under its segment`).toBeLessThanOrEqual(6);
      expect(part.text.left).toBeGreaterThanOrEqual(part.segment.left - 0.5);
      expect(part.text.right).toBeLessThanOrEqual(part.segment.right + 0.5);
    } else {
      expect(part.clipped, `${kind} label is not cut off`).toBe(false);
      for (const side of ["left", "top"]) expect(part.text[side], `${kind} label inside its segment`).toBeGreaterThanOrEqual(part.fill[side] - 0.5);
      for (const side of ["right", "bottom"]) expect(part.text[side], `${kind} label inside its segment`).toBeLessThanOrEqual(part.fill[side] + 0.5);
    }
  }
  // Colours: passed ink, did not pass mid grey, set aside plain light grey (no hatching) with a dashed edge.
  expect([met.fillColor, notMet.fillColor]).toEqual(["rgb(29, 29, 31)", "rgb(174, 174, 178)"]);
  expect([excused.fillColor, excused.fillImage]).toEqual(["rgb(229, 229, 234)", "none"]);
  expect(excused.fillBorder).toBe("dashed");
  // AA contrast for every label on what is behind it.
  if (!met.below) expect(contrast(met.textColor, met.fillColor)).toBeGreaterThanOrEqual(4.5);
  if (!notMet.below) expect(contrast(notMet.textColor, notMet.fillColor)).toBeGreaterThanOrEqual(4.5);
  // "28 set aside" is printed in ink straight on the grey: no patch behind it.
  expect(excused.textBacking).toBe("rgba(0, 0, 0, 0)");
  if (!excused.below) { expect(excused.textColor).toBe("rgb(29, 29, 31)"); expect(contrast(excused.textColor, excused.fillColor)).toBeGreaterThanOrEqual(4.5); }
  return parts;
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
  // FHIR DATA's case list: the selected case is highlighted and inside the list's visible area.
  const expectSelectedInView = async (dialog, text) => {
    const nav = dialog.getByRole("navigation", { name: "Test cases" });
    const selected = nav.locator("[aria-current=true]");
    await expect(selected).toHaveText(text);
    await expect(selected).toHaveClass(/\bactive\b/);
    expect(await selected.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(29, 29, 31)");
    await expect.poll(() => nav.evaluate((list) => { const box = list.getBoundingClientRect(), item = list.querySelector("[aria-current=true]").getBoundingClientRect(); return item.top >= box.top - 0.5 && item.bottom <= box.bottom + 0.5; }), { message: `${text} is in view in the list` }).toBe(true);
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
    const cardButtons = () => summary.locator(":scope > button, :scope > :is(.koShadeDoors, .ko-shade-doors) > button, :scope > :is(.koShadeMoreItems, .ko-shade-more-items) > button").evaluateAll((buttons) => buttons.filter((button) => button.checkVisibility()).map((button) => button.getAttribute("aria-label")));
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await expect(more).toHaveText("More details ▸");
    // One plain line under the name, between the name and the buttons.
    const cardLine = summary.locator(":is(.koShadeLine, .ko-shade-line)");
    await expect(cardLine).toHaveText("How hospitals are graded on preventing blood clots during hospital stays.");
    // The title is the measure's plain name; the CMS number and KO name sit under it, small and grey (same values as the dialogs).
    const cardTitle = summary.locator(":is(.koShadeTitle, .ko-shade-title)");
    const cardSubtitle = summary.locator(":is(.koShadeSubtitle, .ko-shade-subtitle)");
    await expect(cardTitle).toHaveText("VTE Prophylaxis DQM KO");
    await expect(cardSubtitle).toHaveText("CMS108");
    // The title is the card's name element (the one the acronym hovers attach to).
    await expect(summary.locator(":scope > strong")).toHaveClass(/koShadeTitle|ko-shade-title/);
    await expect(summary.locator(":scope > strong")).toHaveCount(1);
    const cardStyle = (locator) => locator.evaluate((element) => { const style = getComputedStyle(element); return [style.color, style.fontSize, style.fontWeight].join(" | "); });
    // Type scale: title 17px, grey line 12px, card line 14px (at most 60ch, no lone last word).
    expect(await cardStyle(cardTitle)).toBe("rgb(29, 29, 31) | 17px | 650");
    expect(await cardStyle(cardSubtitle)).toBe("rgb(110, 110, 115) | 12px | 400");
    expect(await cardStyle(cardLine)).toBe("rgb(58, 58, 60) | 14px | 400");
    expect(await cardLine.evaluate((element) => {
      const probe = document.createElement("span");
      probe.style.cssText = "position:absolute;visibility:hidden;display:block;width:60ch;font:inherit";
      element.append(probe);
      const sixtyCh = probe.getBoundingClientRect().width;
      probe.remove();
      return Math.abs(parseFloat(getComputedStyle(element).maxWidth) - sixtyCh) <= 1 && getComputedStyle(element).textWrap.includes("pretty");
    })).toBe(true);
    await expect(page.locator(":is(.koObjectShade, .ko-object-shade)")).toHaveAccessibleName("VTE Prophylaxis DQM KO, CMS108");
    // The acronym hovers are on the title; the grey line has none.
    await expect(cardTitle.locator(".acronymBubbleAnchor")).toHaveText(["VTE", "DQM"]);
    await expect(cardSubtitle.locator(".acronymBubbleAnchor")).toHaveCount(0);
    await cardTitle.locator(".acronymBubbleAnchor").first().hover();
    await expect(page.locator("#active-acronym-bubble")).toHaveText("Venous Thromboembolism");
    await page.mouse.move(0, 0);
    await expect(page.locator("#active-acronym-bubble")).toHaveCount(0);
    const [titleBox, subtitleBox, lineBox, doorTop, moreBox] = [await cardTitle.boundingBox(), await cardSubtitle.boundingBox(), await cardLine.boundingBox(), await summary.getByRole("button", { name: "Start here with VTE Prophylaxis DQM KO", exact: true }).boundingBox(), await more.boundingBox()];
    expect(subtitleBox.y).toBeGreaterThanOrEqual(titleBox.y + titleBox.height - 1);
    expect(lineBox.y).toBeGreaterThanOrEqual(subtitleBox.y + subtitleBox.height - 1);
    expect(doorTop.y).toBeGreaterThanOrEqual(lineBox.y + lineBox.height - 1);
    // START HERE and More details sit left, directly under the card line, on one row.
    for (const box of [titleBox, subtitleBox]) expect(Math.abs(box.x - lineBox.x)).toBeLessThanOrEqual(1);
    // Even rhythm: 4px title → grey line, 10px grey line → card line, 14px card line → buttons; equal top and bottom padding.
    expect(Math.abs(subtitleBox.y - (titleBox.y + titleBox.height) - 4)).toBeLessThanOrEqual(1);
    expect(Math.abs(lineBox.y - (subtitleBox.y + subtitleBox.height) - 10)).toBeLessThanOrEqual(1);
    expect(Math.abs(doorTop.y - (lineBox.y + lineBox.height) - 14)).toBeLessThanOrEqual(1);
    const summaryBox = await summary.boundingBox();
    expect(Math.abs(titleBox.y - summaryBox.y - 14), "14px above the title").toBeLessThanOrEqual(1);
    expect(Math.abs(summaryBox.y + summaryBox.height - (doorTop.y + doorTop.height) - 14), "14px below the buttons").toBeLessThanOrEqual(1);
    // The card line fits on one row at full width.
    expect(lineBox.height).toBeLessThan(2 * 14 * 1.4 - 1);
    // The chevron: one, before the title, centred on its first line; it turns when the card opens.
    const chevron = (element, which) => element.evaluate((node, pseudo) => { const style = getComputedStyle(node, pseudo); return [style.content, style.top, style.height, style.alignItems, style.transform].join(" | "); }, which);
    expect((await chevron(summary, "::before")).startsWith("none")).toBe(true);
    const titleLine = await cardTitle.evaluate((element) => getComputedStyle(element).lineHeight);
    expect(titleLine).toBe("22px");
    expect(await chevron(cardTitle, "::before")).toBe(`"›" | 0px | ${titleLine} | center | matrix(1, 0, 0, 1, 0, 0)`);
    expect(await cardTitle.evaluate((element) => { const style = getComputedStyle(element, "::before"); return [style.left, style.width, style.color, style.fontSize].join(" | "); })).toBe("-16px | 12px | rgb(110, 110, 115) | 18px");
    expect(Math.abs(doorTop.x - lineBox.x), "START HERE lines up with the card line").toBeLessThanOrEqual(1);
    expect(Math.abs(moreBox.y + moreBox.height / 2 - (doorTop.y + doorTop.height / 2))).toBeLessThanOrEqual(1);
    expect(moreBox.x).toBeGreaterThanOrEqual(doorTop.x + doorTop.width);
    expect(moreBox.x - (doorTop.x + doorTop.width)).toBeLessThanOrEqual(8);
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
    expect(Math.abs(firstItemBox.x - doorBox.x), "the opened row lines up on the left too").toBeLessThanOrEqual(1);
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
    const nav = dialog.getByRole("navigation", { name: "Test cases" });
    const caseButtons = nav.getByRole("button");
    await expect(caseButtons).toHaveCount(140);
    await expect(dialog.getByText("140 of 140 test cases", { exact: true })).toBeVisible();
    // Grouped as the Story lists are, under one legend line; the groups add up to 140. The old prefix legend is gone.
    await expect(dialog.locator(":is(.fhirCaseLegend, .fhir-case-legend)")).toHaveText("Test names: IP = in the measure, DENEX = set aside, NUMER = passed; Pass or Fail = whether the case should land there.");
    const GROUPS = [["Testing who's in the measure (IPPass)", 3], ["Testing who's in the measure (IPFail)", 7], ["Testing the set-aside rules (DENEXPass)", 27], ["Testing the set-aside rules (DENEXFail)", 12], ["Testing the ways to pass (NUMERPass)", 76], ["Testing the ways to pass (NUMERFail)", 15]];
    await expect(nav.locator("h4")).toHaveText(GROUPS.map(([name, count]) => `${name}: ${count}`));
    expect(GROUPS.reduce((sum, [, count]) => sum + count, 0)).toBe(140);
    for (const [name, count] of GROUPS) await expect(nav.getByRole("region", { name: `${name}: ${count}`, exact: true }).getByRole("button")).toHaveCount(count);
    await expect(dialog.locator(":is(details.fhirPrefixLegend, details.fhir-prefix-legend)")).toHaveCount(0);
    await expect(dialog.getByText("What the title prefixes mean")).toHaveCount(0);
    await expectSelectedInView(dialog, /^\d+ · /);
    await dialog.getByRole("searchbox", { name: "Search test cases" }).fill("b0932ba4");
    await expect(caseButtons).toHaveCount(1);
    await expect(dialog.getByText("1 of 140 test cases", { exact: true })).toBeVisible();
    // While searching, a heading says how many of its group match; empty groups are hidden.
    await expect(nav.locator("h4")).toHaveText(["Testing the set-aside rules (DENEXPass): 1 of 27"]);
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
      "CMS's description: SCIP_ principal GenSurg with procedure datetime DuringEnc",
      "These are the records the rules read for this patient.",
    ]);
    const facts = dialog.getByRole("region", { name: "What the records say" });
    await expect(facts.locator("li")).toHaveText([
      /^Age at admission: 25 at admission on 2026-09-02 \(born 2001-09-01\) Patient\/b0932ba4 Encounter\/b361588d$/,
      /^Hospital stay in the records: 2026-09-02 to 2026-12-31, 120 calendar days Encounter\/b361588d$/,
      /^Procedure done: Bypass Right Hepatic Duct to Duodenum with Intraluminal Device, Open Approach, on 2026-09-02 · 0F150D3 \(ICD-10-PCS\) not in the included code lists Procedure\/31285a8f$/,
    ]);
    // The codes sit in a small grey tail after the plain line.
    await expect(facts.locator(":is(.fhirFactTail, .fhir-fact-tail)")).toHaveText(["· 0F150D3 (ICD-10-PCS) not in the included code lists"]);
    expect(await facts.locator(":is(.fhirFactTail, .fhir-fact-tail)").evaluate((element) => { const css = getComputedStyle(element); return [css.color, css.fontSize, /monospace|Menlo/.test(css.fontFamily)]; })).toEqual(["rgb(142, 142, 147)", "11px", true]);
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
    // "6 reasons" and "5 ways to pass" are small toggles inside their sentences, closed at first; each sentence stays on one line.
    const stay128 = why.getByRole("group", { name: "Stay 2026-09-02 to 2026-12-31" });
    const reasons = stay128.getByRole("button", { name: "6 reasons", exact: true }), ways = stay128.getByRole("button", { name: "5 ways to pass", exact: true });
    for (const toggle of [reasons, ways]) {
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await expect(page.locator(`#${await toggle.getAttribute("aria-controls")}`)).toBeHidden();
      // One line: the sentence is no taller than the button inside it (one line high).
      const [sentenceHeight, buttonHeight] = await toggle.evaluate((button) => [button.closest("p").getBoundingClientRect().height, button.getBoundingClientRect().height]);
      expect(sentenceHeight, "the sentence stays on one line").toBeLessThan(1.5 * buttonHeight);
    }
    expect(await reasons.evaluate((button) => getComputedStyle(button, "::after").content)).toMatch(/▶/);
    const reasonList = page.locator(`#${await reasons.getAttribute("aria-controls")}`), wayList = page.locator(`#${await ways.getAttribute("aria-controls")}`);
    // By mouse: the KO's 6 plain lines, each with its CQL lines in the grey cite style, under the sentence.
    await reasons.click();
    await expect(reasons).toHaveAttribute("aria-expanded", "true");
    expect(await reasons.evaluate((button) => getComputedStyle(button, "::after").content)).toMatch(/▼/);
    await expect(reasonList.locator("li")).toHaveCount(6);
    await expect(reasonList.locator("li").first()).toHaveText("The stay lasted less than 2 calendar days. main:83-85");
    await expect(reasonList.locator("cite")).toHaveText(["main:83-85", "main:87-94", "main:96-100", "main:102-110", "main:131-134", "main:121-129"]);
    expect(await reasonList.locator("cite").first().evaluate((element) => { const css = getComputedStyle(element); return [css.color, css.fontSize]; })).toEqual(["rgb(142, 142, 147)", "11px"]);
    expect(await reasonList.evaluate((list) => list.previousElementSibling.contains(document.querySelector(`[aria-controls="${list.id}"]`)))).toBe(true);
    // By keyboard: the 5 ways to pass.
    await ways.focus();
    await page.keyboard.press("Enter");
    await expect(ways).toHaveAttribute("aria-expanded", "true");
    await expect(wayList.locator("cite")).toHaveText(["main:170-185", "main:138-142", "main:236-238", "main:284-290", "main:404-406"]);
    await page.keyboard.press("Space");
    await expect(ways).toHaveAttribute("aria-expanded", "false");
    await expect(wayList).toBeHidden();
    await reasons.click();
    await expect(reasonList).toBeHidden();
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
    // #97's facts: each coded fact leads with its code list's name; the codes sit in the grey tail.
    await expect(facts.locator("li").filter({ hasText: /^(Procedure done|Medicine given):/ })).toHaveText([
      /^Procedure done: Comfort Measures, on 2026-04-01 · 133918004 \(SNOMED CT\) Procedure\//,
      /^Medicine given: Warfarin, on 2026-11-01 · warfarin sodium 1 MG Oral Tablet · 855288 \(RxNorm\) MedicationAdministration\//,
    ]);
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
    await expect(facts.locator("li").last()).toHaveText(/^Test: INR, result 3, on 2026-11-01 · 34714-6 \(LOINC\) Observation\/44df2e9f$/);
    // #52: several codes; the one in no included list is marked so in the tail.
    await dialog.getByRole("searchbox", { name: "Search test cases" }).fill("");
    await expectSelectedInView(dialog, "114 · did not pass · NUMERFail INR30");
    await caseButtons.filter({ hasText: /^52 · / }).click();
    await expect(facts.locator("li").filter({ hasText: /^Diagnosis:/ })).toHaveText(/^Diagnosis: Atrial Fibrillation or Flutter, on 2026-10-09 · I48\.0 \(ICD-10-CM\), 5370000 \(SNOMED CT\) · 427\.31 \(http:\/\/hl7\.org\/fhir\/sid\/icd-9-cm\) not in the included code lists Condition\//);
    await expectSelectedInView(dialog, /^52 · /);
    await dialog.getByRole("searchbox", { name: "Search test cases" }).fill("INR30");
    await caseButtons.first().click();
    await facts.getByRole("button", { name: /^Open Observation\/44df2e9f/ }).click();
    await expect(records).toHaveAttribute("open", "");
    await expect(dialog.getByRole("article", { name: /^Observation\/44df2e9f/ })).toBeVisible();
    await expect(dialog.getByRole("tab", { name: "Resource detail" })).toHaveAttribute("aria-selected", "true");

    // Narrow screens: no sideways scroll in the page or in anything shown in the dialog (the closed raw JSON is not shown).
    // #114 on screen, the whole list shown, both of its lists open.
    await dialog.getByRole("searchbox", { name: "Search test cases" }).fill("");
    for (const name of ["6 reasons", "5 ways to pass"]) {
      const toggle = why.getByRole("button", { name, exact: true });
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
    }
    for (const width of [600, 360]) {
      await page.setViewportSize({ width, height: 900 });
      const sideways = await page.evaluate(() => [document.documentElement, ...document.querySelectorAll(".koOverviewDialog, .ko-overview-dialog, .koOverviewDialog *, .ko-overview-dialog *")].filter((element) => { const css = getComputedStyle(element); return element === document.documentElement ? element.scrollWidth > element.clientWidth : element.checkVisibility() && /auto|scroll/.test(css.overflowX) && element.scrollWidth > element.clientWidth + 1; }).map((element) => element.className || element.tagName));
      expect(sideways, `no sideways scroll at ${width}px`).toEqual([]);
    }
    await page.setViewportSize({ width: 1440, height: 900 });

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

  test(`${edition} a single KO card is centred under the Knowledge Objects heading row, one column wide`, async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    const measure = () => page.evaluate(() => {
      const grid = document.querySelector(".koGrid, .ko-grid"), row = document.querySelector(".knowledgeObjectsExercise .viewTitle, .knowledge-objects-exercise .view-title");
      const box = (element) => element.getBoundingClientRect();
      return { cards: grid.children.length, grid: { left: box(grid).left, width: box(grid).width }, card: { left: box(grid.firstElementChild).left, width: box(grid.firstElementChild).width }, rowCentre: box(row).left + box(row).width / 2, gap: parseFloat(getComputedStyle(grid).columnGap), sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(url);
    await page.waitForFunction(() => Boolean(window.FDOBench?.access));
    const wide = await measure();
    expect(wide.cards).toBe(1);
    expect(wide.gap).toBe(14);
    expect(wide.card.width, "at least one column of the two-column grid").toBeGreaterThanOrEqual((wide.grid.width - wide.gap) / 2 - 1);
    expect(wide.card.width, "only as wide as its content needs").toBeLessThanOrEqual((wide.grid.width - wide.gap) / 2 + 40);
    expect(Math.abs(wide.card.left + wide.card.width / 2 - wide.rowCentre), "centred on the heading row").toBeLessThanOrEqual(1);
    expect(Math.abs(wide.card.left + wide.card.width / 2 - (wide.grid.left + wide.grid.width / 2))).toBeLessThanOrEqual(1);
    expect(wide.sideways).toBeLessThanOrEqual(0);
    // Opening the card does not change its width; nor does opening More details.
    await page.locator(":is(.koShadeTitle, .ko-shade-title)").click();
    await expect(page.locator(":is(.koObjectShade, .ko-object-shade)")).toHaveAttribute("open", "");
    const opened = await measure();
    expect(Math.abs(opened.card.width - wide.card.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(opened.card.left - wide.card.left)).toBeLessThanOrEqual(1);
    await page.getByRole("button", { name: "More details for VTE Prophylaxis DQM KO", exact: true }).click();
    const withMore = await measure();
    expect(Math.abs(withMore.card.width - wide.card.width)).toBeLessThanOrEqual(1);
    // The chevron turns when the card opens.
    await expect.poll(() => page.locator(":is(.koShadeTitle, .ko-shade-title)").evaluate((element) => getComputedStyle(element, "::before").transform)).toBe("matrix(0, 1, -1, 0, 0, 0)");
    await page.locator(":is(.koShadeTitle, .ko-shade-title)").click();
    await page.setViewportSize({ width: 600, height: 900 });
    const narrow = await measure();
    expect(Math.abs(narrow.card.width - narrow.grid.width), "full width at 600px, as before").toBeLessThanOrEqual(1);
    expect(Math.abs(narrow.card.left - narrow.grid.left)).toBeLessThanOrEqual(1);
    // At 600px the card line wraps at most once, inside the card.
    const lineAt600 = await page.locator(":is(.koShadeLine, .ko-shade-line)").evaluate((element) => { const box = element.getBoundingClientRect(), card = element.closest("details").getBoundingClientRect(); return { height: box.height, inside: box.right <= card.right - 16 + 0.5 }; });
    expect(lineAt600.height).toBeLessThan(3 * 14 * 1.4 - 1);
    expect(lineAt600.inside).toBe(true);
    expect(narrow.sideways).toBeLessThanOrEqual(0);
    expect(pageErrors).toEqual([]);
  });

  test(`${edition} the opened card's facts: Method reads its plain line first, the technical line under it; the other facts as before`, async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(url);
    await page.waitForFunction(() => Boolean(window.FDOBench?.access));
    await page.locator(":is(.koShadeTitle, .ko-shade-title)").click();
    await expect(page.locator(":is(.koObjectShade, .ko-object-shade)")).toHaveAttribute("open", "");
    const rows = page.locator(":is(.koSummaryFacetList, .ko-summary-facet-list) > :is(.facetRow, .facet-row)");
    const facts = await rows.evaluateAll((items) => items.map((row) => [row.querySelector("strong").textContent, ...[...row.querySelectorAll(":scope > :is(.facetCopy, .facet-copy) > small")].map((small) => small.textContent)]));
    expect(facts).toEqual([
      ["Size", "103.2 MB"],
      ["Knowledge Elements", "8"],
      ["Method", "Counts hospital stays: of the adult stays checked, the share where clot prevention was given by the day after admission, or the chart recorded why not.", "Proportion measure (process type, population basis Encounter): CQL population criteria evaluated for each inpatient encounter"],
      ["Interactive Notebooks", "0"],
    ]);
    // Both Method lines are the KO's "Computational method" entry (findability.metadata.txt): schema:description, then schema:value.
    const method = rows.filter({ has: page.locator("strong", { hasText: /^Method$/ }) });
    const [plain, technical] = [method.locator("small").nth(0), method.locator("small").nth(1)];
    const style = (locator) => locator.evaluate((element) => { const css = getComputedStyle(element); return [css.color, css.fontSize].join(" | "); });
    // The plain line keeps the facts' usual style; the technical line is smaller and lighter, under it.
    expect(await style(plain)).toBe(await style(rows.first().locator("small")));
    expect(await style(technical)).toBe("rgb(142, 142, 147) | 10px");
    const [plainBox, technicalBox] = [await plain.boundingBox(), await technical.boundingBox()];
    expect(technicalBox.y).toBeGreaterThanOrEqual(plainBox.y + plainBox.height - 0.5);
    expect(Math.abs(technicalBox.x - plainBox.x)).toBeLessThanOrEqual(0.5);
    expect(pageErrors).toEqual([]);
  });
  test(`${edition} Start here shows CMS108 as a fraction and a result bar; 7, 28, 77, 33 and 110 open their test patients`, async ({ page }) => {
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
    const fraction = story.locator(":is(.storyFraction, .story-fraction)");
    const resultBar = story.getByRole("group", { name: "Where the stays land", exact: true });
    const closeAll = async () => { await page.keyboard.press("Escape"); await expect(page.getByRole("dialog")).toHaveCount(0); };
    const sideways = (locator) => locator.evaluate((element) => element.scrollWidth - element.clientWidth);

    await page.goto(url);
    await page.waitForFunction(() => Boolean(window.FDOBench?.access));
    const headerButtons = page.locator(".koObjectShade > summary .koShadeGraphic, .ko-object-shade > summary .ko-shade-graphic");
    await expect(headerButtons.first()).toHaveText(/^start here$/i);
    const fill = (locator) => locator.evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(await fill(headerButtons.first())).toBe("rgb(29, 29, 31)");
    // The card: only the card line, then START HERE and More details; no result sentence, no bar.
    const summary = page.locator("details.koObjectShade, details.ko-object-shade").filter({ hasText: "VTE Prophylaxis DQM KO" }).locator("summary");
    await expect(summary).toHaveText(/^VTE Prophylaxis DQM KO\s*CMS108\s*How hospitals are graded on preventing blood clots during hospital stays\.\s*START HERE\s*More details ▸$/i, { useInnerText: true });
    await expect(summary.locator(":is(.koShadeResult, .ko-shade-result, .resultBar, .result-bar)")).toHaveCount(0);
    await expect(summary.getByText(/70%|test patients/)).toHaveCount(0);
    const lineBox = await summary.locator(":is(.koShadeLine, .ko-shade-line)").boundingBox();
    const startBox = await headerButtons.first().boundingBox();
    expect(startBox.y).toBeGreaterThanOrEqual(lineBox.y + lineBox.height - 0.5);

    await openMore(page);
    expect(await fill(page.getByRole("button", { name: "Open VTE Prophylaxis DQM KO FHIR test data", exact: true }))).toBe("rgb(255, 255, 255)");

    await openStory();
    // Title and grey KO line.
    await expect(story.locator("header h2")).toHaveText("Blood-clot prevention in hospital");
    await expect(story.locator(":is(.koDialogSubtitle, .ko-dialog-subtitle)")).toHaveText("CMS108 · VTE Prophylaxis DQM KO");
    await expect(story).toHaveAccessibleDescription("CMS108 · VTE Prophylaxis DQM KO");
    // First view: the question, the unit line, the fraction, the result bar, one line, and the closed "More about this".
    const storyMore = story.getByRole("button", { name: "More about this", exact: true });
    await expect(storyMore).toHaveAttribute("aria-expanded", "false");
    await expect(storyMore).toHaveText("More about this ▸");
    expect((await body.innerText()).replace(/\s+/g, " ").trim()).toBe("Blood clots in the leg veins, which can travel to the lungs, are a known risk of being in hospital. Medicine, or devices that squeeze the legs, can lower that risk. From the measure's own rationale For qualifying adult hospital stays, was clot prevention given by the day after admission, or did the chart record why not? We count hospital stays, not people. 77 passed 110 stays checked = 70% CMS's answer key, on test patients 138 hospital stays, from 140 test patients 28 set aside 77 passed 33 did not pass 110 stays checked Test patients, not real care. Click any number to see who's in it. More about this ▸");
    // The context line opens the Story, above the question, small and grey, with its link to the rationale.
    const context = body.locator(":scope > :first-child");
    await expect(context).toHaveClass(/storyContext|story-context/);
    await expect(context.locator("p")).toHaveText("Blood clots in the leg veins, which can travel to the lungs, are a known risk of being in hospital. Medicine, or devices that squeeze the legs, can lower that risk.");
    await expect(context.getByRole("button")).toHaveText("From the measure's own rationale");
    expect(await context.locator("p").evaluate((element) => { const style = getComputedStyle(element); return [style.color, style.fontSize].join(" | "); })).toBe("rgb(110, 110, 115) | 13px");
    const [contextBox, questionBox] = [await context.boundingBox(), await body.locator(":is(.storyQuestion, .story-question)").boundingBox()];
    expect(questionBox.y).toBeGreaterThanOrEqual(contextBox.y + contextBox.height - 0.5);
    await expect(story.getByRole("list", { name: "From hospital stays to the rate" })).toHaveCount(0);
    await expect(story.locator(":is(.storySeeWho, .story-see-who)")).toHaveCount(0);
    for (const hidden of [
      "For stays where general, spinal or epidural anesthesia ends the day after admission, that day and the next also count.",
      "To get the rate, a program runs these rules on each test patient's records and reports where each stay lands. Adding those up gives the rate.",
    ]) await expect(story.getByText(hidden, { exact: true })).toBeHidden();
    // The fraction: 77 over a rule over 110; "= 70%" to the right, with "test patients" directly under it in the same block.
    const fractionButtons = fraction.getByRole("button");
    await expect(fractionButtons).toHaveText(["77passed", "110stays checked"]);
    expect(await fractionButtons.evaluateAll((items) => items.map((item) => item.getAttribute("aria-label")))).toEqual(["77 passed, above the line. Open the list", "110 stays checked, below the line. Open the list"]);
    const rule = fraction.locator(":is(.storyFractionRule, .story-fraction-rule)");
    const [topBox, ruleBox, bottomBox] = [await fractionButtons.nth(0).boundingBox(), await rule.boundingBox(), await fractionButtons.nth(1).boundingBox()];
    expect(ruleBox.y).toBeGreaterThanOrEqual(topBox.y + topBox.height - 0.5);
    expect(bottomBox.y).toBeGreaterThanOrEqual(ruleBox.y + ruleBox.height - 0.5);
    expect(ruleBox.width).toBeGreaterThanOrEqual(Math.max(topBox.width, bottomBox.width) - 0.5);
    const rateBlock = fraction.locator(":is(.storyFractionResult, .story-fraction-result)");
    await expect(rateBlock.locator(":scope > *")).toHaveText(["= 70%", "CMS's answer key, on test patients"]);
    const [rateBox, rateNoteBox] = [await rateBlock.locator("strong").boundingBox(), await rateBlock.locator("small").boundingBox()];
    expect(rateNoteBox.y).toBeGreaterThanOrEqual(rateBox.y + rateBox.height - 0.5);
    expect(Math.abs(rateNoteBox.x - rateBox.x)).toBeLessThanOrEqual(1);
    expect(rateBox.x).toBeGreaterThan(ruleBox.x + ruleBox.width);
    // Clickable as numbers: pointer, no link text; hover and keyboard focus as the cards had.
    const look = (locator, ...names) => locator.evaluateAll((items, keys) => items.map((item) => keys.map((name) => getComputedStyle(item)[name]).join(" | ")), names);
    await page.mouse.move(0, 0);
    expect(await look(fractionButtons, "cursor", "borderTopColor", "textDecorationLine")).toEqual(Array(2).fill("pointer | rgba(0, 0, 0, 0) | none"));
    // 77 and 110 carry the acronym hovers' dotted underline, so they read as clickable; "= 70%" does not.
    expect(await look(fractionButtons.locator("strong"), "textDecorationLine", "textDecorationStyle", "textDecorationColor", "textDecorationThickness")).toEqual(Array(2).fill("underline | dotted | rgb(110, 110, 115) | 1px"));
    expect(await look(fraction.locator(":is(.storyFractionResult, .story-fraction-result) strong"), "textDecorationLine")).toEqual(["none"]);
    await fractionButtons.nth(1).hover();
    expect(await look(fractionButtons.nth(1), "borderTopColor", "backgroundColor")).toEqual(["rgb(29, 29, 31) | rgb(255, 255, 255)"]);
    await page.mouse.move(0, 0);
    // The bar: three buttons, labelled inside; whole segments are the click targets.
    const segments = resultBar.getByRole("button");
    await expect(segments).toHaveText(["28 set aside", "77 passed", "33 did not pass"]);
    expect(await segments.evaluateAll((items) => items.map((item) => item.getAttribute("aria-label")))).toEqual(["28 set aside, not checked. Open the list", "77 passed. Open the list", "33 did not pass. Open the list"]);
    await expect(resultBar.locator(":is(.resultBarTopText, .result-bar-top-text)")).toHaveText("138 hospital stays, from 140 test patients");
    await expect(resultBar.locator(":is(.resultBarBottom, .result-bar-bottom)")).toHaveText("110 stays checked");
    const wide = await expectHonestBar(resultBar, { minGap: 24 });
    expect(Object.values(wide).map((part) => part.below), "at full width every label sits inside its segment").toEqual([false, false, false]);
    expect(await look(segments, "cursor")).toEqual(Array(3).fill("pointer"));
    for (let index = 0; index < 3; index += 1) {
      const segmentBox = await segments.nth(index).boundingBox();
      const fillBox = await segments.nth(index).locator(":is(.resultBarFill, .result-bar-fill)").boundingBox();
      expect(segmentBox.width, "the whole segment is the button").toBeGreaterThanOrEqual(fillBox.width - 0.5);
    }
    // Hover: a grey ring and an underlined label; keyboard focus: the Bench's focus outline.
    await segments.nth(1).hover();
    expect(await look(segments.nth(1).locator(":is(.resultBarFill, .result-bar-fill)"), "boxShadow")).toEqual(["rgb(99, 99, 102) 0px 0px 0px 2px inset"]);
    expect(await look(segments.nth(1).locator(":is(.resultBarLabel, .result-bar-label) > span"), "textDecorationLine")).toEqual(["underline"]);
    await page.mouse.move(0, 0);
    await fractionButtons.nth(1).focus();
    await page.keyboard.press("Tab");
    await expect(segments.nth(0)).toBeFocused();
    expect(await segments.nth(0).evaluate((element) => element.matches(":focus-visible"))).toBe(true);
    expect(await look(segments.nth(0), "outlineStyle", "outlineWidth", "outlineColor")).toEqual(["solid | 2px | rgb(99, 99, 102)"]);
    await page.keyboard.press("Tab");
    await expect(segments.nth(1)).toBeFocused();
    expect(await look(segments.nth(1), "outlineStyle", "outlineWidth", "outlineColor")).toEqual(["solid | 2px | rgb(99, 99, 102)"]);
    expect(await look(fractionButtons.nth(0), "outlineStyle")).toEqual(["none"]);
    await fractionButtons.nth(0).focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(fractionButtons.nth(0)).toBeFocused();
    expect(await look(fractionButtons.nth(0), "outlineStyle", "outlineWidth", "outlineColor", "borderTopColor")).toEqual(["solid | 2px | rgb(99, 99, 102) | rgb(29, 29, 31)"]);
    await page.keyboard.press("Shift+Tab");

    // "More about this": everything else, in this order.
    await storyMore.click();
    await expect(storyMore).toHaveAttribute("aria-expanded", "true");
    await expect(storyMore).toHaveText("More about this ▾");
    await expect(story.locator(`#${await storyMore.getAttribute("aria-controls")} > *`)).toHaveText([
      "For stays where general, spinal or epidural anesthesia ends the day after admission, that day and the next also count.",
      "28 set aside: stay under 2 calendar days, early intensive care, comfort care only, main diagnosis of stroke or a mental health condition, certain surgeries.",
      "77 passed: prevention given in time, or a recorded reason why not.",
      "Of the 140 test patients: 7 never qualify (see who), 5 have two stays.",
      "The cover sheet, 7 rule files and 53 code lists are what the computer uses to sort each stay.",
      "To get the rate, a program runs these rules on each test patient's records and reports where each stay lands. Adding those up gives the rate.",
      "CMS's answer key, on test patients: 77 of 110 = 70%. Our own run matched CMS for 139 of 140 patients; one set-aside stay is missed, so our run gives 69.4%. Why one differs",
      "These test patients come with the measure, built to check its rules. 70% describes test patients, not any hospital. The measure checks whether prevention was given, not whether anyone got a clot.",
    ], { useInnerText: true });
    await expect(story.getByRole("button", { name: "7 never qualify. Open the list", exact: true })).toHaveText("7 never qualify (see who)");
    await expect(story.getByText(/full VSAC/)).toHaveCount(0);
    expect(await body.innerText()).not.toMatch(/\bCQL\b|\bELM\b|FHIR|MeasureReport|populationBasis|VSAC/);
    // Every 70% on the Story has "test patients" in the same line or block.
    const rates = await body.evaluate((root) => {
      const found = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) if (walker.currentNode.textContent.includes("70%")) {
        const element = walker.currentNode.parentElement;
        const block = element.closest(":is(.storyFractionResult, .story-fraction-result, p)");
        found.push(block.innerText.replace(/\s+/g, " "));
      }
      return found;
    });
    expect(rates).toEqual([
      "= 70% CMS's answer key, on test patients",
      "CMS's answer key, on test patients: 77 of 110 = 70%. Our own run matched CMS for 139 of 140 patients; one set-aside stay is missed, so our run gives 69.4%. Why one differs",
      "These test patients come with the measure, built to check its rules. 70% describes test patients, not any hospital. The measure checks whether prevention was given, not whether anyone got a clot.",
    ]);
    expect(await sideways(body)).toBeLessThanOrEqual(0);

    // Each group opens its list over the story; closing it returns to the story. 110 opens every checked stay.
    // [button, dialog, rows shown, legend shown, the grey line above the groups, top-level headings].
    // 28 and 77 are grouped by what held each stay (a stay under two parts is shown under both: 30 and 78 rows);
    // 7 and 33 keep their test-name groups; 110 holds passed and did not pass, each grouped as its own list.
    const LEGEND = "Test names: IP = in the measure, DENEX = set aside, NUMER = passed; Pass or Fail = whether the case should land there.";
    const RUN_NOTE = "The run shows which rules held, not why the others didn't.";
    const ASIDE_NOTE = "Grouped by which of the 6 reasons set each stay aside, as the run recorded it. 2 stays set aside by more than one reason appear under each, so the counts below add up to 29 for 27 stays. The last group holds 1 more stay: 28 in all.";
    const PASSED_NOTE = "Grouped by which of the 5 ways to pass each stay met, as the run recorded it. 1 stay that passed more than one way appears under each, so the counts below add up to 78 for 77 stays.";
    const ASIDE_GROUPS = ["Stay under 2 calendar days: 2", "Early intensive care: 2", "Main diagnosis of stroke or a mental health condition: 3", "Certain surgeries: 9", "Comfort care by the day after admission: 10", "Comfort care after anesthesia: 3", "Set aside in CMS's answer key; missed by our run: 1"];
    const PASSED_GROUPS = ["Prevention given in time: 21", "Oral factor Xa blood thinner with a qualifying condition: 10", "Low clot risk, INR above 3.0, or certain strong blood thinners: 19", "Medical reason recorded: 10", "Patient refused: 18"];
    const FAILED_GROUPS = ["Testing who's in the measure (IPPass): 3", "Testing the set-aside rules (DENEXFail): 12", "Testing the ways to pass (NUMERPass): 1", "Testing the ways to pass (NUMERFail): 15"];
    const lists = [
      ["7 never qualify. Open the list", "7 test patients never qualify", 7, true, RUN_NOTE, ["Testing who's in the measure (IPFail): 7"]],
      ["28 set aside, not checked. Open the list", "28 stays set aside (28 test patients)", 30, false, ASIDE_NOTE, ASIDE_GROUPS],
      ["77 passed. Open the list", "77 stays passed (76 test patients)", 78, false, PASSED_NOTE, PASSED_GROUPS],
      ["33 did not pass. Open the list", "33 stays did not pass (31 test patients)", 31, true, RUN_NOTE, FAILED_GROUPS],
      ["77 passed, above the line. Open the list", "77 stays passed (76 test patients)", 78, false, PASSED_NOTE, PASSED_GROUPS],
      ["110 stays checked, below the line. Open the list", "110 stays checked (106 test patients)", 109, true, null, ["Passed: 77", "Did not pass: 33"]],
    ];
    for (const [button, heading, rows, legend, note, groups] of lists) {
      await story.getByRole("button", { name: button, exact: true }).click();
      const list = page.getByRole("dialog", { name: heading, exact: true });
      await expect(list).toBeVisible();
      await expect(list.locator(".storyLegend, .story-legend")).toHaveText(legend ? [LEGEND] : []);
      // One grey line on how the groups were made (and how their counts add up), then one about the grey text under each patient.
      await expect(list.locator(":is(.storyDescriptionsNote, .story-descriptions-note)")).toHaveText([...(note ? [note] : []), "Under each patient, in grey: CMS's test name and description, in CMS's own words."]);
      await expect(list.getByText("CMS test description", { exact: false })).toHaveCount(0);
      await expect(list.locator(":is(.storyCases, .story-cases) > li")).toHaveCount(rows);
      await expect(list.locator(":is(.storyListBody, .story-list-body) > :is(.storyCaseGroup, .story-case-group) > h3")).toHaveText(groups);
      // Every group that holds rows says how many it holds, and the rows add up.
      const counts = await list.locator(":is(.storyCaseGroup, .story-case-group):has(> ol)").evaluateAll((sections) => sections.map((group) => ({ said: Number(group.querySelector(":scope > h3, :scope > h4").textContent.match(/: (\d+)$/)[1]), rows: group.querySelectorAll(":scope > ol > li").length })));
      expect(counts.every((group) => group.said === group.rows)).toBe(true);
      expect(counts.reduce((total, group) => total + group.rows, 0)).toBe(rows);
      // Every row leads with the plain line; CMS's test name and description follow in grey.
      expect(await list.locator(":is(.storyCase, .story-case) strong").evaluateAll((leads) => leads.every((lead) => /^Test patient #\d+ · (1 stay|\d stays|stay \d of \d, \d{4}-\d{2}-\d{2} to \d{4}-\d{2}-\d{2}|no stay in the measure)$/.test(lead.textContent)))).toBe(true);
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
    // The 28 list: each group's short label and count, the KO's plain line under it with its CQL lines, in grey.
    const aside = page.getByRole("dialog", { name: "28 stays set aside (28 test patients)", exact: true });
    await story.getByRole("button", { name: "28 set aside, not checked. Open the list", exact: true }).click();
    const groupLines = (dialog) => dialog.locator(":is(.storyCaseGroup, .story-case-group):has(> ol)").evaluateAll((sections) => sections.map((group) => [group.querySelector(":scope > h3, :scope > h4").textContent, group.querySelector(":scope > p cite")?.textContent ?? null]));
    expect(await groupLines(aside)).toEqual([
      ["Stay under 2 calendar days: 2", "main:83-85"], ["Early intensive care: 2", "main:87-94"], ["Main diagnosis of stroke or a mental health condition: 3", "main:96-100"],
      ["Certain surgeries: 9", "main:102-110"], ["Comfort care by the day after admission: 10", "main:131-134"], ["Comfort care after anesthesia: 3", "main:121-129"],
      ["Set aside in CMS's answer key; missed by our run: 1", "src/cli/known-limitations.json:18"],
    ]);
    await expect(aside.locator(":is(.storyCaseGroup, .story-case-group)").first().locator(":scope > p")).toHaveText("The stay lasted less than 2 calendar days. main:83-85");
    expect(await aside.locator(":is(.storyCaseGroupLine, .story-case-group-line) cite").first().evaluate((element) => { const css = getComputedStyle(element); return [css.color, css.fontSize, css.fontStyle]; })).toEqual(["rgb(142, 142, 147)", "11px", "normal"]);
    const missed = aside.getByRole("region", { name: "Set aside in CMS's answer key; missed by our run: 1", exact: true });
    await expect(missed.locator(":scope > p")).toHaveText("The principal procedure code, ICD-10-PCS 0F150D3, is in the full General Surgery value set but absent from the cut-off copy (first 1,000 of 3,608 codes), so the stay is not excluded. src/cli/known-limitations.json:18");
    await expect(missed.locator("strong")).toHaveText(["Test patient #128 · 1 stay"]);
    // A stay under two reasons is in both groups, each saying which other.
    expect(await aside.locator(":is(.storyCase, .story-case)").filter({ has: page.locator(":is(.storyCaseAlso, .story-case-also)") }).evaluateAll((rows) => rows.map((row) => `${row.closest("section").querySelector("h3").textContent} | ${row.querySelector(".storyCaseHead, .story-case-head").textContent}`))).toEqual([
      "Comfort care by the day after admission: 10 | Test patient #32 · 1 stay also: Comfort care after anesthesia",
      "Comfort care by the day after admission: 10 | Test patient #136 · 1 stay also: Comfort care after anesthesia",
      "Comfort care after anesthesia: 3 | Test patient #32 · 1 stay also: Comfort care by the day after admission",
      "Comfort care after anesthesia: 3 | Test patient #136 · 1 stay also: Comfort care by the day after admission",
    ]);
    expect(await aside.locator(":is(.storyCaseAlso, .story-case-also)").first().evaluate((element) => { const css = getComputedStyle(element); return [css.color, css.fontSize]; })).toEqual(["rgb(110, 110, 115)", "12px"]);
    // A row: the plain line, then CMS's test name and description, small and grey.
    const short = aside.locator(":is(.storyCase, .story-case)").first();
    await expect(short.locator("strong")).toHaveText("Test patient #11 · 1 stay");
    await expect(short.locator(":is(.storyCaseDescription, .story-case-description)")).toHaveText(["DENEXPass LOSLT2Days", "LOS = 1 days"]);
    expect(await short.locator(":is(.storyCaseDescription, .story-case-description)").evaluateAll((lines) => lines.map((line) => { const css = getComputedStyle(line); return [css.color, css.fontSize].join(" | "); }))).toEqual(["rgb(110, 110, 115) | 12px", "rgb(110, 110, 115) | 12px"]);
    await expect(short.getByRole("button", { name: "Open in FHIR DATA: #11 · DENEXPass LOSLT2Days", exact: true })).toHaveCount(1);
    // Narrow screens: no sideways scroll in the list.
    for (const width of [600, 360]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await sideways(aside.locator(".storyListBody, .story-list-body")), `28 list at ${width}px`).toBeLessThanOrEqual(0);
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await aside.getByRole("button", { name: "Close the list", exact: true }).click();
    await expect(aside).toHaveCount(0);

    const passed = page.getByRole("dialog", { name: "77 stays passed (76 test patients)", exact: true });
    await story.getByRole("button", { name: "77 passed. Open the list", exact: true }).click();
    await expect(passed.locator(".storyReasons, .story-reasons")).toHaveText("Recorded reasons that also pass: low clot risk, already on certain strong hospital blood thinners, blood already thin on testing, a medical reason against both medicine and leg devices, or the patient said no.");
    expect(await groupLines(passed)).toEqual([
      ["Prevention given in time: 21", "main:170-185"], ["Oral factor Xa blood thinner with a qualifying condition: 10", "main:138-142"],
      ["Low clot risk, INR above 3.0, or certain strong blood thinners: 19", "main:236-238"], ["Medical reason recorded: 10", "main:284-290"], ["Patient refused: 18", "main:404-406"],
    ]);
    // Patients with two stays: each row says which stay, by its dates; no "Result" line is needed.
    expect(await passed.locator(":is(.storyCase, .story-case) strong").evaluateAll((leads) => leads.map((lead) => lead.textContent).filter((text) => / of 2, /.test(text)))).toEqual([
      "Test patient #95 · stay 1 of 2, 2026-04-01 to 2026-04-05", "Test patient #96 · stay 2 of 2, 2026-11-01 to 2026-11-26", "Test patient #97 · stay 2 of 2, 2026-11-01 to 2026-11-26",
      "Test patient #95 · stay 2 of 2, 2026-11-01 to 2026-11-26", "Test patient #96 · stay 2 of 2, 2026-11-01 to 2026-11-26",
    ]);
    await expect(passed.locator(":is(.storyCasePart, .story-case-part)")).toHaveCount(0);
    expect(await passed.locator(":is(.storyCaseAlso, .story-case-also)").allTextContents()).toEqual(["also: Low clot risk, INR above 3.0, or certain strong blood thinners", "also: Prevention given in time"]);
    for (const width of [600, 360]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await sideways(passed.locator(".storyListBody, .story-list-body")), `77 list at ${width}px`).toBeLessThanOrEqual(0);
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await passed.getByRole("button", { name: "Close the list", exact: true }).click();
    await expect(passed).toHaveCount(0);
    await expect(story).toBeVisible();

    // The 33 list, grouped by test name: a heading with its count and one grey line per group, in this order.
    await story.getByRole("button", { name: "33 did not pass. Open the list", exact: true }).click();
    const failed = page.getByRole("dialog", { name: "33 stays did not pass (31 test patients)", exact: true });
    const groupFacts = (dialog) => dialog.locator(":is(.storyCaseGroup, .story-case-group)").evaluateAll((groups) => groups.map((group) => [group.querySelector("h3").textContent, group.querySelector(":scope > p")?.textContent ?? null, group.getAttribute("aria-label")]));
    expect(await groupFacts(failed)).toEqual([
      ["Testing who's in the measure (IPPass): 3", "Built to be in the measure. Checked, and didn't pass.", "Testing who's in the measure (IPPass): 3"],
      ["Testing the set-aside rules (DENEXFail): 12", "Built so a set-aside rule does not apply. Checked, and didn't pass.", "Testing the set-aside rules (DENEXFail): 12"],
      ["Testing the ways to pass (NUMERPass): 1", "Built so a way to pass applies. 1 of its 2 stays didn't pass.", "Testing the ways to pass (NUMERPass): 1"],
      ["Testing the ways to pass (NUMERFail): 15", "Built so no way to pass applies. Checked, and didn't pass.", "Testing the ways to pass (NUMERFail): 15"],
    ]);
    const groupStyle = await failed.locator(":is(.storyCaseGroup, .story-case-group)").first().evaluate((group) => [group.querySelector("h3"), group.querySelector(":scope > p")].map((element) => { const css = getComputedStyle(element); return [css.color, css.fontSize, css.fontWeight].join(" | "); }));
    expect(groupStyle).toEqual(["rgb(29, 29, 31) | 15px | 650", "rgb(110, 110, 115) | 13px | 400"]);
    expect(await failed.locator(":is(.storyCase, .story-case)").filter({ has: page.locator(":is(.storyCasePart, .story-case-part)") }).evaluateAll((rows) => rows.map((row) => [row.querySelector("strong").textContent, row.querySelector(":is(.storyCasePart, .story-case-part)").textContent]))).toEqual([
      ["Test patient #96 · 2 stays", "Result: 1 of 2 stays, did not pass (the other passed)"], ["Test patient #125 · 2 stays", "Result: 2 stays, both did not pass"], ["Test patient #126 · 2 stays", "Result: 2 stays, both did not pass"],
    ]);
    // A single-stay row: the plain line, then CMS's title and description small and grey; no result line.
    const inr = failed.locator(":is(.storyCase, .story-case)").filter({ has: page.locator("strong", { hasText: /^Test patient #114 · / }) });
    await expect(inr.locator("strong")).toHaveText("Test patient #114 · 1 stay");
    await expect(inr.locator(":is(.storyCaseDescription, .story-case-description)")).toHaveText(["NUMERFail INR30", ">18, LOS<120 day.Lab INR=3.0"]);
    await expect(inr.locator(":is(.storyCasePart, .story-case-part)")).toHaveCount(0);
    expect(await inr.locator(":is(.storyCaseDescription, .story-case-description)").last().evaluate((element) => { const css = getComputedStyle(element); return [css.color, css.fontSize].join(" | "); })).toBe("rgb(110, 110, 115) | 12px");
    // The whole row opens the case (its button reaches over the row); one real control, named for the case.
    await expect(inr.getByRole("button")).toHaveCount(1);
    expect(await inr.evaluate((row) => getComputedStyle(row).cursor)).toBe("pointer");
    // Over the description (and anywhere else in the row) the pointer is on the row's button.
    await inr.scrollIntoViewIfNeeded();
    const onDescription = await inr.locator(":is(.storyCaseDescription, .story-case-description)").last().evaluate((element) => { const box = element.getBoundingClientRect(); const x = box.left + 20, y = box.top + box.height / 2; return { x, y, hit: document.elementFromPoint(x, y)?.getAttribute("aria-label") }; });
    expect(onDescription.hit).toBe("Open in FHIR DATA: #114 · NUMERFail INR30");
    await page.mouse.move(onDescription.x, onDescription.y);
    expect(await inr.evaluate((row) => getComputedStyle(row).backgroundColor)).toBe("rgb(255, 255, 255)");
    await page.mouse.click(onDescription.x, onDescription.y);
    const fhir = page.getByRole("dialog", { name: "Blood-clot prevention in hospital", exact: true }).filter({ hasText: "FHIR Test Data" });
    await expect(fhir).toBeVisible();
    await expect(story).toHaveCount(0);
    await expectSelectedInView(fhir, "114 · did not pass · NUMERFail INR30");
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

    // The 28 list: #128 alone in the last group, its title as CMS wrote it, with a small grey note on the spelling.
    await openStory();
    await story.getByRole("button", { name: "28 set aside, not checked. Open the list", exact: true }).click();
    const setAside = page.getByRole("dialog", { name: "28 stays set aside (28 test patients)", exact: true });
    const row128 = setAside.locator(":is(.storyCaseGroup, .story-case-group)").last().locator(":is(.storyCase, .story-case)");
    await expect(row128).toHaveCount(1);
    await expect(row128.locator("strong")).toHaveText("Test patient #128 · 1 stay");
    await expect(row128.locator(":is(.storyCaseDescription, .story-case-description)")).toHaveText(["DENXPass SCIPGenSurgRank1ProRvltDTDrgEnc", "SCIP_ principal GenSurg with procedure datetime DuringEnc", "CMS's title spells it DENXPass."]);
    expect(await row128.locator(":is(.storyCaseDescription, .story-case-description)").last().evaluate((element) => { const css = getComputedStyle(element); return [css.color, css.fontSize].join(" | "); })).toBe("rgb(110, 110, 115) | 12px");
    await expect(setAside.getByText(/spells it/)).toHaveCount(1);
    // #97's set-aside stay says which stay, by its dates; no "Result" line is needed.
    await expect(setAside.locator(":is(.storyCasePart, .story-case-part)")).toHaveCount(0);
    await expect(setAside.locator("strong", { hasText: "#97" })).toHaveText(["Test patient #97 · stay 1 of 2, 2026-04-01 to 2026-04-05"]);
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
    // "In brief" above: 4 sentences quoted from the rationale; "Full text, as written by CMS" below, the 4 paragraphs unchanged.
    const rationaleBody = why.locator(".storyListBody, .story-list-body");
    expect(await rationaleBody.evaluate((element) => [...element.children].map((child) => child.tagName))).toEqual(["P", "H3", "UL", "H3", "P", "P", "P", "P"]);
    await expect(rationaleBody.locator(":is(.storyRationaleHeading, .story-rationale-heading)")).toHaveText(["In brief", "Full text, as written by CMS"]);
    const brief = await rationaleBody.locator(":is(.storyRationaleBrief, .story-rationale-brief) > li").allTextContents();
    expect(brief).toHaveLength(4);
    expect(await rationaleBody.locator(":is(.storyRationaleBrief, .story-rationale-brief) > li").evaluateAll((items) => items.map((item) => getComputedStyle(item).listStyleType))).toEqual(["disc", "disc", "disc", "disc"]);
    // Each bullet is word for word in the full text below it (which ko-story.integration.mjs checks is Measure.rationale).
    const full = (await rationaleBody.locator(":is(.storyRationale, .story-rationale)").allTextContents()).join("\n\n");
    for (const quote of brief) expect(full.includes(quote), quote).toBe(true);
    expect(brief.map((quote) => quote.split(" ").slice(0, 4).join(" "))).toEqual(["The estimated annual incidence", "VTE is a known", "The majority of fatal", "Despite its proven effectiveness,"]);
    expect(await rationaleBody.locator(":is(.storyRationaleHeading, .story-rationale-heading)").first().evaluate((element) => { const css = getComputedStyle(element); return [css.color, css.fontSize, css.fontWeight].join(" | "); })).toBe("rgb(29, 29, 31) | 15px | 650");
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

    // Narrow screens: the same honest bar; a label that does not fit its segment sits directly under it; nothing scrolls sideways.
    await page.setViewportSize({ width: 600, height: 1000 });
    await openStory();
    const narrow = await expectHonestBar(resultBar, { minGap: 12 });
    expect(narrow.excused.below, "at 600px \"28 set aside\" fits on its plain block").toBe(false);
    expect(await sideways(body)).toBeLessThanOrEqual(0);
    expect(await sideways(resultBar)).toBeLessThanOrEqual(0);
    // Narrower still, the labels that no longer fit move under their segments, whole.
    await page.setViewportSize({ width: 360, height: 1000 });
    const narrowest = await expectHonestBar(resultBar, { minGap: 12 });
    expect(narrowest.notMet.below).toBe(true);
    expect(narrowest.excused.below, "at 360px \"28 set aside\" moves under its block").toBe(true);
    expect(await sideways(body)).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 600, height: 1000 });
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
    // By keyboard: the row's own button takes focus and Enter opens the case.
    await openCase.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(openCase).toBeFocused();
    expect(await openCase.evaluate((element) => { const row = element.closest("li"); return getComputedStyle(row).backgroundColor; })).toBe("rgb(255, 255, 255)");
    await page.keyboard.press("Enter");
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
    // Under the intro, one small grey line; every row numbered in the order shown, cover sheet 1 … reporting details 9.
    const numbersNote = panel.locator(".ruleFilesNumbersNote, .rule-files-numbers-note");
    await expect(numbersNote).toHaveText("Numbers are for reference, not the order the computer runs them.");
    expect(await numbersNote.evaluate((element) => { const css = getComputedStyle(element); return [css.color, css.fontSize].join(" | "); })).toBe("rgb(110, 110, 115) | 12px");
    expect(await panel.locator(".ruleFilesIntro, .rule-files-intro").evaluate((element) => element.nextElementSibling?.textContent)).toBe("Numbers are for reference, not the order the computer runs them.");
    await expect(rows.locator(":is(.ruleFilesHead, .rule-files-head) :is(.ruleFilesNumber, .rule-files-number)")).toHaveText(ROWS.map((row, index) => `${index + 1}.`));
    await expect(rows.locator(":is(.ruleFilesHead, .rule-files-head)").first()).toHaveText(`1. ${ROWS[0][0]} ${ROWS[0][1]}`);
    await expect(rows.locator(":is(.ruleFilesHead, .rule-files-head)").last()).toHaveText(`9. ${ROWS[8][0]} ${ROWS[8][1]}`);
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
