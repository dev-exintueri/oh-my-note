import { WebContentsView, type BrowserWindow, type Rectangle } from "electron";
import { attachCdpSourceIndex } from "./cdp-source-index";

export function joinOriginPath(origin: string, path: string): string {
  const base = origin.replace(/\/+$/, "");
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${base}${p}`;
}

export function normalizePagePath(path: string): string {
  return path.startsWith("/") ? path : `/${path}`;
}

type Session = {
  id: string;
  path: string;
  view: WebContentsView;
  sources: string[];
  detachCdp: (() => void) | null;
};

export class PageSessionManager {
  private sessions = new Map<string, Session>();
  private activeId: string | null = null;
  private bounds: Rectangle = { x: 0, y: 0, width: 0, height: 0 };
  private origin = "";
  private frontendRoot = "";
  private ignore: string[] = [];
  private window: BrowserWindow | null = null;

  constructor(private onSources: (pageId: string, sources: string[]) => void) {}

  attachWindow(win: BrowserWindow): void {
    this.window = win;
  }

  configure(args: { origin: string; frontendRoot: string; ignore: string[] }): void {
    this.origin = args.origin;
    this.frontendRoot = args.frontendRoot;
    this.ignore = args.ignore;
    for (const session of this.sessions.values()) {
      this.attachCdp(session);
    }
  }

  add(id: string, path = "/"): void {
    if (this.sessions.has(id)) return;
    const view = new WebContentsView({
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    view.setVisible(false);
    this.window?.contentView.addChildView(view);
    view.setBounds(this.bounds);
    const session: Session = {
      id,
      path: normalizePagePath(path),
      view,
      sources: [],
      detachCdp: null,
    };
    this.sessions.set(id, session);
    this.attachCdp(session);
    if (this.origin) this.load(session);
    if (!this.activeId) this.activate(id);
  }

  close(id: string): void {
    const session = this.sessions.get(id);
    if (!session) return;
    session.detachCdp?.();
    this.window?.contentView.removeChildView(session.view);
    session.view.webContents.close();
    this.sessions.delete(id);
    if (this.activeId === id) {
      const next = this.sessions.keys().next().value as string | undefined;
      this.activeId = next ?? null;
      if (next) this.activate(next);
    }
  }

  activate(id: string): void {
    if (!this.sessions.has(id)) return;
    this.activeId = id;
    for (const [sid, session] of this.sessions) {
      const visible = sid === id && this.bounds.width > 0 && this.bounds.height > 0;
      session.view.setVisible(visible);
      if (sid === id) session.view.setBounds(this.bounds);
    }
  }

  setPath(id: string, path: string): void {
    const session = this.sessions.get(id);
    if (!session) return;
    session.path = normalizePagePath(path);
    session.sources = [];
    this.load(session);
  }

  setBounds(bounds: Rectangle): void {
    this.bounds = bounds;
    const active = this.activeId ? this.sessions.get(this.activeId) : undefined;
    if (!active) return;
    active.view.setBounds(bounds);
    active.view.setVisible(bounds.width > 0 && bounds.height > 0);
  }

  loadAll(): void {
    for (const session of this.sessions.values()) {
      this.attachCdp(session);
      this.load(session);
    }
  }

  destroyAll(): void {
    this.activeId = null;
    for (const session of [...this.sessions.values()]) {
      session.detachCdp?.();
      this.window?.contentView.removeChildView(session.view);
      session.view.webContents.close();
      this.sessions.delete(session.id);
    }
  }

  get(id: string): Session | undefined {
    return this.sessions.get(id);
  }

  getActiveId(): string | null {
    return this.activeId;
  }

  private attachCdp(session: Session): void {
    session.detachCdp?.();
    session.detachCdp = null;
    if (!this.frontendRoot) return;
    session.detachCdp = attachCdpSourceIndex(session.view.webContents, {
      frontendRoot: this.frontendRoot,
      ignore: this.ignore,
      onSources: (sources) => {
        session.sources = sources;
        this.onSources(session.id, sources);
      },
    });
  }

  private load(session: Session): void {
    if (!this.origin) return;
    void session.view.webContents.loadURL(joinOriginPath(this.origin, session.path));
  }
}
