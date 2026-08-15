import { contextBridge, ipcRenderer } from "electron";
import { isEventsChannel } from "../shared/events-channel";

export const API_CHANNELS = [
  "workspace:new",
  "workspace:open",
  "workspace:state",
  "server:start",
  "server:stop",
  "server:logs",
  "page:add",
  "page:close",
  "page:activate",
  "page:setPath",
  "docs:read",
  "docs:write",
  "docs:create",
  "docs:open",
  "docs:tree",
  "mains:respond",
  "rejected:list",
  "rejected:remove",
  "rejected:create",
  "gitDocs:status",
  "gitDocs:commit",
  "gitDocs:pull",
  "gitDocs:push",
  "gitDocs:addRemote",
  "gitFrontend:verify",
  "gitFrontend:clone",
  "gitFrontend:pull",
  "events:sources",
  "events:missing-mains",
  "events:doc-change",
  "events:doc-delete",
  "events:server-exit",
  "events:server-log",
];

const invoke = (channel: string, ...args: unknown[]): Promise<unknown> =>
  ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld("api", {
  workspace: {
    new: (payload: unknown) => invoke("workspace:new", payload),
    open: () => invoke("workspace:open"),
    state: () => invoke("workspace:state"),
  },
  server: {
    start: () => invoke("server:start"),
    stop: () => invoke("server:stop"),
    logs: () => invoke("server:logs"),
  },
  page: {
    add: (id?: string) => invoke("page:add", id),
    close: (id: string) => invoke("page:close", id),
    activate: (id: string) => invoke("page:activate", id),
    setPath: (id: string, path: string) => invoke("page:setPath", id, path),
  },
  browser: {
    setBounds: (bounds: { x: number; y: number; width: number; height: number }) =>
      ipcRenderer.send("browser:bounds", bounds),
  },
  docs: {
    read: (relPath: string) => invoke("docs:read", relPath),
    write: (relPath: string, content: string) => invoke("docs:write", relPath, content),
    create: (relPath: string, content: string) => invoke("docs:create", relPath, content),
    open: (pageId: string, relPath: string) => invoke("docs:open", pageId, relPath),
    tree: () => invoke("docs:tree"),
  },
  mains: {
    respond: (payload: { accept: boolean; pageId?: string }) => invoke("mains:respond", payload),
  },
  rejected: {
    list: () => invoke("rejected:list"),
    remove: (sourceRel: string) => invoke("rejected:remove", sourceRel),
    create: (sourceRel: string) => invoke("rejected:create", sourceRel),
  },
  gitDocs: {
    status: () => invoke("gitDocs:status"),
    commit: (message: string) => invoke("gitDocs:commit", message),
    pull: () => invoke("gitDocs:pull"),
    push: () => invoke("gitDocs:push"),
    addRemote: (url: string) => invoke("gitDocs:addRemote", url),
  },
  gitFrontend: {
    verify: () => invoke("gitFrontend:verify"),
    clone: () => invoke("gitFrontend:clone"),
    pull: () => invoke("gitFrontend:pull"),
  },
  on(channel: string, listener: (...args: unknown[]) => void): () => void {
    if (!isEventsChannel(channel)) return () => {};
    const wrapped = (_event: unknown, ...args: unknown[]): void => listener(...args);
    ipcRenderer.on(channel, wrapped);
    return () => {
      ipcRenderer.removeListener(channel, wrapped);
    };
  },
});
