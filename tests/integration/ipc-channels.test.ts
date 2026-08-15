import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({
  contextBridge: { exposeInMainWorld: () => {} },
  ipcRenderer: { invoke: () => {}, on: () => {}, removeListener: () => {} },
}));

import { API_CHANNELS } from "../../src/preload/index";

const EXPECTED_CHANNELS = [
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
  "docs:apply",
  "docs:create",
  "docs:open",
  "docs:tree",
  "frontend:tree",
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
  "events:page-error",
  "events:missing-mains",
  "events:doc-change",
  "events:doc-delete",
  "events:server-exit",
  "events:server-log",
  "workspace:pickNew",
  "workspace:pickDir",
  "settings:get",
  "settings:save",
  "prefs:get",
  "prefs:set",
  "docs:search",
  "recents:list",
  "recents:add",
  "events:menu-command",
];

describe("API_CHANNELS", () => {
  it("exports the fixed IPC channel map from preload", () => {
    expect(API_CHANNELS).toEqual(EXPECTED_CHANNELS);
  });
});
