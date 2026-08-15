import { useEffect, useState, type FormEvent, type MouseEvent } from "react";

export type RailPanel = "files" | "git" | "rejected" | "logs";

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

function RailIcon(props: { name: RailPanel }): JSX.Element {
  const common = {
    width: 20,
    height: 20,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (props.name === "files") {
    return (
      <svg {...common}>
        <path d="M4 6.5h7.5L13 8.5H20v10.5H4z" />
      </svg>
    );
  }
  if (props.name === "git") {
    return (
      <svg {...common}>
        <circle cx="6" cy="6" r="2.2" />
        <circle cx="6" cy="18" r="2.2" />
        <circle cx="18" cy="12" r="2.2" />
        <path d="M6 8.2v7.6M6 12h9.5" />
      </svg>
    );
  }
  if (props.name === "rejected") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="8" />
        <path d="M7 7l10 10" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M6 7h12M6 12h12M6 17h8" />
    </svg>
  );
}

function RailButton(props: {
  panel: RailPanel;
  testId: string;
  title: string;
  active: boolean;
  onClick: () => void;
}): JSX.Element {
  return (
    <button
      type="button"
      data-testid={props.testId}
      title={props.title}
      aria-label={props.title}
      data-active={props.active ? "true" : undefined}
      onClick={props.onClick}
    >
      <RailIcon name={props.panel} />
    </button>
  );
}

function FileList(props: {
  items: string[];
  empty: string;
  buttonTestId?: string;
  onOpen?: (rel: string) => void;
  onContextMenu?: (event: MouseEvent, rel: string) => void;
}): JSX.Element {
  if (props.items.length === 0) {
    return <p className="rail-empty">{props.empty}</p>;
  }
  return (
    <ul className="rail-file-list">
      {props.items.map((rel) => (
        <li key={rel} onContextMenu={(event) => props.onContextMenu?.(event, rel)}>
          {props.onOpen ? (
            <button
              type="button"
              data-testid={props.buttonTestId}
              data-rel={rel}
              onClick={() => props.onOpen?.(rel)}
            >
              {rel}
            </button>
          ) : (
            rel
          )}
        </li>
      ))}
    </ul>
  );
}

export function WorkspaceRail(props: {
  panel: RailPanel | null;
  onPanelChange: (panel: RailPanel | null) => void;
  onOpenFrontend?: (relPath: string) => void;
  onOpenDoc?: (relPath: string, source: string | null) => void;
}) {
  const panel = props.panel;
  const [files, setFiles] = useState<DocTreeEntry[]>([]);
  const [frontendFiles, setFrontendFiles] = useState<string[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const [logs, setLogs] = useState("");
  const [message, setMessage] = useState("");
  const [remote, setRemote] = useState("");
  const [gitError, setGitError] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ sourceRel: string; x: number; y: number } | null>(null);

  async function refreshRejected(): Promise<void> {
    if (typeof window.api?.rejected?.list !== "function") return;
    const list = await window.api.rejected.list();
    if (Array.isArray(list)) setRejected(list as string[]);
  }

  async function refreshFiles(): Promise<void> {
    if (typeof window.api?.docs?.tree === "function") {
      const tree = await window.api.docs.tree();
      setFiles(parseDocTree(tree));
    }
    if (typeof window.api?.frontend?.tree === "function") {
      const tree = await window.api.frontend.tree();
      if (Array.isArray(tree)) setFrontendFiles(tree as string[]);
    }
  }

  async function refreshLogs(): Promise<void> {
    if (typeof window.api?.server?.logs !== "function") return;
    const next = await window.api.server.logs();
    if (typeof next === "string") setLogs(next);
  }

  useEffect(() => {
    if (panel === "files") void refreshFiles();
    if (panel === "rejected") void refreshRejected();
    if (panel === "logs") void refreshLogs();
  }, [panel]);

  useEffect(() => {
    if (typeof window.api?.on !== "function") return;
    const refreshOpenLists = (): void => {
      if (panel === "files") void refreshFiles();
      if (panel === "rejected") void refreshRejected();
    };
    const offChange = window.api.on("events:doc-change", refreshOpenLists);
    const offDelete = window.api.on("events:doc-delete", refreshOpenLists);
    const offSources = window.api.on("events:sources", refreshOpenLists);
    const offMissing = window.api.on("events:missing-mains", refreshOpenLists);
    return () => {
      offChange();
      offDelete();
      offSources();
      offMissing();
    };
  }, [panel]);

  useEffect(() => {
    if (typeof window.api?.on !== "function") return;
    return window.api.on("events:server-log", (chunk) => {
      if (typeof chunk === "string") setLogs((prev) => prev + chunk);
    });
  }, []);

  function toggle(next: RailPanel): void {
    props.onPanelChange(panel === next ? null : next);
    setMenu(null);
  }

  async function runGit(action: () => Promise<unknown>): Promise<void> {
    setGitError(null);
    try {
      await action();
    } catch (err) {
      setGitError(err instanceof Error ? err.message : String(err));
    }
  }

  function onRejectedContext(event: MouseEvent, sourceRel: string): void {
    event.preventDefault();
    setMenu({ sourceRel, x: event.clientX, y: event.clientY });
  }

  return (
    <>
      <div className="activity-bar">
        <RailButton
          panel="files"
          testId="rail-files"
          title="Files"
          active={panel === "files"}
          onClick={() => toggle("files")}
        />
        <RailButton
          panel="git"
          testId="rail-git"
          title="Git"
          active={panel === "git"}
          onClick={() => toggle("git")}
        />
        <RailButton
          panel="rejected"
          testId="rail-rejected"
          title="Rejected"
          active={panel === "rejected"}
          onClick={() => toggle("rejected")}
        />
        <RailButton
          panel="logs"
          testId="rail-logs"
          title="Logs"
          active={panel === "logs"}
          onClick={() => toggle("logs")}
        />
      </div>
      {panel != null && (
        <div className="sidebar" data-panel={panel}>
          {panel === "files" && (
            <>
              <div data-testid="frontend-tree">
                <h2 className="rail-section-title">Frontend</h2>
                <FileList
                  items={frontendFiles}
                  empty="No frontend files"
                  buttonTestId="frontend-file"
                  onOpen={(rel) => props.onOpenFrontend?.(`/${rel}`)}
                />
              </div>
              <div data-testid="docs-tree">
                <h2 className="rail-section-title">Docs</h2>
                <FileList
                  items={files.map((entry) => entry.relPath)}
                  empty="No documents yet"
                  buttonTestId="docs-file"
                  onOpen={(rel) => {
                    const source = files.find((entry) => entry.relPath === rel)?.source ?? null;
                    props.onOpenDoc?.(rel, source);
                  }}
                />
              </div>
            </>
          )}
          {panel === "git" && (
            <form
              className="rail-git-form"
              onSubmit={(event: FormEvent) => {
                event.preventDefault();
                void runGit(() => window.api.gitDocs.commit(message));
              }}
            >
              <h2 className="rail-section-title">Source Control</h2>
              <input
                data-testid="git-message"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Commit message"
              />
              <button type="submit" data-testid="git-commit">
                Commit
              </button>
              <button
                type="button"
                data-testid="git-pull"
                onClick={() => void runGit(() => window.api.gitDocs.pull())}
              >
                Pull
              </button>
              <button
                type="button"
                data-testid="git-push"
                onClick={() => void runGit(() => window.api.gitDocs.push())}
              >
                Push
              </button>
              <input
                data-testid="git-remote"
                value={remote}
                onChange={(event) => setRemote(event.target.value)}
                placeholder="Remote URL"
              />
              <button
                type="button"
                data-testid="git-add-remote"
                onClick={() => void runGit(() => window.api.gitDocs.addRemote(remote))}
              >
                Add remote
              </button>
              {gitError != null && (
                <p className="rail-error" data-testid="git-error">
                  {gitError}
                </p>
              )}
            </form>
          )}
          {panel === "rejected" && (
            <FileList
              items={rejected}
              empty="No rejected files"
              onContextMenu={onRejectedContext}
            />
          )}
          {panel === "logs" && (
            logs.trim().length > 0 ? (
              <pre className="rail-logs">{logs}</pre>
            ) : (
              <p className="rail-empty">No server logs yet</p>
            )
          )}
        </div>
      )}
      {menu != null && (
        <div
          className="rail-context-menu"
          style={{ left: menu.x, top: menu.y }}
          role="menu"
        >
          <button
            type="button"
            data-testid="rejected-remove"
            onClick={() => {
              void window.api.rejected.remove(menu.sourceRel).then(() => refreshRejected());
              setMenu(null);
            }}
          >
            Remove
          </button>
          <button
            type="button"
            data-testid="rejected-create"
            onClick={() => {
              void window.api.rejected.create(menu.sourceRel).then(() => refreshRejected());
              setMenu(null);
            }}
          >
            Create main
          </button>
        </div>
      )}
    </>
  );
}
