import { app, BrowserWindow, dialog, ipcMain } from "electron";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { LocalSettings, SharedSettings } from "../shared/types";
import { DEFAULT_LOCAL, writeLocal } from "./config-io";
import { DevServer } from "./dev-server";
import { WorkspaceWatcher } from "./file-watcher";
import { docsCommit, docsPull, docsPush, docsStatus } from "./git-docs";
import { cloneFrontend, pullFrontend, verifyFrontendPath } from "./git-frontend";
import { createWorkspace, openWorkspace } from "./workspace";
import { attachWorkspaceSession } from "./workspace-session";

const here = dirname(fileURLToPath(import.meta.url));

type WizardPayload = {
  githubUrl: string;
  startCommand: string;
  origin: string;
  frontendPath: string;
};

let mainWindow: BrowserWindow | null = null;
let workspaceRoot: string | null = null;
let shared: SharedSettings | null = null;
let local: LocalSettings | null = null;

const server = new DevServer();
const watcher = new WorkspaceWatcher();

function send(channel: string, ...args: unknown[]): void {
  mainWindow?.webContents.send(channel, ...args);
}

watcher.on("doc-change", (absPath) => send("events:doc-change", absPath));
watcher.on("doc-delete", (absPath) => send("events:doc-delete", absPath));
server.onLog((chunk) => send("events:server-log", chunk));

function attachWorkspace(root: string, nextShared: SharedSettings, nextLocal: LocalSettings): void {
  attachWorkspaceSession({
    server,
    watcher,
    root,
    frontendPath: nextLocal.frontendPath,
  });
  workspaceRoot = root;
  shared = nextShared;
  local = nextLocal;
}

function requireRoot(): string {
  if (!workspaceRoot) throw new Error("NO_WORKSPACE");
  return workspaceRoot;
}

async function pickDirectory(): Promise<string | null> {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ["openDirectory", "createDirectory"],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
}

function fail(err: unknown): { ok: false; error: string } {
  return { ok: false, error: err instanceof Error ? err.message : String(err) };
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    title: "my-app-note",
    width: 1280,
    height: 800,
    webPreferences: {
      preload: existsSync(join(here, "../preload/index.mjs"))
        ? join(here, "../preload/index.mjs")
        : join(here, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  mainWindow.setTitle("my-app-note");

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void mainWindow.loadFile(join(here, "../renderer/index.html"));
  }
}

function registerIpc(): void {
  ipcMain.handle("workspace:new", async (_event, payload: WizardPayload) => {
    const root = await pickDirectory();
    if (!root) return { ok: false, cancelled: true };
    try {
      const nextShared: SharedSettings = {
        frontend: {
          githubUrl: payload.githubUrl,
          startCommand: payload.startCommand,
          origin: payload.origin,
          ignore: [],
        },
      };
      createWorkspace(root, nextShared);
      const nextLocal: LocalSettings = { ...DEFAULT_LOCAL, frontendPath: payload.frontendPath };
      writeLocal(root, nextLocal);
      attachWorkspace(root, nextShared, nextLocal);
      return { ok: true, root, shared: nextShared, local: nextLocal };
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle("workspace:open", async () => {
    const root = await pickDirectory();
    if (!root) return { ok: false, cancelled: true };
    try {
      const opened = openWorkspace(root);
      attachWorkspace(root, opened.shared, opened.local);
      return { ok: true, root, shared: opened.shared, local: opened.local };
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle("workspace:state", async () => {
    if (!workspaceRoot || !shared || !local) return null;
    return { root: workspaceRoot, shared, local };
  });

  ipcMain.handle("server:start", async () => {
    if (!local || !shared) throw new Error("NO_WORKSPACE");
    await server.start(local.frontendPath, shared.frontend.startCommand, shared.frontend.origin);
  });
  ipcMain.handle("server:stop", async () => {
    server.stop();
  });
  ipcMain.handle("server:logs", async () => server.logs);

  ipcMain.handle("page:add", async () => ({ path: "/" }));
  ipcMain.handle("page:close", async () => null);
  ipcMain.handle("page:activate", async () => null);
  ipcMain.handle("page:setPath", async () => null);

  ipcMain.handle("docs:read", async () => "");
  ipcMain.handle("docs:write", async () => null);
  ipcMain.handle("docs:create", async () => null);
  ipcMain.handle("docs:tree", async () => []);

  ipcMain.handle("mains:respond", async () => null);
  ipcMain.handle("rejected:list", async () => local?.rejectedMains ?? []);
  ipcMain.handle("rejected:remove", async () => null);
  ipcMain.handle("rejected:create", async () => null);

  ipcMain.handle("gitDocs:status", async () => docsStatus(requireRoot()));
  ipcMain.handle("gitDocs:commit", async (_event, message: string) => docsCommit(requireRoot(), message));
  ipcMain.handle("gitDocs:pull", async () => docsPull(requireRoot()));
  ipcMain.handle("gitDocs:push", async () => docsPush(requireRoot()));

  ipcMain.handle("gitFrontend:verify", async () => {
    if (!local || !shared) throw new Error("NO_WORKSPACE");
    return verifyFrontendPath(local.frontendPath, shared.frontend.githubUrl);
  });
  ipcMain.handle("gitFrontend:clone", async () => {
    if (!local || !shared) throw new Error("NO_WORKSPACE");
    await cloneFrontend(local.frontendPath, shared.frontend.githubUrl, local.githubToken);
  });
  ipcMain.handle("gitFrontend:pull", async () => {
    if (!local) throw new Error("NO_WORKSPACE");
    await pullFrontend(local.frontendPath);
  });
}

app.setName("my-app-note");

app.whenReady().then(() => {
  registerIpc();
  createWindow();
});

app.on("window-all-closed", () => {
  watcher.close();
  server.stop();
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
