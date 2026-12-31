import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

function monitor(page: Page) {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

test.describe("desktop workflows", () => {
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("home navigation and major sections render without browser errors", async ({
  page,
}, testInfo) => {
  const errors = monitor(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Wire harness",
  );
  await expect(page.getByText("Protection families")).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("home-full.png"),
  });
  await page
    .getByRole("link", { name: "Explore catalog", exact: true })
    .click({ noWaitAfter: true });
  await page.waitForURL(/\/solutions/, { timeout: 90_000 });
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Product catalog",
  );
  expect(errors).toEqual([]);
});

test("home family section has a stable visual layout", async ({ page }, testInfo) => {
  await page.goto("/");
  await page.getByText("Protection families").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: testInfo.outputPath("home-families.png"),
  });
});

test("WebGL loads on demand and supports inspection without console errors", { tag: "@webgl" }, async ({ page }) => {
  const errors = monitor(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await expect(page.locator(".viewer-poster img")).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  const layers = page.getByRole("button", { name: "Explode layers" });
  await layers.click();
  await expect(layers).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.locator(".atlas-viewer")).toHaveAttribute("data-live", "true");
  const expand = page.getByRole("button", { name: "Expand viewer" });
  await expand.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Zoom out" }).click();
  await page.keyboard.press("Escape");
  await expect(expand).toBeFocused();
  await page.getByRole("button", { name: "Reset view" }).click();
  await expect(page.locator(".atlas-viewer")).toHaveAttribute("data-live", "false");
  await page.locator(".viewer-stage").press("ArrowLeft");
  await expect(page.locator(".atlas-viewer")).toHaveAttribute("data-live", "true");
  expect(errors).toEqual([]);
});

test("exposure guide renders both fields and respects reduced motion", { tag: "@webgl" }, async ({ page }) => {
  const errors = monitor(page);
  await page.goto("/");
  for (const name of ["Thermal stress", "Electromagnetic interference"]) {
    const button = page.getByRole("button", { name: `Visualize ${name}` });
    await button.click();
    await expect(page.locator(".scene-fallback img")).toBeVisible();
    await expect(page.locator(".scene-canvas canvas")).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(page.locator(".scene-canvas canvas")).toBeVisible();
    await page.locator(".scene-canvas").press("ArrowRight");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(page.locator(".scene-canvas")).toHaveAttribute("aria-hidden", "true");
    await expect(page.locator(".scene-canvas")).toHaveAttribute("inert", "");
    await button.click();
  }
  expect(errors).toEqual([]);
});

test("a WebGL-disabled device retains the product render and primary actions", async ({ page }) => {
  const errors = monitor(page);
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, type: string, ...args: unknown[]) {
        return type === "webgl2" ? null : Reflect.apply(getContext, this, [type, ...args]);
      },
    });
  });
  await page.goto("/solutions/periflex-ps");
  await page.getByRole("button", { name: "Explode layers" }).click();
  await expect(page.getByText("Static view")).toBeVisible();
  await expect(page.locator(".viewer-poster img")).toBeVisible();
  await page.getByRole("button", { name: "Expand viewer" }).click();
  await page.getByRole("button", { name: "Close viewer" }).click();
  await page.getByRole("link", { name: "Add to consultation" }).click();
  await expect(page).toHaveURL(/consult\/?[?]product=periflex-ps/);
  expect(errors).toEqual([]);
});

test("catalog comparisons persist across filters and reloads", async ({ page }) => {
  const errors = monitor(page);
  await page.goto("/");
  await page.getByRole("link", { name: "Mechanical 5 products" }).click();
  await expect(page.getByRole("button", { name: "Mechanical" })).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Compare Periflex PS", { exact: true }).check();
  await page.getByRole("button", { name: "EMI", exact: true }).click();
  await page.getByLabel("Compare Periflex EMI").check();
  await page.reload();
  await expect(page.getByText("2 of 6 selected")).toBeVisible();
  await expect(page.getByRole("banner").getByRole("link", { name: "Compare" }))
    .toHaveAttribute("href", /products=periflex-ps(%2C|,)periflex-emi/);
  await page.getByLabel("Filter by application").selectOption("Agriculture");
  await expect(page.getByText("No references match those filters.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.getByRole("complementary", { name: "Comparison selection" }).getByRole("link").click();
  await expect(page.getByText("2 of 6 products selected")).toBeVisible();
  await expect(page.locator(".comparison-table thead th")).toHaveCount(3);
  expect(errors).toEqual([]);
});

test("download generates a nonempty catalog PDF", async ({ page }) => {
  await page.goto("/solutions");
  const wait = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download catalog PDF" }).click();
  const pdf = await wait;
  expect(pdf.suggestedFilename()).toBe("harness-atlas-reference-catalog.pdf");
  const chunks: Buffer[] = [];
  for await (const part of await pdf.createReadStream()) chunks.push(part);
  const data = Buffer.concat(chunks).toString("latin1");
  expect(data).toMatch(/^%PDF/);
  expect(data).toContain("Source register");
  expect(data).toContain("Periflex PS");
});

test("catalog search, family filters, and product detail work", async ({ page }) => {
  const errors = monitor(page);
  await page.goto("/solutions");
  await page.getByRole("searchbox", { name: "Search products" }).fill("EMI");
  await expect(page.getByText("1 reference shown")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Periflex EMI", exact: true }),
  ).toBeVisible();
  await page.getByRole("searchbox", { name: "Search products" }).fill("");
  await page.getByRole("button", { name: "Thermal" }).click();
  await expect(page).toHaveURL(/family=Thermal/);
  await page.getByRole("link", { name: "Revitex VSC25", exact: true }).first().click();
  await expect(page).toHaveURL(/solutions\/revitex-vsc25/);
  await expect(page.getByText("Sources used for this record.")).toBeVisible();
  expect(errors).toEqual([]);
});

test("engineering selector updates recommendations and opens comparison", async ({
  page,
}) => {
  const errors = monitor(page);
  await page.goto("/engineering");
  await page.getByLabel("Terminated harness / retrofit").check();
  await page.getByLabel("Noise / vibration").check();
  await expect(page.getByText(/references shortlisted/)).toBeVisible();
  await page.getByRole("link", { name: "Compare top results" }).click();
  await expect(page).toHaveURL(/\/compare\/?\?products=/);
  await expect(page.locator(".comparison-table")).toBeVisible();
  expect(errors).toEqual([]);
});

test("comparison enforces the six-product limit", async ({ page }) => {
  await page.goto("/compare");
  const choices = page.locator(".check-card input[type=checkbox]");
  for (let index = 0; index < 6; index += 1) {
    await choices.nth(index).check();
  }
  await expect(page.getByText("6 of 6 products selected")).toBeVisible();
  await expect(choices.nth(6)).toBeDisabled();
});

test("consultation rejects invalid data then saves locally with honest status", async ({
  page,
}) => {
  const errors = monitor(page);
  await page.goto("/consult?product=periflex-ps");
  await page.getByRole("button", { name: "Save consultation draft" }).click();
  await expect(page.getByText("The draft was not saved.")).toBeVisible();
  await page.getByLabel("Name").fill("Ada Engineer");
  await page.getByLabel("Email").fill("ada@example.com");
  await page.getByLabel("Application").selectOption("Electric vehicles");
  await page
    .getByLabel("Maximum operating temperature")
    .fill("180°C continuous");
  await page
    .getByLabel("Route and protection requirements")
    .fill(
      "Battery perimeter route with vibration, salt exposure, and a thermal barrier requirement.",
    );
  await page.getByRole("button", { name: "Save consultation draft" }).click();
  await expect(page.getByText(/saved in this browser only/)).toBeVisible();
  const stored = await page.evaluate(() =>
    localStorage.getItem("harness-atlas-consultation"),
  );
  expect(stored).toContain("ada@example.com");
  expect(errors).toEqual([]);
});

test("application and source routes render", async ({ page }) => {
  await page.goto("/applications/electric-vehicles");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Electric vehicles",
  );
  await expect(page.getByText("Battery perimeter")).toBeVisible();
  await page.goto("/sources");
  await expect(page.getByText("No borrowed product imagery.")).toBeVisible();
  await expect(page.getByText("Periflex PS product page")).toBeVisible();
});

test("representative pages have no serious accessibility violations", async ({
  page,
}) => {
  for (const route of ["/", "/solutions", "/solutions/periflex-ps", "/engineering", "/compare", "/consult", "/applications", "/sources"]) {
    await page.goto(route);
    const result = await new AxeBuilder({ page })
      .analyze();
    expect(
      result.violations.filter((violation) =>
        ["critical", "serious"].includes(violation.impact ?? ""),
      ),
      `Accessibility violations on ${route}`,
    ).toEqual([]);
  }
});
});

test("mobile inspection supports touch and keeps navigation accessible", { tag: "@phone" }, async ({ page }) => {
  await page.goto("/");
  const viewer = page.locator(".atlas-viewer").first();
  await viewer.locator(".viewer-stage").tap();
  await expect(viewer).toHaveAttribute("data-live", "true");
  await page.getByRole("button", { name: "Reset view" }).tap();
  await expect(viewer).toHaveAttribute("data-live", "false");
  await page.getByRole("button", { name: "Expand viewer" }).tap();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Close viewer" }).tap();
  await expect(page.getByRole("button", { name: "Menu" })).toBeVisible();
});

test("mobile menu and fallback experience work", { tag: "@phone" }, async ({ page }, testInfo) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Wire harness");
  await expect(page.locator(".viewer-poster img")).toBeVisible();
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("banner").getByRole("link", { name: "Harness Atlas home" }).click();
  await expect(page.getByRole("button", { name: "Menu" })).toHaveAttribute("aria-expanded", "false");
  await page.getByText("Menu", { exact: true }).click();
  await page
    .getByRole("navigation", { name: "Mobile navigation" })
    .getByRole("link", { name: "Applications", exact: true })
    .click();
  await expect(page).toHaveURL(/\/applications/);
  await page.screenshot({
    path: testInfo.outputPath("applications-mobile.png"),
  });
});
