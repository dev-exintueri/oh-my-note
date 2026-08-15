import { useEffect, useRef, useState } from "react";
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

export function App() {
  const [pages, setPages] = useState<PageTab[]>([FIRST_PAGE]);
  const [activeId, setActiveId] = useState(FIRST_PAGE.id);
  const [cards, setCards] = useState<DocCardModel[]>([]);
  const [missing, setMissing] = useState<string[] | null>(null);
  const [dialogPageId, setDialogPageId] = useState<string | null>(null);
  const activeIdRef = useRef(activeId);
  const dialogPageIdRef = useRef(dialogPageId);
  const active = pages.find((page) => page.id === activeId) ?? pages[0];

  function selectPage(id: string): void {
    activeIdRef.current = id;
    setActiveId(id);
  }

  useEffect(() => {
    dialogPageIdRef.current = dialogPageId;
  }, [dialogPageId]);

  useEffect(() => {
    void window.api.page.add(FIRST_PAGE.id);
    const offSources = window.api.on("events:sources", (payload) => {
      const rec = asRecord(payload);
      if (!rec || typeof rec.pageId !== "string") return;
      if (!isActivePageEvent(rec.pageId, activeIdRef.current)) return;
      if (Array.isArray(rec.cards)) setCards(rec.cards as DocCardModel[]);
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
    return () => {
      offSources();
      offMissing();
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
    setCards(rec.cards as DocCardModel[]);
  }

  return (
    <div className="app">
      <TitleBar
        onOpen={() => {
          void window.api.workspace.open();
        }}
        onWizardSubmit={(payload) => {
          void window.api.workspace.new(payload);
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
        <DocCardStack cards={cards} />
        <OpenDocTabs files={cards.map((card) => card.relPath)} />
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
    </div>
  );
}
