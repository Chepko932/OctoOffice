#!/usr/bin/env node
/**
 * One-off script: launch Chromium via Playwright, walk through the in-app
 * onboarding wizard, then capture all README screenshots at 2560x1440.
 *
 * Usage: node scripts/capture-readme-screenshots.mjs
 * Prereqs: dev server on http://127.0.0.1:8800, fresh DB (onboarding visible).
 */
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const BASE_URL = "http://127.0.0.1:8800";
const OUT_DIR = resolve(process.cwd(), "docs/screenshots");

const ONBOARDING_VIEWPORT = { width: 1440, height: 900 };
const MAIN_VIEWPORT = { width: 1920, height: 1080 };
const OFFICE_VIEWPORT = { width: 1440, height: 900 };

async function shoot(page, name) {
  const path = `${OUT_DIR}/${name}.png`;
  await page.screenshot({ path, type: "png", fullPage: false });
  console.log(`  ✓ ${name}.png`);
}

async function clickByText(page, text, { nth = 0 } = {}) {
  const locator = page.getByText(text, { exact: true }).nth(nth);
  await locator.waitFor({ state: "visible", timeout: 15000 });
  await locator.click();
}

async function waitSettle(page, ms = 900) {
  await page.waitForTimeout(ms);
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: ONBOARDING_VIEWPORT,
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();

  console.log(`> Opening ${BASE_URL}`);
  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await waitSettle(page, 1500);

  // ───── Onboarding wizard ─────
  // Step 1: Welcome
  await page.getByText("Welcome to").first().waitFor({ state: "visible", timeout: 20000 }).catch(() => {});
  await waitSettle(page);
  await shoot(page, "onboarding-01-welcome");
  await clickByText(page, "Next →");
  await waitSettle(page);

  // Step 2: Provider
  await shoot(page, "onboarding-02-provider");
  await clickByText(page, "Next →");
  await waitSettle(page);

  // Step 3: Extras
  await shoot(page, "onboarding-03-extras");
  await clickByText(page, "Next →");
  await waitSettle(page);

  // Step 4: Knowledge (skip vault)
  await shoot(page, "onboarding-04-knowledge");
  await clickByText(page, "Skip");
  await waitSettle(page, 1500);

  // Step 5: Ready
  await shoot(page, "onboarding-05-ready");
  await clickByText(page, "Launch Office →");
  await waitSettle(page, 2500);

  // Switch to larger viewport for main views
  await page.setViewportSize(MAIN_VIEWPORT);
  await waitSettle(page, 1500);

  // ───── Main app views (dark by default) ─────
  // Office (landing) — use fullscreen expand so the Pixi canvas dominates the frame
  await page.setViewportSize(OFFICE_VIEWPORT);
  await waitSettle(page, 1000);
  const expandBtn = page.getByText("↗ Expand").first();
  if (await expandBtn.count()) {
    await expandBtn.click();
    await waitSettle(page, 1500);
  }
  await shoot(page, "screenshot-office");
  // Exit fullscreen if possible, then switch back to main viewport for other views
  await page.keyboard.press("Escape").catch(() => {});
  await waitSettle(page, 800);
  await page.setViewportSize(MAIN_VIEWPORT);
  await waitSettle(page, 1000);

  // Tasks
  await clickByText(page, "TASKS");
  await waitSettle(page, 1200);
  await shoot(page, "screenshot-tasks");

  // Workflows
  await clickByText(page, "WORKFLOWS");
  await waitSettle(page, 1200);
  await shoot(page, "screenshot-workflows");

  // Roster
  await clickByText(page, "ROSTER");
  await waitSettle(page, 1200);
  await shoot(page, "screenshot-roster");

  // Settings (Config)
  await clickByText(page, "SETTINGS");
  await waitSettle(page, 1200);
  await shoot(page, "screenshot-config");

  // ───── Light theme: back to office, flip theme, reshoot ─────
  await clickByText(page, "OFFICE");
  await waitSettle(page, 1200);
  await page.setViewportSize(OFFICE_VIEWPORT);
  await waitSettle(page, 800);

  // Theme toggle: OctoOfficeTopBar has a button with title/aria-label for theme.
  // Try common selectors; fall back to evaluating document theme attribute.
  const themeBtn = page
    .locator('button[title*="theme" i], button[aria-label*="theme" i], button[title*="Light" i], button[title*="Dark" i]')
    .first();
  if (await themeBtn.count()) {
    await themeBtn.click();
  } else {
    // Fallback: set attribute directly so screenshot reflects light palette.
    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  }
  await waitSettle(page, 1200);
  const expandBtn2 = page.getByText("↗ Expand").first();
  if (await expandBtn2.count()) {
    await expandBtn2.click();
    await waitSettle(page, 1500);
  }
  await shoot(page, "screenshot-office-light");

  await browser.close();
  console.log("Done.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
