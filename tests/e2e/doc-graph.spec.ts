import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  cleanupTemp,
  completeWizard,
  createTempWorkspace,
  expectVisibleBox,
  launchApp,
  openFrontendFile,
  waitForConfigFiles,
} from "./helpers";

test("scan creates mains and rejected list, wiki type opens and closes a visible hop", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    await expect.poll(() => existsSync(join(dirs.docs, "src/pages/Home.md"))).toBe(true);
    await page.getByTestId("rail-files").click();
    await expectVisibleBox(page.getByTestId("docs-tree").getByText("src/pages/Home.md"));
    await page.getByTestId("rail-rejected").click();
    await expectVisibleBox(page.getByText("src/App.css"));

    await openFrontendFile(page, "src/pages/Home.tsx");
    await expectVisibleBox(page.getByTestId("doc-card").first());
    const tabsBefore = await page.getByTestId("page-tab").count();
    const editor = page.locator('[data-card-id="src/pages/Home.md"] [data-testid="md-editor-source"] .cm-content');
    await editor.click();
    await page.keyboard.press("End");
    await page.keyboard.type("\n[[Related note]]");
    await expect.poll(async () => page.getByTestId("doc-card").count()).toBeGreaterThan(1);
    await expect(page.getByTestId("page-tab")).toHaveCount(tabsBefore);
    await expect(page.getByTestId("open-doc-tab")).toHaveCount(await page.getByTestId("doc-card").count());
    await expectVisibleBox(page.locator('[data-card-id="Related note.md"]'));
    expect(existsSync(join(dirs.docs, "R.md"))).toBe(false);
    expect(existsSync(join(dirs.docs, "Re.md"))).toBe(false);
    expect(existsSync(join(dirs.docs, "Rel.md"))).toBe(false);
    const backlink = page.locator(
      '[data-card-id="Related note.md"] [data-testid="doc-backlink"][data-rel="src/pages/Home.md"]'
    );
    await expectVisibleBox(backlink);
    await backlink.click({ timeout: 15_000, force: true });
    await expect(page.getByTestId("path-input")).toHaveValue("/src/pages/Home.tsx");

    await editor.click();
    await page.keyboard.press("Meta+ArrowDown");
    await page.keyboard.down("Shift");
    for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowLeft");
    await page.keyboard.up("Shift");
    await page.keyboard.press("Backspace");
    await expect(page.locator('[data-card-id="Related note.md"]')).toHaveCount(0);

    await openFrontendFile(page, "src/pages/Settings.tsx");
    await expect(page.locator('[data-card-id="Related note.md"]')).toHaveCount(0);
    await expectVisibleBox(page.locator('[data-source-rel="src/pages/Settings.tsx"]'));
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("wiki recreate after hop delete persists hop editor writes", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    await openFrontendFile(page, "src/pages/Home.tsx");
    await expectVisibleBox(page.getByTestId("doc-card").first());

    const editor = page.locator(
      '[data-card-id="src/pages/Home.md"] [data-testid="md-editor-source"] .cm-content'
    );
    const hopCard = page.locator('[data-card-id="Related note.md"]');
    const hopAbs = join(dirs.docs, "Related note.md");

    await editor.click();
    await page.keyboard.press("End");
    await page.keyboard.type("\n[[Related note]]");
    await expectVisibleBox(hopCard);
    await expect.poll(() => existsSync(hopAbs)).toBe(true);

    await editor.click();
    await page.keyboard.press("Meta+ArrowDown");
    await page.keyboard.down("Shift");
    for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowLeft");
    await page.keyboard.up("Shift");
    await page.keyboard.press("Backspace");
    await expect(hopCard).toHaveCount(0);

    // Wait out hop create self-write ignore (1.5s) so unlink is a real doc-delete.
    await page.waitForTimeout(1800);
    if (existsSync(hopAbs)) unlinkSync(hopAbs);
    await expect.poll(() => existsSync(hopAbs)).toBe(false);

    await editor.click();
    await page.keyboard.press("End");
    await page.keyboard.type("\n[[Related note]]");
    await expect.poll(() => existsSync(hopAbs)).toBe(true);
    await expectVisibleBox(hopCard);

    const hopEditor = hopCard.locator('[data-testid="md-editor-source"] .cm-content');
    const marker = `RECREATE_WRITE_${Date.now()}`;
    await hopEditor.click();
    await page.keyboard.press("End");
    await page.keyboard.type(`\n${marker}`);
    await page.waitForTimeout(500);
    await expect
      .poll(() => (existsSync(hopAbs) ? readFileSync(hopAbs, "utf8") : ""))
      .toContain(marker);
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("ask-only source shows a real overlay under the title bar", async () => {
  const dirs = createTempWorkspace();
  writeFileSync(join(dirs.frontend, "src/extra.mjs"), "export {}\n");
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    await openFrontendFile(page, "src/extra.mjs");
    const overlay = page.getByTestId("dialog-missing-mains");
    await expect(overlay).toBeVisible();
    await expectVisibleBox(overlay.locator(".dialog"));
    const title = await page.getByTestId("title-settings").boundingBox();
    const dlg = await overlay.locator(".dialog").boundingBox();
    expect(title && dlg).toBeTruthy();
    expect(dlg!.y).toBeGreaterThanOrEqual(title!.y + title!.height - 1);
    await expect(page.getByTestId("browser-host")).toHaveAttribute("data-hidden", "true");
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("docs tree opens a main path and ignores hop-only notes", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    await page.getByTestId("rail-files").click();
    const homeDoc = page.getByTestId("docs-tree").getByText("src/pages/Home.md");
    await expectVisibleBox(homeDoc);
    await homeDoc.click({ timeout: 15_000, force: true });
    await expect(page.getByTestId("path-input")).toHaveValue("/src/pages/Home.tsx");
    const cardsBefore = await page.getByTestId("doc-card").count();
    writeFileSync(join(dirs.docs, "Related note.md"), "# Related note\n");
    const hopDoc = page.locator('[data-testid="docs-file"][data-rel="Related note.md"]');
    await expectVisibleBox(hopDoc);
    await hopDoc.click({ timeout: 15_000, force: true });
    await expect(page.getByTestId("doc-card")).toHaveCount(cardsBefore);
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});
