import { useCallback, useEffect, useRef, useState } from "react";
import { createPathForBrokenWiki, resolveWikiTarget } from "../shared/wiki";
import { isActivePageEvent } from "../shared/page-events";
import type { DocCard as DocCardModel } from "../shared/types";
import { BrowserPane } from "./components/BrowserPane";
import { DocCardStack } from "./components/DocCardStack";
import { OpenDocTabs } from "./components/OpenDocTabs";
import { PageTabs } from "./components/PageTabs";
import { TitleBar } from "./components/TitleBar";
import { WorkspaceRail } from "./components/WorkspaceRail";

type PageTab = { id: string; path: string };

const FIRST_PAGE: PageTab = { id: "page-1", path: "/" };

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function absMatchesRel(absPath: string, relPath: string): boolean {
  const abs = absPath.replaceAll("\\", "/");
  const rel = relPath.replaceAll("\\", "/");
  return abs === rel || abs.endsWith(`/${rel}`);
}

function mergeUserCards(serverCards: DocCardModel[], userOpened: string[]): DocCardModel[] {
  const byPath = new Map(serverCards.map((card) => [card.relPath, card]));
  for (const rel of userOpened) {
    const existing = byPath.get(rel);
    if (existing) {
      if (!existing.reasons.some((reason) => reason.type === "user")) {
        byPath.set(rel, { ...existing, reasons: [...existing.reasons, { type: "user" }] });
      }
    } else {
      byPath.set(rel, { relPath: rel, reasons: [{ type: "user" }] });
    }
  }
  const order = [...serverCards.map((c) => c.relPath)];
  for (const rel of userOpened) {
    if (!order.includes(rel)) order.push(rel);
  }
  return order.map((rel) => byPath.get(rel)!);
}

export function App() {
  const [pages, setPages] = useState<PageTab[]>([FIRST_PAGE]);
  const [activeId, setActiveId] = useState(FIRST_PAGE.id);
  const [cards, setCards] = useState<DocCardModel[]>([]);
  const [userOpened, setUserOpened] = useState<string[]>([]);
  const [missing, setMissing] = useState<string[] | null>(null);
  const [dialogPageId, setDialogPageId] = useState<string | null>(null);
  const [activeCard, setActiveCard] = useState<string | null>(null);
  const [scrollToRel, setScrollToRel] = useState<string | null>(null);
  const [reloadTokens, setReloadTokens] = useState<Record<string, number>>({});
  const [dirtyByRel, setDirtyByRel] = useState<Record<string, boolean>>({});
  const [externalRel, setExternalRel] = useState<string | null>(null);
  const [titleEpoch, setTitleEpoch] = useState(0);
  const activeIdRef = useRef(activeId);
  const dialogPageIdRef = useRef(dialogPageId);
  const cardsRef = useRef(cards);
  const dirtyRef = useRef(dirtyByRel);
  const userOpenedRef = useRef(userOpened);
  const externalRelRef = useRef(externalRel);
  const active = pages.find((page) => page.id === activeId) ?? pages[0];

  cardsRef.current = cards;
  dirtyRef.current = dirtyByRel;
  userOpenedRef.current = userOpened;
  externalRelRef.current = externalRel;

  function selectPage(id: string): void {
    activeIdRef.current = id;
    setActiveId(id);
  }

  function applyServerCards(next: DocCardModel[]): void {
    setCards(mergeUserCards(next, userOpenedRef.current));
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

  useEffect(() => {
    void window.api.page.add(FIRST_PAGE.id);
    const offSources = window.api.on("events:sources", (payload) => {
      const rec = asRecord(payload);
      if (!rec || typeof rec.pageId !== "string") return;
      if (!isActivePageEvent(rec.pageId, activeIdRef.current)) return;
      if (Array.isArray(rec.cards)) applyServerCards(rec.cards as DocCardModel[]);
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
      const match = cardsRef.current.find((card) => absMatchesRel(absPath, card.relPath));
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
      const match = cardsRef.current.find((card) => absMatchesRel(absPath, card.relPath));
      if (!match) return;
      setCards((current) => current.filter((card) => card.relPath !== match.relPath));
      setUserOpened((current) => current.filter((rel) => rel !== match.relPath));
      setDirtyByRel((current) => {
        const next = { ...current };
        delete next[match.relPath];
        return next;
      });
      if (externalRelRef.current === match.relPath) setExternalRel(null);
    });
    return () => {
      offSources();
      offMissing();
      offDocChange();
      offDocDelete();
    };
  }, []);

  async function respondMains(accept: boolean): Promise<void> {
    const pageId = dialogPageId;
    const result = await window.api.mains.respond({ accept, pageId: pageId ?? undefined });
    setMissing(null);
    setDialogPageId(null);
    const rec = asRecord(result);
    if (!rec || !Array.isArray(rec.cards)) return;
    if (typeof rec.pageId === "string" && !isActivePageEvent(rec.pageId, activeIdRef.current)) return;
    applyServerCards(rec.cards as DocCardModel[]);
  }

  async function onWikiClick(target: string, _broken: boolean): Promise<void> {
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
    setUserOpened((current) => (current.includes(relPath) ? current : [...current, relPath]));
    setCards((current) => {
      if (current.some((card) => card.relPath === relPath)) return current;
      return [...current, { relPath, reasons: [{ type: "user" }] }];
    });
    setScrollToRel(relPath);
  }

  function onWorkspaceReplaced(): void {
    setTitleEpoch((n) => n + 1);
    setCards([]);
    setUserOpened([]);
    setMissing(null);
    setDialogPageId(null);
    setExternalRel(null);
  }

  return (
    <div className="app">
      <TitleBar
        key={titleEpoch}
        onOpen={() => {
          void window.api.workspace.open().then((result) => {
            const rec = asRecord(result);
            if (rec?.ok === true) onWorkspaceReplaced();
          });
        }}
        onWizardSubmit={(payload) => {
          void window.api.workspace.new(payload).then((result) => {
            const rec = asRecord(result);
            if (rec?.ok === true) onWorkspaceReplaced();
          });
        }}
        onServerStart={() => {
          void window.api.server.start();
        }}
        onServerStop={() => {
          void window.api.server.stop();
        }}
      />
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
          if (id === activeId) {
            selectPage(remaining[0].id);
            void window.api.page.activate(remaining[0].id);
          }
          void window.api.page.close(id);
        }}
      />
      <div className="body">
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
          onSelect={(relPath) => setScrollToRel(relPath)}
        />
        <WorkspaceRail />
      </div>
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
