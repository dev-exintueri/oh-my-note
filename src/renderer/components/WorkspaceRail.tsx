import { useEffect, useState, type FormEvent, type MouseEvent } from "react";

export type RailPanel = "files" | "git" | "rejected" | "logs";

export function WorkspaceRail(props: {
  panel: RailPanel | null;
  onPanelChange: (panel: RailPanel | null) => void;
  onOpenFrontend?: (relPath: string) => void;
}) {
  const panel = props.panel;
  const [files, setFiles] = useState<string[]>([]);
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
      if (Array.isArray(tree)) setFiles(tree as string[]);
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
        <button type="button" data-testid="rail-files" title="Files" onClick={() => toggle("files")}>
          Files
        </button>
        <button type="button" data-testid="rail-git" title="Git" onClick={() => toggle("git")}>
          Git
        </button>
        <button type="button" data-testid="rail-rejected" title="Rejected" onClick={() => toggle("rejected")}>
          Rejected
        </button>
        <button type="button" data-testid="rail-logs" title="Logs" onClick={() => toggle("logs")}>
          Logs
        </button>
      </div>
      {panel != null && (
        <div className="sidebar" data-panel={panel}>
          {panel === "files" && (
            <>
              <div data-testid="frontend-tree">
                <p>Frontend</p>
                <ul className="rail-file-list">
                  {frontendFiles.map((rel) => (
                    <li key={rel}>
                      <button
                        type="button"
                        data-testid="frontend-file"
                        data-rel={rel}
                        onClick={() => props.onOpenFrontend?.(`/${rel}`)}
                      >
                        {rel}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <div data-testid="docs-tree">
                <p>Docs</p>
                <ul className="rail-file-list">
                  {files.map((rel) => (
                    <li key={rel}>{rel}</li>
                  ))}
                </ul>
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
              {gitError != null && <p data-testid="git-error">{gitError}</p>}
            </form>
          )}
          {panel === "rejected" && (
            <ul className="rail-rejected-list">
              {rejected.map((sourceRel) => (
                <li
                  key={sourceRel}
                  onContextMenu={(event) => onRejectedContext(event, sourceRel)}
                >
                  {sourceRel}
                </li>
              ))}
            </ul>
          )}
          {panel === "logs" && <pre className="rail-logs">{logs}</pre>}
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
