import { test, expect } from "@playwright/test";
import {
  acceptMains,
  cardSourceRels,
  cleanupTemp,
  completeWizard,
  createTempWorkspace,
  launchApp,
  loadExpectedSources,
  setPagePath,
  startServer,
  waitForConfigFiles,
  waitForMissingMains,
} from "./helpers";

const expected = loadExpectedSources();

test("scenario 2: starting the server on / asks for text mains only, then fills the side group", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    await startServer(page);
    const missing = await waitForMissingMains(page, expected["/"]);
    expect(missing.sort()).toEqual([...expected["/"]].sort());
    expect(missing.some((src) => src.toLowerCase().includes(".png") || src.includes("logo"))).toBe(
      false
    );
    await acceptMains(page);
    await expect(page.getByTestId("doc-card")).toHaveCount(expected["/"].length);
    const sources = await cardSourceRels(page);
    expect(sources.sort()).toEqual([...expected["/"]].sort());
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
    await waitForMissingMains(page);
    await acceptMains(page);
    await expect(page.getByTestId("doc-card")).toHaveCount(expected["/"].length);
    const homeSources = await cardSourceRels(page);

    await setPagePath(page, "/settings");
    const settingsMissing = await waitForMissingMains(page);
    expect(settingsMissing).toEqual(expect.arrayContaining(["src/pages/Settings.tsx"]));
    expect(settingsMissing.some((src) => src.includes("Home.tsx"))).toBe(false);
    await acceptMains(page);
    await expect.poll(async () => (await cardSourceRels(page)).sort()).not.toEqual(homeSources.sort());
    const settingsSources = await cardSourceRels(page);
    expect(settingsSources.sort()).toEqual([...expected["/settings"]].sort());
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
    await waitForMissingMains(page);
    await acceptMains(page);
    await expect(page.getByTestId("doc-card")).toHaveCount(expected["/"].length);

    await setPagePath(page, "/lazy");
    const missing = await waitForMissingMains(page);
    expect(missing).toEqual(["src/pages/LazyPage.tsx"]);
    await acceptMains(page);
    await expect(page.getByTestId("doc-card")).toHaveCount(expected["/lazy"].length);
    const sources = await cardSourceRels(page);
    expect(sources.sort()).toEqual([...expected["/lazy"]].sort());
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});
