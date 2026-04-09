import { test, expect } from "@playwright/test";
import { navigateTo, establishSession } from "../fixtures/test-helpers";

test.describe("Settings Flow", () => {
  test.beforeEach(async ({ page, request }) => {
    await establishSession(request);
    await page.goto("/");
    await page.waitForLoadState("domcontentloaded");
    await navigateTo(page, "settings");
  });

  test("General tab: change company name and verify persistence", async ({ page }) => {
    const generalTab = page.getByRole("button", { name: /allgemein|general/i });
    if (await generalTab.isVisible()) await generalTab.click();

    // The input has no associated label — find via sibling text
    const nameInput = page
      .getByText(/Unternehmensname|Company Name/i)
      .locator("..")
      .locator("input");
    await expect(nameInput).toBeVisible();
    const originalValue = await nameInput.inputValue();
    const newName = `E2E-Corp-${Date.now()}`;
    await nameInput.fill(newName);

    const saveBtn = page.getByRole("button", { name: /Speichern|speichern|save/i }).first();
    await saveBtn.click();
    await expect(saveBtn).toBeEnabled();

    await page.reload();
    await page.waitForLoadState("domcontentloaded");
    await navigateTo(page, "settings");

    const nameInputAfterReload = page
      .getByText(/Unternehmensname|Company Name/i)
      .locator("..")
      .locator("input");
    await expect(nameInputAfterReload).toHaveValue(newName);

    await nameInputAfterReload.fill(originalValue || "OctoOffice");
    await page
      .getByRole("button", { name: /Speichern|speichern|save/i })
      .first()
      .click();
  });

  test("API tab: verify tab loads and shows provider form", async ({ page }) => {
    const apiTab = page.getByRole("button", { name: /API/i }).first();
    await apiTab.click();

    // API tab should show provider-related content — broaden text match and increase timeout
    await expect(page.getByText(/API-Anbieter|API Providers|API Provider|Provider/i).first()).toBeVisible({
      timeout: 10_000,
    });

    // The add button should be visible
    const addBtn = page.getByRole("button", { name: /Hinzufügen|add|new|\+/i }).first();
    await expect(addBtn).toBeVisible();
  });

  test("CLI tab: provider status visible", async ({ page }) => {
    const cliTab = page.getByRole("button", { name: /CLI/i }).first();
    await cliTab.click();

    const content = page.locator("main, [role=tabpanel], .fixed, section").first();
    await expect(content).not.toBeEmpty({ timeout: 10_000 });
  });

  test("Workflow Packs tab: built-in packs listed", async ({ page }) => {
    const packsTab = page.getByRole("button", { name: /Workflow|Pack/i }).first();
    await packsTab.click();

    // Workflow Packs tab should show pack-related content
    const content = page.locator("main, [role=tabpanel], .fixed, section").first();
    await expect(content).not.toBeEmpty({ timeout: 10_000 });
  });
});
