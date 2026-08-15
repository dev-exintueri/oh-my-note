import { test, expect } from "@playwright/test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  cleanupTemp,
  completeWizard,
  createTempWorkspace,
  launchApp,
  waitForConfigFiles,
} from "./helpers";

test("scenario 1: New workspace wizard writes the three .config files", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    expect(existsSync(join(dirs.docs, ".config", "settings.json"))).toBe(true);
    expect(existsSync(join(dirs.docs, ".config", "settings.local.json"))).toBe(true);
    expect(existsSync(join(dirs.docs, ".config", ".gitignore"))).toBe(true);
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});
