import { test, expect } from "@playwright/test";
import {
  cardSourceRels,
  cleanupTemp,
  completeWizard,
  createTempWorkspace,
  expectedPageSources,
  launchApp,
  setPagePath,
  startServer,
  waitForConfigFiles,
} from "./helpers";

test("scenario 2: starting the server on / asks for text mains only, then fills the side group", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    await startServer(page);
    const createSources = expectedPageSources("/");
    await expect.poll(async () => page.getByTestId("doc-card").count()).toBe(createSources.length);
    await expect(page.getByTestId("dialog-missing-mains")).toBeHidden();
    const sources = await cardSourceRels(page);
    expect(sources.sort()).toEqual([...createSources].sort());
    expect(sources).not.toContain("src/App.css");
    expect(sources.some((src) => src.toLowerCase().includes(".png") || src.includes("logo"))).toBe(
      false
    );
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("scenario 3: /settings has a different side source set than /", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    await startServer(page);
    await expect.poll(async () => page.getByTestId("doc-card").count()).toBe(expectedPageSources("/").length);
    const homeSources = await cardSourceRels(page);

    await setPagePath(page, "/settings");
    await expect.poll(async () => (await cardSourceRels(page)).sort()).not.toEqual(homeSources.sort());
    await expect(page.getByTestId("dialog-missing-mains")).toBeHidden();
    const settingsSources = await cardSourceRels(page);
    expect(settingsSources.sort()).toEqual([...expectedPageSources("/settings")].sort());
    expect(settingsSources).not.toContain("src/App.css");
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("scenario 4: /lazy grows sources after the dynamic import and asks only for the new main", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    await startServer(page);
    await expect.poll(async () => page.getByTestId("doc-card").count()).toBe(expectedPageSources("/").length);

    await setPagePath(page, "/lazy");
    await expect.poll(async () => page.getByTestId("doc-card").count()).toBe(expectedPageSources("/lazy").length);
    await expect(page.getByTestId("dialog-missing-mains")).toBeHidden();
    const sources = await cardSourceRels(page);
    expect(sources.sort()).toEqual([...expectedPageSources("/lazy")].sort());
    expect(sources).not.toContain("src/App.css");
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});
