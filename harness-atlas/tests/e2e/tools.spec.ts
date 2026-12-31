import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("selector explains its score, resets and passes route details into a draft", async ({ page }) => {
  await page.goto("/engineering");
  await page.getByText("How the score works").click();
  await expect(page.getByText(/3 per matching threat/)).toBeVisible();

  const slider = page.getByRole("slider");
  await slider.press("End");
  await expect(slider).toHaveValue("350");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(slider).toHaveValue("150");

  await page.getByLabel("Application").selectOption("EV");
  await slider.press("ArrowRight");
  await page.getByRole("link", { name: "Create consultation draft" }).click();
  await expect(page.getByLabel("Application")).toHaveValue("Electric vehicles");
  await expect(page.getByLabel("Maximum operating temperature")).toHaveValue("155°C continuous");
  await expect(page.getByRole("checkbox", { checked: true }).first()).toBeVisible();
});

test("comparison searches products, hides shared properties and transfers the shortlist", async ({ page }) => {
  await page.goto("/compare");
  await page.getByRole("button", { name: "Try an example" }).click();
  await page.getByRole("button", { name: "Remove Revitex VSC25" }).click();
  await page.getByRole("searchbox").fill("Periflex PO");
  await page.getByRole("checkbox", { name: /Periflex PO/ }).check();
  await expect(page).toHaveURL(/products=periflex-ps,periflex-po/);
  await page.reload();

  const material = page.getByRole("rowheader", { name: "Material" });
  await expect(material).toBeVisible();
  await page.getByLabel("Differences only").check();
  await expect(material).toHaveCount(0);
  await expect(page.getByRole("rowheader", { name: "Construction" })).toBeVisible();

  await page.getByRole("link", { name: "Create consultation draft" }).click();
  await expect(page.getByText("2 of 6 products selected")).toBeVisible();
  const search = page.getByRole("searchbox");
  await search.fill("Mechanical");
  await search.press("Enter");
  await expect(search).toBeFocused();
  await expect(page.getByText(/The draft was not saved/)).toHaveCount(0);
  await page.getByRole("button", { name: "Remove Periflex PS" }).click();
  await expect(page.getByText("1 of 6 products selected")).toBeVisible();
});

test("a saved draft requires explicit restore and a failed write never reports success", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("harness-atlas-consultation", JSON.stringify({
      name: "Ada Engineer",
      email: "ada@example.com",
      application: "Railway",
      temperature: "150°C continuous",
      requirements: "Vibration and abrasion at a bogie cable guide.",
      products: ["periflex-ps"],
      createdAt: "2026-01-01T00:00:00.000Z",
    }));
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "harness-atlas-consultation") throw new Error("Storage unavailable");
      write.call(this, key, value);
    };
  });
  await page.goto("/consult");
  await expect(page.getByLabel("Email")).toHaveValue("");
  await page.getByRole("button", { name: "Restore last saved draft" }).click();
  await expect(page.getByLabel("Email")).toHaveValue("ada@example.com");
  await expect(page.getByRole("checkbox", { name: /Periflex PS/ })).toBeChecked();
  await page.getByRole("button", { name: "Save consultation draft" }).click();
  await expect(page.getByText(/Check that your browser allows local storage/)).toBeVisible();
  await expect(page.getByText(/saved in this browser only/)).toHaveCount(0);
});

test("mobile comparison navigates hidden columns without scrolling the whole page", { tag: "@phone" }, async ({ page }) => {
  await page.goto("/compare?products=periflex-ps,periflex-po,periflex-nsg,periflex-png");
  const next = page.getByRole("button", { name: "Next product" });
  const previous = page.getByRole("button", { name: "Previous product" });
  await expect(previous).toBeDisabled();
  await next.click();
  await expect(previous).toBeEnabled();
  await next.click();
  await expect(next).toBeDisabled();
  await expect(page.getByRole("link", { name: "Periflex PNG" })).toBeInViewport();
  await previous.click();
  await expect(next).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
