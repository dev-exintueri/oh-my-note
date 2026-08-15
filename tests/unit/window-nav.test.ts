import { describe, expect, it } from "vitest";
import { isEventsChannel } from "../../src/shared/events-channel";
import { isRendererEntryUrl, shouldOpenExternally } from "../../src/shared/window-nav";

describe("isRendererEntryUrl", () => {
  it("allows the exact renderer entry and same-path hash/query", () => {
    const entry = "http://localhost:5173/";
    expect(isRendererEntryUrl("http://localhost:5173/", entry)).toBe(true);
    expect(isRendererEntryUrl("http://localhost:5173", entry)).toBe(true);
    expect(isRendererEntryUrl("http://localhost:5173/#/preview", entry)).toBe(true);
    expect(isRendererEntryUrl("http://localhost:5173/?x=1", entry)).toBe(true);
  });

  it("rejects other origins and other paths", () => {
    const entry = "http://localhost:5173/";
    expect(isRendererEntryUrl("https://example.com/", entry)).toBe(false);
    expect(isRendererEntryUrl("http://localhost:5173/other", entry)).toBe(false);
    expect(isRendererEntryUrl("file:///tmp/index.html", entry)).toBe(false);
  });
});

describe("shouldOpenExternally", () => {
  it("opens http(s) URLs that are not the renderer entry", () => {
    expect(shouldOpenExternally("https://example.com/docs", "http://localhost:5173/")).toBe(true);
    expect(shouldOpenExternally("http://localhost:5173/", "http://localhost:5173/")).toBe(false);
    expect(shouldOpenExternally("file:///tmp/x", "http://localhost:5173/")).toBe(false);
  });
});

describe("isEventsChannel", () => {
  it("allows only events:* channels", () => {
    expect(isEventsChannel("events:server-exit")).toBe(true);
    expect(isEventsChannel("events:doc-change")).toBe(true);
    expect(isEventsChannel("workspace:new")).toBe(false);
    expect(isEventsChannel("server:start")).toBe(false);
  });
});
