import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { mergeLoadedSources } from "../../src/shared/page-target";

const loadURL = vi.hoisted(() => vi.fn(() => Promise.resolve()));

vi.mock("electron", () => ({
  WebContentsView: class {
    webContents = {
      loadURL,
      close: vi.fn(),
    };
    setVisible(): void {}
    setBounds(): void {}
  },
}));

vi.mock("../../src/main/cdp-source-index", () => ({
  attachCdpSourceIndex: () => () => {},
}));

import { PageSessionManager } from "../../src/main/page-session";

function frontend(): string {
  const root = mkdtempSync(join(tmpdir(), "omn-ps-"));
  mkdirSync(join(root, "src"), { recursive: true });
  writeFileSync(join(root, "src", "Home.tsx"), "export {}");
  return root;
}

describe("CDP merge contract used by PageSessionManager", () => {
  it("keeps the opened file when CDP emits later", () => {
    const emit = vi.fn();
    const forced = "src/pages/Home.tsx";
    emit(mergeLoadedSources(forced, []));
    emit(mergeLoadedSources(forced, ["src/pages/Home.tsx", "src/main.tsx"]));
    expect(emit.mock.calls[0]?.[0]).toEqual(["src/pages/Home.tsx"]);
    expect(emit.mock.calls[1]?.[0]).toEqual(["src/pages/Home.tsx", "src/main.tsx"]);
  });
});

describe("PageSessionManager.load on plan.error", () => {
  it("blanks the view, emits empty sources, and still calls onError", () => {
    loadURL.mockClear();
    const onSources = vi.fn();
    const onError = vi.fn();
    const mgr = new PageSessionManager(onSources, onError);
    mgr.configure({ origin: "", frontendRoot: frontend(), ignore: [] });
    mgr.add("page-1", "/../secret");
    expect(loadURL).toHaveBeenCalledWith("about:blank");
    expect(onSources).toHaveBeenCalledWith("page-1", []);
    expect(onError).toHaveBeenCalledWith("page-1", "outside-root");
  });
});
