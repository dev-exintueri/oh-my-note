import { useCallback, useEffect, useRef, useState } from "react";
import { createPathForBrokenWiki, resolveWikiTarget } from "../shared/wiki";
import { isActivePageEvent } from "../shared/page-events";
import { absMatchesRel } from "../shared/path-match";
import {
  addUserOpened,
  mergeUserCards,
  removeUserOpened,
  setUserOpenedForPage,
  userOpenedForPage,
} from "../shared/page-user-opened";
import type { DocCard as DocCardModel } from "../shared/types";
import { armDiscardPendingWrites } from "./lib/debounced-doc-write";
import { BrowserPane } from "./components/BrowserPane";
import { DocCardStack } from "./components/DocCardStack";
import { OpenDocTabs } from "./components/OpenDocTabs";
import { PageTabs } from "./components/PageTabs";
import { StatusBar } from "./components/StatusBar";
import { TitleBar } from "./components/TitleBar";
import { WorkspaceRail } from "./components/WorkspaceRail";
import { startEnabled } from "../shared/workbench-state";

type PageTab = { id: string; path: string };

const FIRST_PAGE: PageTab = { id: "page-1", path: "/" };

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function folderNameFromRoot(root: string): string {
  const trimmed = root.replace(/[/\\]+$/, "");
  const parts = trimmed.split(/[/\\]/);
  return parts[parts.length - 1] || root;
}

function dropRelFromAllPages(
  byPage: Record<string, string[]>,
  relPath: string
): Record<string, string[]> {
  const next: Record<string, string[]> = {};
  for (const [pageId, list] of Object.entries(byPage)) {
    next[pageId] = removeUserOpened(list, relPath);
  }
  return next;
}

export function App() {
  const [pages, setPages] = useState<PageTab[]>([FIRST_PAGE]);
  const [activeId, setActiveId] = useState(FIRST_PAGE.id);
  const [cards, setCards] = useState<DocCardModel[]>([]);
  const [userOpenedByPage, setUserOpenedByPage] = useState<Record<string, string[]>>({});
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
  const [folderName, setFolderName] = useState("no workspace");
  const [branch, setBranch] = useState("no git");
  const [serverRunning, setServerRunning] = useState(false);
  const activeIdRef = useRef(activeId);
  const dialogPageIdRef = useRef(dialogPageId);
  const cardsRef = useRef(cards);
  const dirtyRef = useRef(dirtyByRel);
  const userOpenedByPageRef = useRef(userOpenedByPage);
  const externalRelRef = useRef(externalRel);
  const discardPendingWritesRef = useRef(false);
  const workspaceRootRef = useRef<string | null>(null);
  const active = pages.find((page) => page.id === activeId) ?? pages[0];

  cardsRef.current = cards;
  dirtyRef.current = dirtyByRel;
  userOpenedByPageRef.current = userOpenedByPage;
  externalRelRef.current = externalRel;

  function selectPage(id: string): void {
    activeIdRef.current = id;
    setActiveId(id);
  }

  function applyServerCards(pageId: string, next: DocCardModel[]): void {
    const opened = userOpenedForPage(userOpenedByPageRef.current, pageId);
    setCards(mergeUserCards(next, opened));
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

  function applyWorkspaceResult(result: unknown): void {
    const rec = asRecord(result);
    if (rec?.ok === true) {
      setWorkspaceError(null);
      onWorkspaceReplaced(typeof rec.root === "string" ? rec.root : undefined);
      return;
    }
    if (rec?.cancelled === true) return;
    if (typeof rec?.error === "string") setWorkspaceError(rec.error);
  }

  useEffect(() => {
    void window.api.workspace.state().then((state) => {
      const rec = asRecord(state);
      if (rec && typeof rec.root === "string") {
        workspaceRootRef.current = rec.root;
        setHasWorkspace(true);
        setFolderName(folderNameFromRoot(rec.root));
        void window.api.gitDocs.status().then((status) => {
          const git = asRecord(status);
          setBranch(typeof git?.branch === "string" && git.branch.length > 0 ? git.branch : "no git");
        }).catch(() => setBranch("no git"));
      }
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
      setCards((current) => current.filter((card) => card.relPath !== match.relPath));
      setUserOpenedByPage((current) => {
        const next = dropRelFromAllPages(current, match.relPath);
        userOpenedByPageRef.current = next;
        return next;
      });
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
    return () => {
      offSources();
      offMissing();
      offDocChange();
      offDocDelete();
      offServerExit();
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

  async function onWikiClick(target: string, _broken: boolean): Promise<void> {
    const pageId = activeIdRef.current;
    let files = cardsRef.current.map((card) => card.relPath);
    if (typeof window.api?.docs?.tree === "function") {
      const tree = await window.api.docs.tree();
      if (Array.isArray(tree)) files = tree as string[];
    }
    const resolved = resolveWikiTarget(target, files);
    let relPath: string;
    if (resolved.kind === "broken") {
      relPath = createPathForBrokenWiki(target);
      if (typeof window.api?.docs?.create === "function") {
        await window.api.docs.create(relPath, `# ${target}\n`);
      }
    } else {
      relPath = resolved.relPath;
    }
    setUserOpenedByPage((current) => {
      const next = setUserOpenedForPage(
        current,
        pageId,
        addUserOpened(userOpenedForPage(current, pageId), relPath)
      );
      userOpenedByPageRef.current = next;
      return next;
    });
    setCards((current) => {
      if (current.some((card) => card.relPath === relPath)) return current;
      return [...current, { relPath, reasons: [{ type: "user" }] }];
    });
    if (typeof window.api?.docs?.open === "function") {
      const result = await window.api.docs.open(pageId, relPath);
      const rec = asRecord(result);
      if (rec && Array.isArray(rec.cards) && isActivePageEvent(pageId, activeIdRef.current)) {
        applyServerCards(pageId, rec.cards as DocCardModel[]);
      }
    }
    setScrollToRel(relPath);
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
    setUserOpenedByPage({});
    userOpenedByPageRef.current = {};
    setMissing(null);
    setDialogPageId(null);
    setExternalRel(null);
    setDirtyByRel({});
    dirtyRef.current = {};
    setReloadTokens({});
    setScrollToRel(null);
    setActiveCard(null);
  }

  return (
    <div className="app">
      <TitleBar
        key={titleEpoch}
        serverEnabled={startEnabled(hasWorkspace)}
        running={serverRunning}
        onServerStart={() => {
          setServerRunning(true);
          return Promise.resolve(window.api.server.start()).catch(() => setServerRunning(false));
        }}
        onServerStop={() => {
          setServerRunning(false);
          void window.api.server.stop();
        }}
        onOpenGuide={() => {}}
        onOpenSettings={() => {}}
      />
      {workspaceError != null && <p data-testid="workspace-error">{workspaceError}</p>}
      <PageTabs
        tabs={pages}
        activeId={active.id}
        onActivate={(id) => {
          selectPage(id);
          void window.api.page.activate(id);
        }}
        onAdd={() => {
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
          setUserOpenedByPage((current) => {
            const next = { ...current };
            delete next[id];
            return next;
          });
          if (id === activeId) {
            selectPage(remaining[0].id);
            void window.api.page.activate(remaining[0].id);
          }
          void window.api.page.close(id);
        }}
      />
      <div className="body">
        <WorkspaceRail />
        <BrowserPane
          path={active.path}
          onPathChange={(path) => {
            setPages((current) =>
              current.map((page) => (page.id === active.id ? { ...page, path } : page))
            );
            void window.api.page.setPath(active.id, path);
          }}
        />
        <DocCardStack
          cards={cards}
          reloadTokens={reloadTokens}
          discardPendingWritesRef={discardPendingWritesRef}
          onActiveChange={onActiveChange}
          onDirtyChange={onDirtyChange}
          onWikiClick={(target, broken) => {
            void onWikiClick(target, broken);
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
      </div>
      <StatusBar
        folderName={folderName}
        branch={branch}
        serverOn={serverRunning}
        pagePath={active.path}
      />
      <div data-testid="dialog-missing-mains" hidden={missing == null}>
        {missing?.map((src) => (
          <div key={src}>{src}</div>
        ))}
        <button type="button" data-testid="dialog-accept" onClick={() => void respondMains(true)}>
          Accept
        </button>
        <button type="button" data-testid="dialog-reject" onClick={() => void respondMains(false)}>
          Reject
        </button>
      </div>
      <div data-testid="dialog-external" hidden={externalRel == null}>
        <p>External change detected for {externalRel}</p>
        <button
          type="button"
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
          가져오기
        </button>
        <button
          type="button"
          data-testid="dialog-external-keep"
          onClick={() => setExternalRel(null)}
        >
          유지
        </button>
      </div>
    </div>
  );
}
