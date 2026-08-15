import { useEffect, useState } from "react";
import type { DocCard as DocCardModel } from "../shared/types";
import { BrowserPane } from "./components/BrowserPane";
import { DocCardStack } from "./components/DocCardStack";
import { OpenDocTabs } from "./components/OpenDocTabs";
import { PageTabs } from "./components/PageTabs";
import { TitleBar } from "./components/TitleBar";
import { WorkspaceRail } from "./components/WorkspaceRail";

type PageTab = { id: string; path: string };

const FIRST_PAGE: PageTab = { id: "page-1", path: "/" };

export function App() {
  const [pages, setPages] = useState<PageTab[]>([FIRST_PAGE]);
  const [activeId, setActiveId] = useState(FIRST_PAGE.id);
  const [cards, setCards] = useState<DocCardModel[]>([]);
  const [missing, setMissing] = useState<string[] | null>(null);
  const active = pages.find((page) => page.id === activeId) ?? pages[0];

  useEffect(() => {
    void window.api.page.add(FIRST_PAGE.id);
    const offSources = window.api.on("events:sources", (_sources, nextCards) => {
      if (Array.isArray(nextCards)) setCards(nextCards as DocCardModel[]);
    });
    const offMissing = window.api.on("events:missing-mains", (list) => {
      if (Array.isArray(list) && list.length > 0) setMissing(list as string[]);
    });
    return () => {
      offSources();
      offMissing();
    };
  }, []);

  async function respondMains(accept: boolean): Promise<void> {
    const result = await window.api.mains.respond({ accept });
    setMissing(null);
    if (result && typeof result === "object" && "cards" in result && Array.isArray(result.cards)) {
      setCards(result.cards as DocCardModel[]);
    }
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
          setActiveId(id);
          void window.api.page.activate(id);
        }}
        onAdd={() => {
          const id = crypto.randomUUID();
          setPages((current) => [...current, { id, path: "/" }]);
          setActiveId(id);
          void window.api.page.add(id);
          void window.api.page.activate(id);
        }}
        onClose={(id) => {
          if (pages.length <= 1) return;
          const remaining = pages.filter((page) => page.id !== id);
          setPages(remaining);
          if (id === activeId) {
            const next = remaining[0];
            setActiveId(next.id);
            void window.api.page.activate(next.id);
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
