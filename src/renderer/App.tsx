import { useCallback, useEffect, useRef, useState } from "react";
import { wikiTargetRel } from "../shared/wiki";
import { isActivePageEvent } from "../shared/page-events";
import { absMatchesRel } from "../shared/path-match";
import type { DocCard as DocCardModel } from "../shared/types";
import { armDiscardPendingWrites } from "./lib/debounced-doc-write";
import { DEFAULT_CREATE_EXT, DEFAULT_REJECT_EXT } from "../shared/ext-rules";
import { formatIgnore, parseExtText, parseIgnoreText } from "../shared/settings-form";
import { isThemePref, resolveTheme, type ThemePref } from "../shared/theme";
import type { LocalSettings, SharedSettings } from "../shared/types";
import { emptyRecents, parseRecents } from "../shared/recents";
import { rankGuideItems, type GuideItem } from "../shared/quick-guide";
import { settingsMode, startEnabled, visibleGuideCommands } from "../shared/workbench-state";
import { BrowserPane } from "./components/BrowserPane";
import { DocCardStack } from "./components/DocCardStack";
import { OpenDocTabs } from "./components/OpenDocTabs";
import { PageTabs } from "./components/PageTabs";
import { QuickGuide } from "./components/QuickGuide";
import { SettingsView, type SettingsValues } from "./components/SettingsView";
import { StatusBar } from "./components/StatusBar";
import { TitleBar } from "./components/TitleBar";
import { WorkspaceRail, type RailPanel } from "./components/WorkspaceRail";

type PageTab = { id: string; path: string };

const FIRST_PAGE: PageTab = { id: "page-1", path: "/" };

const PAGE_ERROR_MESSAGES: Record<string, string> = {
  "outside-root": "Path is outside the frontend folder",
  "no-target": "Not a frontend file and no server origin",
  "load-failed": "Failed to load page",
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function folderNameFromRoot(root: string): string {
  const trimmed = root.replace(/[/\\]+$/, "");
  const parts = trimmed.split(/[/\\]/);
  return parts[parts.length - 1] || root;
}

const emptySettings: SettingsValues = {
  githubUrl: "",
  startCommand: "",
  origin: "",
  ignoreText: "",
  createExtText: formatIgnore(DEFAULT_CREATE_EXT),
  rejectExtText: formatIgnore(DEFAULT_REJECT_EXT),
  frontendPath: "",
  githubToken: "",
  theme: "dark",
};

type DocTreeEntry = { relPath: string; source: string | null };

function parseDocTree(raw: unknown): DocTreeEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: DocTreeEntry[] = [];
  for (const item of raw) {
    if (item === null || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.relPath !== "string") continue;
    out.push({
      relPath: rec.relPath,
      source: typeof rec.source === "string" ? rec.source : null,
    });
  }
  return out;
}

function sourceRelOfCard(card: DocCardModel): string | null {
  const main = card.reasons.find((reason) => reason.type === "main");
  return main?.type === "main" ? main.sourceRel : null;
}

function systemPrefersDark(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}

function applyTheme(pref: ThemePref): void {
  document.documentElement.dataset.theme = resolveTheme(pref, systemPrefersDark());
}

function valuesFromSettings(
  shared: SharedSettings | null | undefined,
  local: LocalSettings | null | undefined,
  theme: ThemePref
): SettingsValues {
  return {
    githubUrl: shared?.frontend.githubUrl ?? "",
    startCommand: shared?.frontend.startCommand ?? "",
    origin: shared?.frontend.origin ?? "",
    ignoreText: formatIgnore(shared?.frontend.ignore ?? []),
    createExtText: formatIgnore(shared?.frontend.createExt ?? DEFAULT_CREATE_EXT),
    rejectExtText: formatIgnore(shared?.frontend.rejectExt ?? DEFAULT_REJECT_EXT),
    frontendPath: local?.frontendPath ?? "",
    githubToken: local?.githubToken ?? "",
    theme,
  };
}

export function App() {
  const [pages, setPages] = useState<PageTab[]>([FIRST_PAGE]);
  const [activeId, setActiveId] = useState(FIRST_PAGE.id);
  const [cards, setCards] = useState<DocCardModel[]>([]);
  const [missing, setMissing] = useState<string[] | null>(null);
  const [dialogPageId, setDialogPageId] = useState<string | null>(null);
  const [activeCard, setActiveCard] = useState<string | null>(null);
  const [scrollToRel, setScrollToRel] = useState<string | null>(null);
  const [reloadTokens, setReloadTokens] = useState<Record<string, number>>({});
  const [dirtyByRel, setDirtyByRel] = useState<Record<string, boolean>>({});
  const [externalRel, setExternalRel] = useState<string | null>(null);
  const [titleEpoch, setTitleEpoch] = useState(0);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [hasWorkspace, setHasWorkspace] = useState(false);
  const [pendingRoot, setPendingRoot] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [settingsValues, setSettingsValues] = useState<SettingsValues>(emptySettings);
  const [themePref, setThemePref] = useState<ThemePref>("dark");
  const [folderName, setFolderName] = useState("no workspace");
  const [branch, setBranch] = useState("no git");
  const [serverRunning, setServerRunning] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideQuery, setGuideQuery] = useState("");
  const [guideItems, setGuideItems] = useState<GuideItem[]>([]);
  const [railPanel, setRailPanel] = useState<RailPanel | null>(null);
  const [pageErrorById, setPageErrorById] = useState<Record<string, string>>({});
  const activeIdRef = useRef(activeId);
  const dialogPageIdRef = useRef(dialogPageId);
  const cardsRef = useRef(cards);
  const dirtyRef = useRef(dirtyByRel);
  const externalRelRef = useRef(externalRel);
  const discardPendingWritesRef = useRef(false);
  const workspaceRootRef = useRef<string | null>(null);
  const settingsValuesRef = useRef(settingsValues);
  const pendingRootRef = useRef(pendingRoot);
  const hasWorkspaceRef = useRef(hasWorkspace);
  const settingsOpenRef = useRef(settingsOpen);
  const docTreeRef = useRef<DocTreeEntry[]>([]);
  const active = pages.find((page) => page.id === activeId) ?? pages[0];
  const mode = settingsMode({ hasWorkspace, pendingRoot, settingsOpen });

  cardsRef.current = cards;
  dirtyRef.current = dirtyByRel;
  externalRelRef.current = externalRel;
  settingsValuesRef.current = settingsValues;
  pendingRootRef.current = pendingRoot;
  hasWorkspaceRef.current = hasWorkspace;
  settingsOpenRef.current = settingsOpen;

  function selectPage(id: string): void {
    activeIdRef.current = id;
    setActiveId(id);
  }

  function applyServerCards(_pageId: string, next: DocCardModel[]): void {
    setCards(next);
  }

  const onDirtyChange = useCallback((relPath: string, dirty: boolean) => {
    setDirtyByRel((current) => {
      if (current[relPath] === dirty) return current;
      return { ...current, [relPath]: dirty };
    });
  }, []);

  const onActiveChange = useCallback((id: string | null) => {
    setActiveCard(id);
  }, []);

  useEffect(() => {
    dialogPageIdRef.current = dialogPageId;
  }, [dialogPageId]);

  function hydrateFromSettingsGet(): void {
    void window.api.settings.get().then((got) => {
      const theme = isThemePref(got.theme) ? got.theme : "dark";
      setThemePref(theme);
      applyTheme(theme);
      setSettingsValues(valuesFromSettings(got.shared, got.local, theme));
      if (typeof got.root === "string" && got.root.length > 0) {
        setHasWorkspace(true);
        setSettingsOpen(false);
      }
    }).catch(() => {
      applyTheme(themePref);
    });
  }

  function applyWorkspaceResult(result: unknown): void {
    const rec = asRecord(result);
    if (rec?.ok === true) {
      setWorkspaceError(null);
      setPendingRoot(null);
      setSettingsOpen(false);
      setHasWorkspace(true);
      onWorkspaceReplaced(typeof rec.root === "string" ? rec.root : undefined);
      hydrateFromSettingsGet();
      return;
    }
    if (rec?.cancelled === true) return;
    if (typeof rec?.error === "string") setWorkspaceError(rec.error);
  }

  async function applyThemePref(theme: ThemePref): Promise<void> {
    setThemePref(theme);
    applyTheme(theme);
    setSettingsValues((current) => ({ ...current, theme }));
    await window.api.prefs.set(theme);
  }

  async function startNewWorkspace(): Promise<void> {
    setWorkspaceError(null);
    const result = await window.api.workspace.pickNew();
    const rec = asRecord(result);
    if (rec?.ok === true && typeof rec.root === "string") {
      setPendingRoot(rec.root);
      return;
    }
    if (rec?.cancelled === true) return;
    if (typeof rec?.error === "string") setWorkspaceError(rec.error);
  }

  async function openWorkspace(): Promise<void> {
    setWorkspaceError(null);
    applyWorkspaceResult(await window.api.workspace.open());
  }

  async function createWorkspaceFromForm(): Promise<void> {
    const values = settingsValuesRef.current;
    setWorkspaceError(null);
    const result = await window.api.workspace.new({
      githubUrl: values.githubUrl,
      startCommand: values.startCommand,
      origin: values.origin,
      frontendPath: values.frontendPath,
      root: pendingRootRef.current ?? undefined,
      ignore: parseIgnoreText(values.ignoreText),
      createExt: parseExtText(values.createExtText),
      rejectExt: parseExtText(values.rejectExtText),
    });
    const rec = asRecord(result);
    if (rec?.ok === true && values.githubToken) {
      await window.api.settings.save({ local: { githubToken: values.githubToken } });
    }
    applyWorkspaceResult(result);
  }

  async function saveSettingsOnBlur(): Promise<void> {
    if (settingsMode({
      hasWorkspace: hasWorkspaceRef.current,
      pendingRoot: pendingRootRef.current,
      settingsOpen: settingsOpenRef.current,
    }) !== "edit") {
      return;
    }
    const values = settingsValuesRef.current;
    const result = await window.api.settings.save({
      shared: {
        githubUrl: values.githubUrl,
        startCommand: values.startCommand,
        origin: values.origin,
        ignore: parseIgnoreText(values.ignoreText),
        createExt: parseExtText(values.createExtText),
        rejectExt: parseExtText(values.rejectExtText),
      },
      local: {
        frontendPath: values.frontendPath,
        githubToken: values.githubToken || null,
      },
    });
    if (result.ok === false) setWorkspaceError(result.error);
    else setWorkspaceError(null);
  }

  async function pickFrontendPath(): Promise<void> {
    const result = await window.api.workspace.pickDir();
    if (!result.ok) return;
    setSettingsValues((current) => {
      const next = { ...current, frontendPath: result.root };
      settingsValuesRef.current = next;
      return next;
    });
    await saveSettingsOnBlur();
  }

  function patchSettings(patch: Partial<SettingsValues>): void {
    setSettingsValues((current) => ({ ...current, ...patch }));
    if (patch.theme && isThemePref(patch.theme)) {
      void applyThemePref(patch.theme);
    }
  }

  function openGuide(): void {
    setGuideQuery("");
    setGuideOpen(true);
  }

  function closeGuide(): void {
    setGuideOpen(false);
    setGuideQuery("");
  }

  function startServer(): void {
    setServerRunning(true);
    void Promise.resolve(window.api.server.start()).catch(() => setServerRunning(false));
  }

  function stopServer(): void {
    setServerRunning(false);
    void window.api.server.stop();
  }

  async function setActivePath(path: string): Promise<void> {
    const id = activeIdRef.current;
    setPageErrorById((current) => {
      if (!(id in current)) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
    setPages((current) => current.map((page) => (page.id === id ? { ...page, path } : page)));
    const result = await window.api.page.setPath(id, path);
    const rec = result && typeof result === "object" ? (result as { path?: string }) : null;
    if (typeof rec?.path === "string" && rec.path !== path) {
      setPages((current) => current.map((page) => (page.id === id ? { ...page, path: rec.path as string } : page)));
    }
    if (path !== "/") {
      void window.api.recents.add("page", typeof rec?.path === "string" ? rec.path : path);
    }
  }

  function navigateDoc(relPath: string, source: string | null): void {
    if (source) {
      void setActivePath("/" + source.replace(/^\//, ""));
      return;
    }
    if (cardsRef.current.some((card) => card.relPath === relPath)) {
      setScrollToRel(relPath);
    }
  }

  async function resolveAndNavigateDoc(relPath: string, sourceHint?: string | null): Promise<void> {
    let source = sourceHint ?? null;
    if (source == null) {
      const card = cardsRef.current.find((item) => item.relPath === relPath);
      source = card ? sourceRelOfCard(card) : null;
    }
    if (source == null) {
      source = docTreeRef.current.find((entry) => entry.relPath === relPath)?.source ?? null;
    }
    if (source == null && typeof window.api?.docs?.tree === "function") {
      const tree = parseDocTree(await window.api.docs.tree().catch(() => []));
      docTreeRef.current = tree;
      source = tree.find((entry) => entry.relPath === relPath)?.source ?? null;
    }
    navigateDoc(relPath, source);
  }

  function backToWorkbench(): void {
    setPendingRoot(null);
    setSettingsOpen(false);
  }

  function runGuideCommand(id: string): void {
    if (id === "new-workspace") {
      void startNewWorkspace();
      return;
    }
    if (id === "open-workspace") {
      void openWorkspace();
      return;
    }
    if (id === "settings") {
      setSettingsOpen(true);
      return;
    }
    if (id === "back-to-workbench") {
      backToWorkbench();
      return;
    }
    if (id === "start-server") {
      startServer();
      return;
    }
    if (id === "stop-server") {
      stopServer();
      return;
    }
    if (id === "show-files") {
      setRailPanel("files");
      return;
    }
    if (id === "show-git") {
      setRailPanel("git");
      return;
    }
    if (id === "show-rejected") {
      setRailPanel("rejected");
      return;
    }
    if (id === "show-logs") {
      setRailPanel("logs");
      return;
    }
    if (id === "toggle-sidebar") {
      setRailPanel((current) => (current == null ? "files" : null));
      return;
    }
    if (id === "theme-dark") {
      void applyThemePref("dark");
      return;
    }
    if (id === "theme-light") {
      void applyThemePref("light");
      return;
    }
    if (id === "theme-system") {
      void applyThemePref("system");
    }
  }

  function onPickGuideItem(item: GuideItem): void {
    closeGuide();
    if (item.run.type === "page") {
      void setActivePath(item.run.path);
      backToWorkbench();
      return;
    }
    if (item.run.type === "doc") {
      void resolveAndNavigateDoc(item.run.relPath);
      backToWorkbench();
      return;
    }
    runGuideCommand(item.run.id);
  }

  useEffect(() => {
    applyTheme(themePref);
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (): void => applyTheme(themePref);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [themePref]);

  useEffect(() => {
    if (!guideOpen) return;
    let cancelled = false;
    const delay = guideQuery.trim().length > 0 ? 200 : 0;
    const timer = window.setTimeout(() => {
      void (async () => {
        const tree = parseDocTree(
          typeof window.api?.docs?.tree === "function"
            ? await window.api.docs.tree().catch(() => [])
            : []
        );
        docTreeRef.current = tree;
        const sourcesRaw = typeof window.api?.frontend?.tree === "function"
          ? await window.api.frontend.tree().catch(() => [])
          : [];
        const recentsRaw = typeof window.api?.recents?.list === "function"
          ? await window.api.recents.list().catch(() => emptyRecents())
          : emptyRecents();
        const textHits = guideQuery.trim().length > 0 && typeof window.api?.docs?.search === "function"
          ? await window.api.docs.search(guideQuery).catch(() => [])
          : [];
        if (cancelled) return;
        setGuideItems(
          rankGuideItems({
            query: guideQuery,
            files: tree.map((entry) => entry.relPath),
            sources: Array.isArray(sourcesRaw)
              ? sourcesRaw.filter((item): item is string => typeof item === "string")
              : [],
            textHits: Array.isArray(textHits) ? textHits : [],
            recents: parseRecents(recentsRaw),
            commands: visibleGuideCommands({
              hasWorkspace,
              settingsOpen,
              serverRunning,
              pendingRoot,
              startCommand: settingsValues.startCommand,
              origin: settingsValues.origin,
            }),
          })
        );
      })();
    }, delay);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [guideOpen, guideQuery, hasWorkspace, settingsOpen, serverRunning, pendingRoot, settingsValues.startCommand, settingsValues.origin]);

  useEffect(() => {
    void window.api.workspace.state().then((state) => {
      const rec = asRecord(state);
      if (rec && typeof rec.root === "string") {
        workspaceRootRef.current = rec.root;
        setHasWorkspace(true);
        setSettingsOpen(false);
        setFolderName(folderNameFromRoot(rec.root));
        void window.api.gitDocs.status().then((status) => {
          const git = asRecord(status);
          setBranch(typeof git?.branch === "string" && git.branch.length > 0 ? git.branch : "no git");
        }).catch(() => setBranch("no git"));
      }
    });
    hydrateFromSettingsGet();
    void window.api.prefs.get().then((got) => {
      if (got && isThemePref(got.theme)) {
        setThemePref(got.theme);
        applyTheme(got.theme);
        setSettingsValues((current) => ({ ...current, theme: got.theme }));
      }
    }).catch(() => {
      applyTheme(themePref);
    });
    void window.api.page.add(FIRST_PAGE.id);
    const offSources = window.api.on("events:sources", (payload) => {
      const rec = asRecord(payload);
      if (!rec || typeof rec.pageId !== "string") return;
      if (!isActivePageEvent(rec.pageId, activeIdRef.current)) return;
      if (Array.isArray(rec.cards)) applyServerCards(rec.pageId, rec.cards as DocCardModel[]);
    });
    const offMissing = window.api.on("events:missing-mains", (payload) => {
      const rec = asRecord(payload);
      if (!rec || typeof rec.pageId !== "string" || !Array.isArray(rec.missing)) return;
      const list = rec.missing as string[];
      if (list.length === 0) {
        if (rec.pageId === dialogPageIdRef.current || rec.pageId === activeIdRef.current) {
          setMissing(null);
          setDialogPageId(null);
        }
        return;
      }
      if (!isActivePageEvent(rec.pageId, activeIdRef.current)) return;
      setMissing(list);
      setDialogPageId(rec.pageId);
    });
    const offDocChange = window.api.on("events:doc-change", (absPath) => {
      if (typeof absPath !== "string") return;
      const match = cardsRef.current.find((card) =>
        absMatchesRel(absPath, card.relPath, workspaceRootRef.current)
      );
      if (!match) return;
      if (dirtyRef.current[match.relPath]) {
        setExternalRel(match.relPath);
        return;
      }
      setReloadTokens((current) => ({
        ...current,
        [match.relPath]: (current[match.relPath] ?? 0) + 1,
      }));
    });
    const offDocDelete = window.api.on("events:doc-delete", (absPath) => {
      if (typeof absPath !== "string") return;
      const match = cardsRef.current.find((card) =>
        absMatchesRel(absPath, card.relPath, workspaceRootRef.current)
      );
      if (!match) return;
      armDiscardPendingWrites(discardPendingWritesRef);
      setCards((current) => current.filter((card) => card.relPath !== match.relPath));
      setDirtyByRel((current) => {
        const next = { ...current };
        delete next[match.relPath];
        return next;
      });
      if (externalRelRef.current === match.relPath) setExternalRel(null);
    });
    const offServerExit = window.api.on("events:server-exit", () => {
      setServerRunning(false);
    });
    const offPageError = window.api.on("events:page-error", (payload) => {
      const rec = asRecord(payload);
      if (!rec || typeof rec.pageId !== "string" || typeof rec.reason !== "string") return;
      const pageId = rec.pageId;
      const message = PAGE_ERROR_MESSAGES[rec.reason];
      if (message) {
        setPageErrorById((current) => ({ ...current, [pageId]: message }));
      }
    });
    const offMenu = window.api.on("events:menu-command", (payload) => {
      const rec = asRecord(payload);
      if (!rec || typeof rec.action !== "string") return;
      if (rec.action === "new") {
        void startNewWorkspace();
        return;
      }
      if (rec.action === "open") {
        void openWorkspace();
        return;
      }
      if (rec.action === "settings") {
        setSettingsOpen(true);
        return;
      }
      if (rec.action === "guide") {
        openGuide();
        return;
      }
      if (rec.action === "theme" && isThemePref(rec.theme)) {
        void applyThemePref(rec.theme);
      }
    });
    return () => {
      offSources();
      offMissing();
      offDocChange();
      offDocDelete();
      offServerExit();
      offPageError();
      offMenu();
    };
  }, []);

  async function respondMains(accept: boolean): Promise<void> {
    const pageId = dialogPageId;
    const result = await window.api.mains.respond({ accept, pageId: pageId ?? undefined });
    setMissing(null);
    setDialogPageId(null);
    const rec = asRecord(result);
    if (!rec || !Array.isArray(rec.cards)) return;
    if (typeof rec.pageId !== "string" || !isActivePageEvent(rec.pageId, activeIdRef.current)) return;
    applyServerCards(rec.pageId, rec.cards as DocCardModel[]);
  }

  function onWikiClick(target: string, _broken: boolean): void {
    const files = cardsRef.current.map((card) => card.relPath);
    const relPath = wikiTargetRel(target, files);
    if (relPath && cardsRef.current.some((card) => card.relPath === relPath)) {
      setScrollToRel(relPath);
    }
  }

  function onWorkspaceReplaced(root?: string): void {
    // Skip flush only for unmounts from this replace; clear after they run.
    armDiscardPendingWrites(discardPendingWritesRef);
    workspaceRootRef.current = typeof root === "string" ? root : null;
    if (typeof root === "string") {
      setHasWorkspace(true);
      setFolderName(folderNameFromRoot(root));
      void window.api.gitDocs.status().then((status) => {
        const git = asRecord(status);
        setBranch(typeof git?.branch === "string" && git.branch.length > 0 ? git.branch : "no git");
      }).catch(() => setBranch("no git"));
    } else {
      setHasWorkspace(false);
      setFolderName("no workspace");
      setBranch("no git");
    }
    setServerRunning(false);
    setTitleEpoch((n) => n + 1);
    setCards([]);
    setMissing(null);
    setDialogPageId(null);
    setExternalRel(null);
    setDirtyByRel({});
    dirtyRef.current = {};
    setReloadTokens({});
    setScrollToRel(null);
    setActiveCard(null);
    setPageErrorById({});
  }

  return (
    <div className="app">
      <TitleBar
        key={titleEpoch}
        serverEnabled={startEnabled({
          hasWorkspace,
          startCommand: settingsValues.startCommand,
          origin: settingsValues.origin,
        })}
        running={serverRunning}
        onServerStart={() => {
          startServer();
        }}
        onServerStop={() => {
          stopServer();
        }}
        onOpenGuide={() => openGuide()}
        onOpenSettings={() => setSettingsOpen(true)}
      />
      {mode === "workbench" && workspaceError != null && (
        <p data-testid="workspace-error">{workspaceError}</p>
      )}
      {hasWorkspace && (
      <PageTabs
        tabs={pages}
        activeId={active.id}
        onActivate={(id) => {
          backToWorkbench();
          selectPage(id);
          void window.api.page.activate(id);
        }}
        onAdd={() => {
          backToWorkbench();
          const id = crypto.randomUUID();
          setPages((current) => [...current, { id, path: "/" }]);
          selectPage(id);
          void window.api.page.add(id);
          void window.api.page.activate(id);
        }}
        onClose={(id) => {
          if (pages.length <= 1) return;
          const remaining = pages.filter((page) => page.id !== id);
          setPages(remaining);
          if (id === activeId) {
            selectPage(remaining[0].id);
            void window.api.page.activate(remaining[0].id);
          }
          void window.api.page.close(id);
        }}
      />
      )}
      <div className="body">
        {hasWorkspace ? (
          <WorkspaceRail
            panel={railPanel}
            onPanelChange={setRailPanel}
            onOpenFrontend={(path) => {
              backToWorkbench();
              void setActivePath(path);
            }}
            onOpenDoc={(rel, source) => {
              backToWorkbench();
              navigateDoc(rel, source);
            }}
          />
        ) : null}
        {mode !== "workbench" ? (
          <SettingsView
            mode={mode}
            values={settingsValues}
            error={workspaceError}
            onChange={patchSettings}
            onWelcomeNew={() => void startNewWorkspace()}
            onWelcomeOpen={() => void openWorkspace()}
            onCreate={() => void createWorkspaceFromForm()}
            onBlurSave={() => void saveSettingsOnBlur()}
            onPickFrontend={() => void pickFrontendPath()}
            onBack={() => setSettingsOpen(false)}
          />
        ) : (
          <>
            <BrowserPane
              path={active.path}
              error={pageErrorById[active.id] ?? null}
              overlayOpen={missing != null || externalRel != null || guideOpen}
              onPathChange={(path) => {
                void setActivePath(path);
              }}
            />
            <DocCardStack
              cards={cards}
              reloadTokens={reloadTokens}
              discardPendingWritesRef={discardPendingWritesRef}
              onActiveChange={onActiveChange}
              onDirtyChange={onDirtyChange}
              onWikiClick={(target, broken) => {
                onWikiClick(target, broken);
              }}
              onBacklink={(rel) => {
                void resolveAndNavigateDoc(rel);
              }}
              onDocsNavigate={(rel) => {
                void resolveAndNavigateDoc(rel);
              }}
              scrollToRel={scrollToRel}
              onScrolled={() => setScrollToRel(null)}
            />
            <OpenDocTabs
              files={cards.map((card) => card.relPath)}
              activeId={activeCard}
              onSelect={(relPath) => {
                setActiveCard(relPath);
                setScrollToRel(relPath);
              }}
            />
          </>
        )}
      </div>
      <StatusBar
        folderName={folderName}
        branch={branch}
        serverOn={serverRunning}
        pagePath={active.path}
      />
      <QuickGuide
        open={guideOpen}
        items={guideItems}
        query={guideQuery}
        onQuery={setGuideQuery}
        onClose={closeGuide}
        onPick={onPickGuideItem}
      />
      <div
        className="dialog-overlay"
        data-testid="dialog-missing-mains"
        hidden={missing == null}
        role="presentation"
      >
        <div className="dialog" role="dialog" aria-labelledby="missing-mains-title">
          <h2 id="missing-mains-title">Create documentation?</h2>
          <p className="dialog-copy">These frontend files do not have matching docs yet.</p>
          <ul className="dialog-list">
            {missing?.map((src) => (
              <li key={src} data-testid="missing-main">
                {src}
              </li>
            ))}
          </ul>
          <div className="dialog-actions">
            <button type="button" data-testid="dialog-reject" onClick={() => void respondMains(false)}>
              Reject
            </button>
            <button
              type="button"
              className="btn-primary"
              data-testid="dialog-accept"
              onClick={() => void respondMains(true)}
            >
              Accept
            </button>
          </div>
        </div>
      </div>
      <div
        className="dialog-overlay"
        data-testid="dialog-external"
        hidden={externalRel == null}
        role="presentation"
      >
        <div className="dialog" role="dialog" aria-labelledby="external-change-title">
          <h2 id="external-change-title">File changed on disk</h2>
          <p className="dialog-copy">{externalRel} was modified outside the editor.</p>
          <div className="dialog-actions">
            <button type="button" data-testid="dialog-external-keep" onClick={() => setExternalRel(null)}>
              Keep mine
            </button>
            <button
              type="button"
              className="btn-primary"
              data-testid="dialog-external-import"
              onClick={() => {
                if (!externalRel) return;
                const rel = externalRel;
                setExternalRel(null);
                setReloadTokens((current) => ({
                  ...current,
                  [rel]: (current[rel] ?? 0) + 1,
                }));
              }}
            >
              Reload
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
