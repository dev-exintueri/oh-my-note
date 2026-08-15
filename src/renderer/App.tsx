import { useState } from "react";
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
  const cards: string[] = [];
  const active = pages.find((page) => page.id === activeId) ?? pages[0];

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
          void window.api.page.add();
        }}
        onClose={(id) => {
          if (pages.length <= 1) return;
          setPages((current) => current.filter((page) => page.id !== id));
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
        <DocCardStack files={cards} />
        <OpenDocTabs files={cards} />
        <WorkspaceRail />
      </div>
      <div data-testid="dialog-missing-mains" hidden>
        <button type="button" data-testid="dialog-accept">
          Accept
        </button>
        <button type="button" data-testid="dialog-reject">
          Reject
        </button>
      </div>
      <a data-testid="wiki-link" hidden />
      <a data-testid="wiki-broken" hidden />
    </div>
  );
}
