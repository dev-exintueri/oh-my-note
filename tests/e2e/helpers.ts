import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Locator, type Page } from "@playwright/test";
import { classifySource, DEFAULT_CREATE_EXT, DEFAULT_REJECT_EXT } from "../../src/shared/ext-rules";

export const GITHUB_URL = "https://github.com/org/the-app.git";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../..");
const SAMPLE_FRONTEND = join(repoRoot, "fixtures", "sample-frontend");
const EXPECTED_PATH = join(repoRoot, "fixtures", "expected-sources.json");

let nextPort = 5400 + (process.pid % 200);

export type ExpectedSources = Record<string, string[]>;

export function loadExpectedSources(): ExpectedSources {
  return JSON.parse(readFileSync(EXPECTED_PATH, "utf8")) as ExpectedSources;
}

export type E2EDirs = {
  root: string;
  docs: string;
  frontend: string;
  origin: string;
  startCommand: string;
};

export function allocServer(): { origin: string; startCommand: string } {
  const port = nextPort++;
  return {
    origin: `http://127.0.0.1:${port}`,
    startCommand: `npx vite --host 127.0.0.1 --port ${port}`,
  };
}

function copySampleFrontend(dest: string): void {
  mkdirSync(dest, { recursive: true });
  cpSync(SAMPLE_FRONTEND, dest, {
    recursive: true,
    filter: (src) => {
      const rel = relative(SAMPLE_FRONTEND, src);
      if (!rel || rel === ".") return true;
      const parts = rel.split(sep);
      return !parts.includes("node_modules") && !parts.includes(".git");
    },
  });
  const nm = join(SAMPLE_FRONTEND, "node_modules");
  if (existsSync(nm)) {
    symlinkSync(nm, join(dest, "node_modules"), "junction");
  } else {
    execFileSync("npm", ["ci"], { cwd: dest, stdio: "inherit" });
  }
}

function initFrontendGit(frontend: string): void {
  execFileSync("git", ["init"], { cwd: frontend });
  execFileSync("git", ["remote", "add", "origin", GITHUB_URL], { cwd: frontend });
}

export function createTempWorkspace(): E2EDirs {
  const root = mkdtempSync(join(tmpdir(), "omn-e2e-"));
  const docs = join(root, "docs");
  const frontend = join(root, "frontend");
  mkdirSync(docs);
  copySampleFrontend(frontend);
  initFrontendGit(frontend);
  return { root, docs, frontend, ...allocServer() };
}

export function cleanupTemp(root: string): void {
  rmSync(root, { recursive: true, force: true });
}

function envRecord(extra: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) out[key] = value;
  }
  // Parent shells (including this agent) often set ELECTRON_RUN_AS_NODE=1,
  // which makes the Electron binary behave like Node and refuse to boot the app.
  delete out.ELECTRON_RUN_AS_NODE;
  return { ...out, MY_APP_NOTE_E2E: "1", ...extra };
}

export async function launchApp(tmpDocs: string, extraEnv: Record<string, string> = {}) {
  const userDataDir = mkdtempSync(join(dirname(tmpDocs), "omn-user-"));
  const { _electron } = await import("playwright");
  const electronPath = String((await import("electron")).default);
  const app = await _electron.launch({
    executablePath: electronPath,
    args: [`--user-data-dir=${userDataDir}`, ".", `--workspace=${tmpDocs}`, "--no-sandbox"],
    cwd: repoRoot,
    timeout: 60_000,
    env: envRecord({
      E2E_DOCS: tmpDocs,
      ...extraEnv,
    }),
  });
  const page = await app.firstWindow();
  await page.getByTestId("title-settings").waitFor();
  return { app, page };
}

export async function completeWizard(
  page: Page,
  dirs: E2EDirs,
  overrides: { startCommand?: string; origin?: string } = {}
): Promise<void> {
  await page.getByTestId("welcome-new").click();
  await page.getByTestId("wizard-github").waitFor();
  await page.getByTestId("wizard-github").fill(GITHUB_URL);
  await page.getByTestId("wizard-start").fill(overrides.startCommand ?? dirs.startCommand);
  await page.getByTestId("wizard-origin").fill(overrides.origin ?? dirs.origin);
  await page.getByTestId("wizard-frontend").fill(dirs.frontend);
  await page.getByTestId("wizard-submit").click();
}

export async function waitForConfigFiles(docs: string): Promise<void> {
  await expect.poll(() => existsSync(join(docs, ".config", "settings.json"))).toBe(true);
  await expect.poll(() => existsSync(join(docs, ".config", "settings.local.json"))).toBe(true);
  await expect.poll(() => existsSync(join(docs, ".config", ".gitignore"))).toBe(true);
  await expect.poll(() => existsSync(join(docs, "src/pages/Home.md"))).toBe(true);
}

export function expectedPageSources(route: string): string[] {
  return (loadExpectedSources()[route] ?? []).filter(
    (rel) => classifySource(rel, DEFAULT_CREATE_EXT, DEFAULT_REJECT_EXT, []) !== "reject"
  );
}

export async function expectVisibleBox(locator: Locator): Promise<void> {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, "expected a visible box").toBeTruthy();
  expect(box!.width).toBeGreaterThan(8);
  expect(box!.height).toBeGreaterThan(8);
}

export async function openFrontendFile(page: Page, rel: string): Promise<void> {
  const file = page.locator(`[data-testid="frontend-file"][data-rel="${rel}"]`);
  if (!(await file.isVisible().catch(() => false))) {
    await page.getByTestId("rail-files").click();
  }
  await file.click();
}

export async function startServer(page: Page): Promise<void> {
  await page.getByTestId("title-server").click();
}

function parseMissingDialog(page: Page): Promise<string[]> {
  return page.getByTestId("missing-main").allTextContents().then((names) =>
    names.map((line) => line.trim()).filter((line) => line.length > 0)
  );
}

export async function waitForMissingMains(page: Page, expected?: string[]): Promise<string[]> {
  const dialog = page.getByTestId("dialog-missing-mains");
  await expect(dialog).toBeVisible();
  if (expected) {
    await expect
      .poll(async () => (await parseMissingDialog(page)).slice().sort().join("\n"))
      .toEqual([...expected].sort().join("\n"));
    return [...expected];
  }
  let last = "";
  let stable = 0;
  for (let i = 0; i < 40; i++) {
    const current = (await parseMissingDialog(page)).slice().sort().join("\n");
    if (current === last && current.length > 0) stable += 1;
    else {
      last = current;
      stable = 0;
    }
    if (stable >= 5) return last.split("\n").filter(Boolean);
    await page.waitForTimeout(200);
  }
  return last.split("\n").filter(Boolean);
}

export async function acceptMains(page: Page): Promise<void> {
  await page.getByTestId("dialog-accept").click();
  await expect(page.getByTestId("dialog-missing-mains")).toBeHidden();
}

export async function rejectMains(page: Page): Promise<void> {
  await page.getByTestId("dialog-reject").click();
  await expect(page.getByTestId("dialog-missing-mains")).toBeHidden();
}

export async function cardSourceRels(page: Page): Promise<string[]> {
  return page.locator('[data-testid="doc-card"]').evaluateAll((nodes) =>
    nodes
      .map((node) => node.getAttribute("data-source-rel") ?? "")
      .filter((rel) => rel.length > 0)
  );
}

export async function cardRelPaths(page: Page): Promise<string[]> {
  return page.locator("[data-card-id]").evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("data-card-id") ?? "").filter(Boolean)
  );
}

export async function setPagePath(page: Page, path: string): Promise<void> {
  await page.getByTestId("path-input").fill(path);
  await page.getByTestId("path-input").press("Enter");
}
