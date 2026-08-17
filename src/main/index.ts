import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from "electron";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isRendererEntryUrl, shouldOpenExternally } from "../shared/window-nav";
import { applyDoc, emptyGraph, ensureWikiTargets, hopsFromMains, mainsFromGraph, removeDoc } from "../shared/doc-graph";
import { recomputeGroup, withBacklinks } from "../shared/doc-group";
import { DEFAULT_CREATE_EXT, DEFAULT_REJECT_EXT, parseExtList } from "../shared/ext-rules";
import { renderMainDocTemplate } from "../shared/main-doc";
import { resolveMainDocRelPath, toPosix } from "../shared/path-mirror";
import {
  dismissMissingForPage,
  isActivePageEvent,
  updatePendingMains
} from "../shared/page-events";
import { forgetDocRel } from "../shared/page-user-opened";
import { dropLoadedSource } from "../shared/loaded-sources";
import { addRejected, removeRejected } from "../shared/rejected-mains";
import { addRecentDoc, addRecentPage, emptyRecents } from "../shared/recents";
import { planSourceActions } from "../shared/source-actions";
import { isThemePref } from "../shared/theme";
import type { DocCard, LocalSettings, SharedSettings } from "../shared/types";
import { parseUiSettings, writeUiSettings } from "../shared/ui-settings";
import { readPrefs, writePrefs } from "./app-prefs";
import { buildAppMenu } from "./app-menu";
import {
  applyLocalFrontendPathPatch,
  DEFAULT_LOCAL,
  mergeSharedSettingsPatch,
  sharedSettingsExists,
  writeLocal,
  writeShared,
} from "./config-io";
import { DevServer } from "./dev-server";
import { rebuildGraphFromVault, writeGraphFile } from "./doc-graph-store";
import { createDebouncedGraphWrite } from "./debounced-graph-write";
import { searchMarkdown } from "./docs-search";
import { WorkspaceWatcher } from "./file-watcher";
import { applyOneFrontendSource, frontendSourcePersist, scanFrontendSources } from "./frontend-scan";
import { docsAddRemote, docsCommit, docsPull, docsPush, docsStatus } from "./git-docs";
import { cloneFrontend, pullFrontend, verifyFrontendPath } from "./git-frontend";
import { listFrontendFiles } from "./frontend-tree";
import { PageSessionManager } from "./page-session";
import { createWorkspace, directoryCreateBlockReason, openWorkspace } from "./workspace";
import { listVaultMarkdown } from "./vault-md";
import { attachWorkspaceSession, reattachWatcherIfPathChanged, shouldScanFrontendOnPathPersist } from "./workspace-session";
import { adoptOrCreateWikiTarget } from "./wiki-targets";

const here = dirname(fileURLToPath(import.meta.url));

type WizardPayload = {
  githubUrl: string;
  startCommand: string;
  origin: string;
  frontendPath: string;
  root?: string;
  ignore?: string[];
  createExt?: string[];
  rejectExt?: string[];
};

let mainWindow: BrowserWindow | null = null;
let workspaceRoot: string | null = null;
let shared: SharedSettings | null = null;
let local: LocalSettings | null = null;
let graph = emptyGraph();

const server = new DevServer();
const watcher = new WorkspaceWatcher();
const graphWrite = createDebouncedGraphWrite();
const pageCards = new Map<string, DocCard[]>();
let pendingByPage = new Map<string, string[]>();
let dialogPageId: string | null = null;
/** Skip `docs:write` for one self-write window so unmount/in-flight flush cannot resurrect a just-deleted file. */
const SKIP_DOCS_WRITE_MS = 1_500;
const skipDocsWriteUntil = new Map<string, number>();

const pages = new PageSessionManager(
  (pageId, sources) => {
    handleCollectedSources(pageId, sources);
  },
  (pageId, reason) => {
    send("events:page-error", { pageId, reason });
  }
);

function send(channel: string, ...args: unknown[]): void {
  mainWindow?.webContents.send(channel, ...args);
}

function stripPrivateVar(p: string): string {
  return p.replaceAll("\\", "/").replace(/^\/private\/var\//, "/var/");
}

function relFromAbs(absPath: string): string | null {
  if (!workspaceRoot) return null;
  const root = stripPrivateVar(resolve(workspaceRoot));
  const abs = stripPrivateVar(resolve(absPath));
  if (abs === root) return "";
  if (!abs.startsWith(root + "/")) return null;
  return toPosix(abs.slice(root.length + 1));
}

watcher.on("doc-change", (absPath) => {
  const rel = relFromAbs(absPath);
  if (rel && workspaceRoot) {
    try {
      const content = readFileSync(absPath, "utf8");
      graph = applyDoc(graph, rel, content);
      graphWrite.schedule(workspaceRoot, graph);
      recomputeAllPages();
    } catch {
      /* missing file */
    }
  }
  send("events:doc-change", absPath);
});
watcher.on("doc-delete", (absPath) => {
  const rel = relFromAbs(absPath);
  if (rel) {
    const posix = toPosix(rel);
    skipDocsWriteUntil.set(posix, Date.now() + SKIP_DOCS_WRITE_MS);
    if (workspaceRoot) {
      graph = removeDoc(graph, posix);
      graphWrite.schedule(workspaceRoot, graph);
    }
    forgetDocRel(pageCards, posix);
    // Arm renderer discard before sources recompute unmounts the card.
    send("events:doc-delete", absPath);
    recomputeAllPages();
    return;
  }
  send("events:doc-delete", absPath);
});
watcher.on("frontend-change", (absPath) => {
  applyFrontendSourceChange(absPath);
});
watcher.on("frontend-delete", (absPath) => {
  dropLoadedFrontendSource(absPath);
});
server.onLog((chunk) => send("events:server-log", chunk));
server.onExit((info) => send("events:server-exit", info));

function syncLiveSettings(nextShared: SharedSettings, nextLocal: LocalSettings): void {
  if (!workspaceRoot) return;
  const previousFrontendPath = local?.frontendPath ?? "";
  shared = nextShared;
  local = nextLocal;
  writeShared(workspaceRoot, nextShared);
  writeLocal(workspaceRoot, nextLocal);
  reattachWatcherIfPathChanged({
    watcher,
    root: workspaceRoot,
    previousFrontendPath,
    nextFrontendPath: nextLocal.frontendPath,
  });
  pages.configure({
    origin: nextShared.frontend.origin,
    frontendRoot: nextLocal.frontendPath,
    ignore: nextShared.frontend.ignore ?? [],
  });
  if (shouldScanFrontendOnPathPersist(previousFrontendPath, nextLocal.frontendPath)) {
    runFrontendScan();
  }
}

function attachWorkspace(root: string, nextShared: SharedSettings, nextLocal: LocalSettings): void {
  graphWrite.flush();
  attachWorkspaceSession({
    server,
    watcher,
    root,
    frontendPath: nextLocal.frontendPath,
  });
  workspaceRoot = root;
  shared = nextShared;
  local = nextLocal;
  pageCards.clear();
  pendingByPage = new Map();
  dialogPageId = null;
  skipDocsWriteUntil.clear();
  try {
    graph = rebuildGraphFromVault(root);
  } catch {
    graph = emptyGraph();
    try {
      graph = rebuildGraphFromVault(root);
    } catch {
      graph = emptyGraph();
    }
  }
  pages.configure({
    origin: nextShared.frontend.origin,
    frontendRoot: nextLocal.frontendPath,
    ignore: nextShared.frontend.ignore ?? [],
  });
}

function runFrontendScan(): void {
  if (!workspaceRoot || !local || !shared || !local.frontendPath) return;
  const result = scanFrontendSources({
    frontendRoot: local.frontendPath,
    docsRoot: workspaceRoot,
    createExt: shared.frontend.createExt,
    rejectExt: shared.frontend.rejectExt,
    ignore: shared.frontend.ignore ?? [],
    rejectedMains: local.rejectedMains,
  });
  local = { ...local, rejectedMains: result.rejectedMains };
  writeLocal(workspaceRoot, local);
  for (const rel of result.createdRels) {
    const abs = join(workspaceRoot, rel);
    watcher.markSelfWrite(abs);
    try {
      const content = readFileSync(abs, "utf8");
      graph = applyDoc(graph, rel, content);
    } catch {
      continue;
    }
  }
  writeGraphFile(workspaceRoot, graph);
}

function applyFrontendSourceChange(absPath: string): void {
  if (!workspaceRoot || !local || !shared || !local.frontendPath) return;
  const sourceRel = toPosix(relative(local.frontendPath, absPath));
  if (!sourceRel || sourceRel.startsWith("..")) return;
  const result = applyOneFrontendSource({
    frontendRoot: local.frontendPath,
    docsRoot: workspaceRoot,
    createExt: shared.frontend.createExt,
    rejectExt: shared.frontend.rejectExt,
    ignore: shared.frontend.ignore ?? [],
    rejectedMains: local.rejectedMains,
    sourceRel,
    onWillWrite: (rel) => watcher.markSelfWrite(join(workspaceRoot!, rel)),
  });
  const persist = frontendSourcePersist({
    prevRejected: local.rejectedMains,
    nextRejected: result.rejectedMains,
    createdRels: result.createdRels,
  });
  local = { ...local, rejectedMains: result.rejectedMains };
  if (persist.writeLocal) writeLocal(workspaceRoot, local);
  for (const rel of result.createdRels) {
    const abs = join(workspaceRoot, rel);
    watcher.markSelfWrite(abs);
    try {
      const content = readFileSync(abs, "utf8");
      graph = applyDoc(graph, rel, content);
    } catch {
      continue;
    }
  }
  if (persist.writeGraph) graphWrite.schedule(workspaceRoot, graph);
  if (result.createdRels.length > 0) recomputeAllPages();
}

function dropLoadedFrontendSource(absPath: string): void {
  if (!local?.frontendPath) return;
  const sourceRel = toPosix(relative(local.frontendPath, absPath));
  if (!sourceRel || sourceRel.startsWith("..")) return;
  for (const pageId of pages.ids()) {
    const session = pages.get(pageId);
    if (!session) continue;
    const next = dropLoadedSource(session.sources, sourceRel);
    if (next.length === session.sources.length) continue;
    session.sources = next;
    const cards = recomputeCards(pageId, next);
    sendPageState(pageId, next, cards);
  }
}

function requireRoot(): string {
  if (!workspaceRoot) throw new Error("NO_WORKSPACE");
  return workspaceRoot;
}

function safeDocAbs(relPath: string): string {
  const root = resolve(requireRoot());
  const abs = resolve(root, relPath);
  if (abs !== root && !abs.startsWith(root + sep)) throw new Error("INVALID_PATH");
  return abs;
}

function existingMainsFromGraph(): { relPath: string; sourceRel: string }[] {
  return mainsFromGraph(graph);
}

function knownMainSources(
  loaded: string[],
  existing: { relPath: string; sourceRel: string }[],
  root: string
): Set<string> {
  const bySource = new Set(existing.map((e) => toPosix(e.sourceRel)));
  const known = new Set<string>();
  for (const src of loaded) {
    const posix = toPosix(src);
    if (bySource.has(posix)) {
      known.add(posix);
      continue;
    }
    const resolved = resolveMainDocRelPath(src, existing);
    if (existsSync(join(root, resolved))) known.add(posix);
  }
  return known;
}

function mainsForLoaded(
  loaded: string[],
  existing: { relPath: string; sourceRel: string }[],
  root: string
): Map<string, string> {
  const map = new Map<string, string>();
  for (const src of loaded) {
    const owner = existing.find((e) => toPosix(e.sourceRel) === toPosix(src));
    if (owner) {
      map.set(src, owner.relPath);
      continue;
    }
    const resolved = resolveMainDocRelPath(src, existing);
    if (existsSync(join(root, resolved))) map.set(src, resolved);
  }
  return map;
}

function recomputeCards(pageId: string, sources: string[]): DocCard[] {
  const root = requireRoot();
  const existing = existingMainsFromGraph();
  const mains = mainsForLoaded(sources, existing, root);
  const { cards } = recomputeGroup({
    previous: pageCards.get(pageId) ?? [],
    loadedSources: sources,
    mains,
    wikiHops: hopsFromMains(graph, [...mains.values()]),
  });
  const withLinks = withBacklinks(cards, graph);
  pageCards.set(pageId, withLinks);
  return withLinks;
}

function sendPageState(pageId: string, sources: string[], cards: DocCard[]): void {
  if (!isActivePageEvent(pageId, pages.getActiveId())) return;
  send("events:sources", { pageId, sources, cards });
  const missing = pendingByPage.get(pageId) ?? [];
  send("events:missing-mains", { pageId, missing });
  dialogPageId = missing.length > 0 ? pageId : dialogPageId === pageId ? null : dialogPageId;
}

function recomputeAllPages(): void {
  for (const pageId of pages.ids()) {
    const sources = pages.get(pageId)?.sources ?? [];
    const cards = recomputeCards(pageId, sources);
    sendPageState(pageId, sources, cards);
  }
}

function handleCollectedSources(pageId: string, sources: string[]): void {
  if (!workspaceRoot || !local || !shared) return;
  const existing = existingMainsFromGraph();
  const planned = planSourceActions(sources, {
    createExt: shared.frontend.createExt,
    rejectExt: shared.frontend.rejectExt,
    ignore: shared.frontend.ignore ?? [],
    rejectedMains: local.rejectedMains,
    knownMains: knownMainSources(sources, existing, workspaceRoot),
  });
  if (planned.create.length > 0) {
    writeMainTemplates(planned.create);
  }
  if (planned.reject.length > 0) {
    let rejected = local.rejectedMains;
    for (const src of planned.reject) rejected = addRejected(rejected, src);
    local = { ...local, rejectedMains: rejected };
    writeLocal(workspaceRoot, local);
  }
  pendingByPage = updatePendingMains(pendingByPage, pageId, planned.ask);
  const cards = recomputeCards(pageId, sources);
  sendPageState(pageId, sources, cards);
}

function writeMainTemplates(sources: string[]): void {
  const root = requireRoot();
  const existing = existingMainsFromGraph();
  for (const src of sources) {
    const rel = resolveMainDocRelPath(src, existing);
    const abs = join(root, rel);
    const content = renderMainDocTemplate(src);
    try {
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, content, "utf8");
    } catch {
      continue;
    }
    watcher.markSelfWrite(abs);
    graph = applyDoc(graph, rel, content);
    existing.push({ relPath: rel, sourceRel: toPosix(src) });
  }
  graphWrite.schedule(root, graph);
}

function isE2E(): boolean {
  return process.env.MY_APP_NOTE_E2E === "1";
}

function workspaceArg(): string | null {
  const arg = process.argv.find((value) => value.startsWith("--workspace="));
  return arg ? arg.slice("--workspace=".length) : null;
}

async function pickDirectory(): Promise<string | null> {
  if (isE2E()) {
    const docs = process.env.E2E_DOCS || workspaceArg();
    return docs && docs.length > 0 ? docs : null;
  }
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ["openDirectory", "createDirectory"],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
}

function maybeOpenWorkspaceFromArg(): void {
  const root = workspaceArg();
  if (!root || !sharedSettingsExists(root)) return;
  try {
    const opened = openWorkspace(root);
    attachWorkspace(root, opened.shared, opened.local);
  } catch {
    // ignore invalid --workspace= paths in e2e / CLI
  }
}

function fail(err: unknown): { ok: false; error: string } {
  return { ok: false, error: err instanceof Error ? err.message : String(err) };
}

function rendererEntryUrl(): string {
  if (process.env.ELECTRON_RENDERER_URL) return process.env.ELECTRON_RENDERER_URL;
  return pathToFileURL(join(here, "../renderer/index.html")).href;
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    title: "my-app-note",
    width: 1280,
    height: 800,
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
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
  Menu.setApplicationMenu(buildAppMenu(mainWindow));
  pages.attachWindow(mainWindow);

  const entry = rendererEntryUrl();
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (isRendererEntryUrl(url, entry)) return;
    event.preventDefault();
    if (shouldOpenExternally(url, entry)) {
      void shell.openExternal(url);
    }
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void mainWindow.loadFile(join(here, "../renderer/index.html"));
  }
}

function registerIpc(): void {
  ipcMain.handle("workspace:new", async (_event, payload: WizardPayload) => {
    const root =
      typeof payload.root === "string" && payload.root.length > 0
        ? payload.root
        : await pickDirectory();
    if (!root) return { ok: false, cancelled: true };
    try {
      const ignore = Array.isArray(payload.ignore)
        ? payload.ignore.filter((item): item is string => typeof item === "string")
        : [];
      const nextShared: SharedSettings = {
        frontend: {
          githubUrl: payload.githubUrl,
          startCommand: payload.startCommand,
          origin: payload.origin,
          ignore,
          createExt: parseExtList(payload.createExt) ?? DEFAULT_CREATE_EXT,
          rejectExt: parseExtList(payload.rejectExt) ?? DEFAULT_REJECT_EXT,
        },
      };
      createWorkspace(root, nextShared);
      const frontendPath = payload.frontendPath || (isE2E() ? process.env.E2E_FRONTEND || "" : "");
      const nextLocal: LocalSettings = { ...DEFAULT_LOCAL, frontendPath };
      writeLocal(root, nextLocal);
      attachWorkspace(root, nextShared, nextLocal);
      if (nextLocal.frontendPath) {
        runFrontendScan();
      }
      return { ok: true, root, shared: nextShared, local: nextLocal };
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle("workspace:pickNew", async () => {
    const root = await pickDirectory();
    if (!root) return { ok: false, cancelled: true };
    const blocked = directoryCreateBlockReason(root);
    if (blocked) return { ok: false, error: blocked };
    return { ok: true, root };
  });

  ipcMain.handle("workspace:pickDir", async () => {
    const root = await pickDirectory();
    if (!root) return { ok: false, cancelled: true };
    return { ok: true, root };
  });

  ipcMain.handle("workspace:open", async () => {
    const root = await pickDirectory();
    if (!root) return { ok: false, cancelled: true };
    try {
      const opened = openWorkspace(root);
      attachWorkspace(root, opened.shared, opened.local);
      return { ok: true, root, shared: opened.shared, local: opened.local };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message === "SETTINGS_MISSING") {
        return { ok: false, error: "This folder is not a workspace. Use New Workspace on an empty folder." };
      }
      if (message === "SETTINGS_INVALID") {
        return { ok: false, error: "Workspace settings are invalid." };
      }
      return fail(err);
    }
  });

  ipcMain.handle("workspace:state", async () => {
    if (!workspaceRoot || !shared || !local) return null;
    return { root: workspaceRoot, shared, local };
  });

  ipcMain.handle("server:start", async () => {
    if (!local || !shared) throw new Error("NO_WORKSPACE");
    if (!shared.frontend.startCommand || !shared.frontend.origin) {
      throw new Error("NO_SERVER_CONFIG");
    }
    try {
      await server.start(local.frontendPath, shared.frontend.startCommand, shared.frontend.origin);
      pages.loadAll();
    } catch (err) {
      send("events:server-exit", { error: err instanceof Error ? err.message : String(err) });
      throw err;
    }
  });
  ipcMain.handle("server:stop", async () => {
    server.stop();
  });
  ipcMain.handle("server:logs", async () => server.logs);

  ipcMain.handle("page:add", async (_event, id?: string) => {
    const pageId = id ?? `page-${Date.now()}`;
    pages.add(pageId, "/");
    return { id: pageId, path: "/" };
  });
  ipcMain.handle("page:close", async (_event, id: string) => {
    const dismissed = dismissMissingForPage(pendingByPage, id);
    pendingByPage = dismissed.pending;
    if (dismissed.dismissed || dialogPageId === id) {
      dialogPageId = dialogPageId === id ? null : dialogPageId;
      send("events:missing-mains", { pageId: id, missing: [] });
    }
    pages.close(id);
    pageCards.delete(id);
  });
  ipcMain.handle("page:activate", async (_event, id: string) => {
    pages.activate(id);
    const session = pages.get(id);
    sendPageState(id, session?.sources ?? [], pageCards.get(id) ?? []);
  });
  ipcMain.handle("page:setPath", async (_event, id: string, path: string) => {
    pages.setPath(id, path);
    return { path: pages.get(id)?.path ?? path };
  });

  ipcMain.on("browser:bounds", (_event, bounds: { x: number; y: number; width: number; height: number }) => {
    pages.setBounds(bounds);
  });

  ipcMain.handle("docs:read", async (_event, relPath: string) => {
    return readFileSync(safeDocAbs(relPath), "utf8");
  });
  ipcMain.handle("docs:write", async (_event, relPath: string, content: string) => {
    const posix = toPosix(relPath);
    const until = skipDocsWriteUntil.get(posix);
    if (until !== undefined) {
      if (Date.now() < until) {
        // Unmount-flush race: drop writes only while this rel is still gone.
        if (!existsSync(safeDocAbs(relPath))) return;
      }
      skipDocsWriteUntil.delete(posix);
    }
    const abs = safeDocAbs(relPath);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content, "utf8");
    watcher.markSelfWrite(abs);
    graph = applyDoc(graph, relPath, content);
    graphWrite.schedule(requireRoot(), graph);
    const pageId = pages.getActiveId();
    if (pageId) {
      const loaded = pages.get(pageId)?.sources ?? [];
      const cards = recomputeCards(pageId, loaded);
      sendPageState(pageId, loaded, cards);
    }
  });
  ipcMain.handle("docs:apply", async (_event, relPath: string, content: string) => {
    safeDocAbs(relPath);
    graph = applyDoc(graph, relPath, content);
    const ensured = ensureWikiTargets(graph, relPath, true);
    graph = ensured.graph;
    for (const rel of ensured.created) {
      skipDocsWriteUntil.delete(toPosix(rel));
      const abs = safeDocAbs(rel);
      const adopted = adoptOrCreateWikiTarget(graph, rel, abs);
      graph = adopted.graph;
      if (adopted.wrote) watcher.markSelfWrite(abs);
    }
    graphWrite.schedule(requireRoot(), graph);
    const pageId = pages.getActiveId();
    if (!pageId) return { pageId: null, cards: [] };
    const loaded = pages.get(pageId)?.sources ?? [];
    const cards = recomputeCards(pageId, loaded);
    sendPageState(pageId, loaded, cards);
    return { pageId, cards };
  });
  ipcMain.handle("docs:create", async (_event, relPath: string, content: string) => {
    const abs = safeDocAbs(relPath);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content, "utf8");
    watcher.markSelfWrite(abs);
  });
  ipcMain.handle("docs:open", async (_event, pageId: string, _relPath: string) => {
    const loaded = pages.get(pageId)?.sources ?? [];
    const cards = recomputeCards(pageId, loaded);
    sendPageState(pageId, loaded, cards);
    return { pageId, cards };
  });
  ipcMain.handle("docs:tree", async () =>
    listVaultMarkdown(requireRoot()).map((relPath) => ({
      relPath,
      source: graph.docs[relPath]?.source ?? null,
    }))
  );
  ipcMain.handle("frontend:tree", async () => {
    if (!local?.frontendPath) return [];
    try {
      return listFrontendFiles(local.frontendPath, shared?.frontend.ignore ?? []);
    } catch {
      return [];
    }
  });
  ipcMain.handle("docs:search", async (_event, query: string) => {
    if (!workspaceRoot) return [];
    return searchMarkdown(requireRoot(), query);
  });

  ipcMain.handle("mains:respond", async (_event, payload: { accept: boolean; pageId?: string }) => {
    const pageId = payload.pageId ?? dialogPageId;
    if (!pageId || !local || !workspaceRoot) return { pageId, cards: [] };
    const missing = pendingByPage.get(pageId);
    if (!missing) return { pageId, cards: pageCards.get(pageId) ?? [] };
    if (!pages.get(pageId)) {
      pendingByPage = updatePendingMains(pendingByPage, pageId, []);
      if (dialogPageId === pageId) dialogPageId = null;
      return { pageId, cards: [] };
    }
    pendingByPage = updatePendingMains(pendingByPage, pageId, []);
    if (dialogPageId === pageId) dialogPageId = null;
    if (payload.accept) {
      writeMainTemplates(missing);
    } else {
      let rejected = local.rejectedMains;
      for (const src of missing) rejected = addRejected(rejected, src);
      local = { ...local, rejectedMains: rejected };
      writeLocal(workspaceRoot, local);
    }
    const loaded = pages.get(pageId)?.sources ?? [];
    const cards = recomputeCards(pageId, loaded);
    sendPageState(pageId, loaded, cards);
    return { pageId, cards };
  });
  ipcMain.handle("rejected:list", async () => local?.rejectedMains ?? []);
  ipcMain.handle("rejected:remove", async (_event, sourceRel: string) => {
    if (!local || !workspaceRoot) return [];
    local = { ...local, rejectedMains: removeRejected(local.rejectedMains, sourceRel) };
    writeLocal(workspaceRoot, local);
    return local.rejectedMains;
  });
  ipcMain.handle("rejected:create", async (_event, sourceRel: string) => {
    if (!local || !workspaceRoot) return { rejectedMains: [], cards: [] };
    writeMainTemplates([sourceRel]);
    local = { ...local, rejectedMains: removeRejected(local.rejectedMains, sourceRel) };
    writeLocal(workspaceRoot, local);
    const pageId = pages.getActiveId();
    let cards: DocCard[] = [];
    if (pageId) {
      const loaded = pages.get(pageId)?.sources ?? [];
      cards = recomputeCards(pageId, loaded);
      sendPageState(pageId, loaded, cards);
    }
    return { rejectedMains: local.rejectedMains, cards };
  });

  ipcMain.handle("gitDocs:status", async () => docsStatus(requireRoot()));
  ipcMain.handle("gitDocs:commit", async (_event, message: string) => docsCommit(requireRoot(), message));
  ipcMain.handle("gitDocs:pull", async () => docsPull(requireRoot()));
  ipcMain.handle("gitDocs:push", async () => docsPush(requireRoot()));
  ipcMain.handle("gitDocs:addRemote", async (_event, url: string) => docsAddRemote(requireRoot(), url));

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

  ipcMain.handle("settings:get", async () => {
    const theme = readPrefs(app.getPath("userData")).theme;
    return { root: workspaceRoot, shared, local, theme };
  });

  ipcMain.handle(
    "settings:save",
    async (
      _event,
      patch: {
        shared?: Partial<SharedSettings["frontend"]>;
        local?: Partial<Pick<LocalSettings, "frontendPath" | "githubToken" | "ui">>;
      }
    ) => {
      if (!workspaceRoot || !shared || !local) return { ok: false, error: "NO_WORKSPACE" };
      try {
        let nextShared = shared;
        let nextLocal = local;
        if (patch.shared) {
          nextShared = mergeSharedSettingsPatch(shared, patch.shared);
        }
        let frontendPathChanged = false;
        if (patch.local) {
          const applied = applyLocalFrontendPathPatch(
            local.frontendPath,
            typeof patch.local.frontendPath === "string" ? patch.local.frontendPath : undefined
          );
          if (!applied.ok) return { ok: false, error: applied.error };
          frontendPathChanged = applied.changed;
          nextLocal = {
            ...local,
            frontendPath: applied.frontendPath,
            githubToken: patch.local.githubToken !== undefined ? patch.local.githubToken : local.githubToken,
            ui: patch.local.ui !== undefined ? { ...local.ui, ...patch.local.ui } : local.ui,
          };
        }

        const githubUrlChanged =
          typeof patch.shared?.githubUrl === "string" && patch.shared.githubUrl.length > 0;
        if ((frontendPathChanged || githubUrlChanged) && nextLocal.frontendPath.length > 0) {
          const verified = await verifyFrontendPath(nextLocal.frontendPath, nextShared.frontend.githubUrl);
          if (!verified.ok) {
            nextShared = {
              frontend: { ...nextShared.frontend, githubUrl: shared.frontend.githubUrl },
            };
            nextLocal = { ...nextLocal, frontendPath: local.frontendPath };
            syncLiveSettings(nextShared, nextLocal);
            return { ok: false, error: verified.reason };
          }
        }

        syncLiveSettings(nextShared, nextLocal);
        return { ok: true };
      } catch (err) {
        return fail(err);
      }
    }
  );

  ipcMain.handle("prefs:get", async () => readPrefs(app.getPath("userData")));

  ipcMain.handle("prefs:set", async (_event, theme: unknown) => {
    if (!isThemePref(theme)) return { ok: false };
    writePrefs(app.getPath("userData"), { theme });
    if (workspaceRoot && local) {
      local = { ...local, ui: writeUiSettings(local.ui, { theme }) };
      writeLocal(workspaceRoot, local);
    }
    return { ok: true, theme };
  });

  ipcMain.handle("recents:list", async () => {
    if (!local) return emptyRecents();
    return parseUiSettings(local.ui).recents;
  });

  ipcMain.handle("recents:add", async (_event, kind: "doc" | "page", value: string) => {
    if (!workspaceRoot || !local) return emptyRecents();
    const current = parseUiSettings(local.ui).recents;
    const recents = kind === "doc" ? addRecentDoc(current, value) : addRecentPage(current, value);
    local = { ...local, ui: writeUiSettings(local.ui, { recents }) };
    writeLocal(workspaceRoot, local);
    return recents;
  });
}

app.setName("my-app-note");

app.whenReady().then(() => {
  registerIpc();
  createWindow();
  maybeOpenWorkspaceFromArg();
});

app.on("window-all-closed", () => {
  graphWrite.flush();
  pages.destroyAll();
  watcher.close();
  server.stop();
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
