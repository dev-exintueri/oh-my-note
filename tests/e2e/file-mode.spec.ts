import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  cleanupTemp,
  completeWizard,
  createTempWorkspace,
  expectVisibleBox,
  launchApp,
  openFrontendFile,
  setPagePath,
  waitForConfigFiles,
} from "./helpers";

test("opens index.html without a server and can create the mirrored main", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs, { startCommand: "", origin: "" });
    await waitForConfigFiles(dirs.docs);
    await setPagePath(page, "/index.html");
    await expect(page.getByTestId("path-input")).toHaveValue("/index.html");
    await expect(page.getByTestId("dialog-missing-mains")).toBeHidden();
    await expectVisibleBox(page.locator('[data-source-rel="index.html"]'));
    expect(existsSync(join(dirs.docs, "index.md"))).toBe(true);
    expect(readFileSync(join(dirs.docs, "index.md"), "utf8")).toContain("source: index.html");
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("opens a tsx file from the frontend tree", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs, { startCommand: "", origin: "" });
    await waitForConfigFiles(dirs.docs);
    await openFrontendFile(page, "src/pages/Home.tsx");
    await expect(page.getByTestId("path-input")).toHaveValue("/src/pages/Home.tsx");
    await expect(page.getByTestId("dialog-missing-mains")).toBeHidden();
    await expectVisibleBox(page.locator('[data-source-rel="src/pages/Home.tsx"]'));
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("shows page-error for a missing path without origin", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs, { startCommand: "", origin: "" });
    await waitForConfigFiles(dirs.docs);
    await setPagePath(page, "/home");
    await expect(page.getByTestId("page-error")).toBeVisible();
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("quick guide Source opens a frontend file", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs, { startCommand: "", origin: "" });
    await waitForConfigFiles(dirs.docs);
    await page.getByTestId("title-guide").click();
    await page.getByTestId("quick-guide-input").fill("Home.tsx");
    await page.locator('[data-testid="quick-guide-item"][data-kind="source"]').first().click();
    await expect(page.getByTestId("path-input")).toHaveValue("/src/pages/Home.tsx");
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});
