import { test, expect } from "@playwright/test";
import {
  cleanupTemp,
  completeWizard,
  createTempWorkspace,
  launchApp,
  startServer,
  waitForConfigFiles,
} from "./helpers";

test("scenario 9: a failed server start shows logs and leaves the browser empty", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs, {
      startCommand: 'node -e "process.exit(1)"',
      origin: "http://127.0.0.1:1",
    });
    await waitForConfigFiles(dirs.docs);
    await startServer(page);

    await page.getByTestId("rail-logs").click();
    await expect(page.locator(".rail-logs")).toContainText(/exited with code 1|START_FAILED|exit/i);
    await expect(page.getByTestId("doc-card")).toHaveCount(0);
    await expect(page.getByTestId("dialog-missing-mains")).toBeHidden();
    await expect(page.getByTestId("browser-placeholder")).toBeVisible();

    const guestUrl = await app.evaluate(async ({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      const children = win.contentView.children as Array<{ webContents?: { getURL(): string } }>;
      return children.map((child) => child.webContents?.getURL?.() ?? "");
    });
    expect(guestUrl.every((url) => !url || url === "about:blank")).toBe(true);
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});
