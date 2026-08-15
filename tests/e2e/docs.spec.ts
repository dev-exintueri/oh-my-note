import { test, expect } from "@playwright/test";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  acceptMains,
  cardRelPaths,
  cleanupTemp,
  completeWizard,
  createTempWorkspace,
  launchApp,
  loadExpectedSources,
  rejectMains,
  startServer,
  waitForConfigFiles,
  waitForMissingMains,
} from "./helpers";

const expected = loadExpectedSources();

test("scenario 5: wiki link opens a doc in the same side group without a new top tab", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    await startServer(page);
    await waitForMissingMains(page);
    await acceptMains(page);
    await expect(page.getByTestId("doc-card")).toHaveCount(expected["/"].length);

    const editor = page.locator('[data-testid="md-editor-source"] .cm-content').first();
    await editor.click();
    await page.keyboard.press("End");
    await page.keyboard.type("\n[[Related note]]");
    await page.getByTestId("doc-card-mode").first().click();
    await expect(page.getByTestId("wiki-link").first()).toBeVisible();
    const tabsBefore = await page.getByTestId("page-tab").count();
    await page.getByTestId("wiki-link").first().click();
    await expect(page.getByTestId("page-tab")).toHaveCount(tabsBefore);
    await expect(page.getByTestId("doc-card")).toHaveCount(expected["/"].length + 1);
    const rels = await cardRelPaths(page);
    expect(rels.some((rel) => rel.endsWith("Related note.md") || rel === "Related note.md")).toBe(
      true
    );
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("scenario 6: side vertical tabs scroll to the card and follow body scroll", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    await startServer(page);
    await waitForMissingMains(page);
    await acceptMains(page);
    await expect(page.getByTestId("open-doc-tab")).toHaveCount(expected["/"].length);

    const lastTab = page.getByTestId("open-doc-tab").last();
    const lastTitle = (await lastTab.getAttribute("title")) ?? "";
    await lastTab.click();
    await expect(lastTab).toHaveAttribute("data-active", "true");
    const lastCard = page.locator(`[data-card-id="${lastTitle}"]`);
    await expect(lastCard).toBeVisible();
    await expect
      .poll(async () =>
        lastCard.evaluate((el) => {
          const root = el.closest(".doc-stack");
          if (!root) return false;
          const er = el.getBoundingClientRect();
          const rr = root.getBoundingClientRect();
          return er.top < rr.bottom && er.bottom > rr.top;
        })
      )
      .toBe(true);

    await page.locator(".doc-stack").evaluate((el) => {
      el.scrollTo({ top: 0, behavior: "instant" });
    });
    await expect
      .poll(async () => page.getByTestId("open-doc-tab").first().getAttribute("data-active"))
      .toBe("true");
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("scenario 7: rejecting mains records them; creating from the list writes the file and attaches it", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    await startServer(page);
    const missing = await waitForMissingMains(page);
    await rejectMains(page);

    const local = JSON.parse(
      readFileSync(join(dirs.docs, ".config", "settings.local.json"), "utf8")
    ) as { rejectedMains: string[] };
    expect(local.rejectedMains.sort()).toEqual([...missing].sort());

    await page.getByTestId("rail-rejected").click();
    const first = missing[0];
    await page.getByText(first, { exact: true }).click({ button: "right" });
    await page.getByTestId("rejected-create").click();

    const mainRel = first.replace(/\.[^.]+$/, ".md");
    await expect.poll(() => existsSync(join(dirs.docs, mainRel))).toBe(true);
    await expect(page.getByTestId("doc-card")).toHaveCount(1);
    const rels = await cardRelPaths(page);
    expect(rels).toContain(mainRel);
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("scenario 8: a clean external edit reloads the panel; deleting the file closes the tab", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    await startServer(page);
    await waitForMissingMains(page);
    await acceptMains(page);
    await expect(page.getByTestId("doc-card")).toHaveCount(expected["/"].length);

    const rels = await cardRelPaths(page);
    const targetRel = rels[0];
    const abs = join(dirs.docs, targetRel);
    await expect.poll(() => existsSync(abs)).toBe(true);

    // Wait out the self-write ignore window (1.5s) so the watcher treats this as external.
    await page.waitForTimeout(1800);
    const marker = `EXTERNAL_E2E_MARKER_${Date.now()}`;
    writeFileSync(abs, `---\nsource: src/main.tsx\n---\n# edited\n\n${marker}\n`, "utf8");
    await expect(page.locator('[data-testid="md-editor"]').first()).toContainText(marker);

    const tabsBefore = await page.getByTestId("open-doc-tab").count();
    unlinkSync(abs);
    await expect(page.getByTestId("open-doc-tab")).toHaveCount(tabsBefore - 1);
    await expect(page.locator(`[data-card-id="${targetRel}"]`)).toHaveCount(0);
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});
