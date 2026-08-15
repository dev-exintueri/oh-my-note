import { test, expect } from "@playwright/test";
import {
  cleanupTemp,
  completeWizard,
  createTempWorkspace,
  launchApp,
  waitForConfigFiles,
} from "./helpers";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

test("opens settings from the gear after a workspace exists", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    await expect(page.getByTestId("settings-view")).toHaveCount(0);
    await page.getByTestId("title-settings").click();
    await expect(page.getByTestId("settings-view")).toBeVisible();
    await expect(page.getByTestId("wizard-github")).toBeVisible();
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("theme select sets data-theme on html", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await page.getByTestId("title-settings").click();
    await page.getByTestId("settings-theme").selectOption("light");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("quick guide opens and can open a doc by name", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    mkdirSync(join(dirs.docs, "notes"), { recursive: true });
    writeFileSync(join(dirs.docs, "notes", "GuideHit.md"), "# GuideHit\nunique-guide-token\n");
    await page.getByTestId("title-guide").click();
    await expect(page.getByTestId("quick-guide")).toBeVisible();
    await page.getByTestId("quick-guide-input").fill("GuideHit");
    await expect(page.locator('[data-testid="quick-guide-item"][data-kind="file"]')).toBeVisible();
    await page.locator('[data-testid="quick-guide-item"][data-kind="file"]').click();
    await expect(page.getByTestId("doc-card")).toContainText("GuideHit");
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("page tab click leaves settings", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    await page.getByTestId("title-settings").click();
    await expect(page.getByTestId("settings-view")).toBeVisible();
    await page.getByTestId("page-tab").click();
    await expect(page.getByTestId("settings-view")).toHaveCount(0);
    await expect(page.getByTestId("path-input")).toBeVisible();
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("new tab button leaves settings and shows the page", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    await page.getByTestId("title-settings").click();
    await expect(page.getByTestId("settings-view")).toBeVisible();
    await page.getByTestId("page-tab-add").click();
    await expect(page.getByTestId("settings-view")).toHaveCount(0);
    await expect(page.getByTestId("path-input")).toBeVisible();
    await expect(page.getByTestId("page-tab")).toHaveCount(2);
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("quick guide file pick leaves settings and opens the doc", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    mkdirSync(join(dirs.docs, "notes"), { recursive: true });
    writeFileSync(join(dirs.docs, "notes", "GuideHit.md"), "# GuideHit\nunique-guide-token\n");
    await page.getByTestId("title-settings").click();
    await expect(page.getByTestId("settings-view")).toBeVisible();
    await page.getByTestId("title-guide").click();
    await page.getByTestId("quick-guide-input").fill("GuideHit");
    await expect(page.locator('[data-testid="quick-guide-item"][data-kind="file"]')).toBeVisible();
    await page.locator('[data-testid="quick-guide-item"][data-kind="file"]').click();
    await expect(page.getByTestId("doc-card")).toContainText("GuideHit");
    await expect(page.getByTestId("settings-view")).toHaveCount(0);
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("text search shows a Text row", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    mkdirSync(join(dirs.docs, "notes"), { recursive: true });
    writeFileSync(join(dirs.docs, "notes", "Body.md"), "unique-guide-token in body\n");
    await page.getByTestId("title-guide").click();
    await page.getByTestId("quick-guide-input").fill("unique-guide-token");
    await expect(page.locator('[data-testid="quick-guide-item"][data-kind="text"]')).toBeVisible();
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});
