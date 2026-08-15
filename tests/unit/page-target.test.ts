import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import {
  mergeLoadedSources,
  planSessionLoad,
  resolvePageTarget,
} from "../../src/shared/page-target";

function frontend(): string {
  const root = mkdtempSync(join(tmpdir(), "omn-fe-"));
  mkdirSync(join(root, "src", "pages"), { recursive: true });
  writeFileSync(join(root, "index.html"), "<html></html>");
  writeFileSync(join(root, "src", "pages", "Home.tsx"), "export {}");
  mkdirSync(join(root, "design"));
  writeFileSync(join(root, "design", "index.html"), "<p>design</p>");
  return root;
}

describe("resolvePageTarget", () => {
  it("resolves a real file to file:// and sourceRel", () => {
    const root = frontend();
    const abs = join(root, "src", "pages", "Home.tsx");
    expect(resolvePageTarget({ frontendRoot: root, path: "/src/pages/Home.tsx", origin: "" })).toEqual({
      kind: "file",
      url: pathToFileURL(abs).href,
      sourceRel: "src/pages/Home.tsx",
    });
  });

  it("uses index.html inside a non-root directory", () => {
    const root = frontend();
    expect(resolvePageTarget({ frontendRoot: root, path: "/design", origin: "" })).toEqual({
      kind: "file",
      url: pathToFileURL(join(root, "design", "index.html")).href,
      sourceRel: "design/index.html",
    });
  });

  it("does not treat / as the frontend root index.html", () => {
    const root = frontend();
    expect(resolvePageTarget({ frontendRoot: root, path: "/", origin: "" })).toEqual({
      kind: "none",
      reason: "no-target",
    });
    expect(resolvePageTarget({ frontendRoot: root, path: "/", origin: "http://127.0.0.1:5173" })).toEqual({
      kind: "http",
      url: "http://127.0.0.1:5173/",
    });
  });

  it("rejects .. and file:// outside the root", () => {
    const root = frontend();
    expect(resolvePageTarget({ frontendRoot: root, path: "/../secret", origin: "" }).kind).toBe("none");
    expect(resolvePageTarget({ frontendRoot: root, path: "/../secret", origin: "" })).toMatchObject({
      reason: "outside-root",
    });
    expect(
      resolvePageTarget({
        frontendRoot: root,
        path: pathToFileURL(join(tmpdir(), "outside.html")).href,
        origin: "",
      })
    ).toMatchObject({ kind: "none", reason: "outside-root" });
  });

  it("falls back to http when the path is not a file and origin is set", () => {
    const root = frontend();
    expect(resolvePageTarget({ frontendRoot: root, path: "/home", origin: "http://127.0.0.1:5173" })).toEqual({
      kind: "http",
      url: "http://127.0.0.1:5173/home",
    });
  });

  it("returns no-target when there is no file and no origin", () => {
    const root = frontend();
    expect(resolvePageTarget({ frontendRoot: root, path: "/home", origin: "" })).toEqual({
      kind: "none",
      reason: "no-target",
    });
  });

  it("treats a binary under the root as a file target", () => {
    const root = frontend();
    writeFileSync(join(root, "logo.png"), "x");
    const abs = join(root, "logo.png");
    expect(resolvePageTarget({ frontendRoot: root, path: "/logo.png", origin: "" })).toEqual({
      kind: "file",
      url: pathToFileURL(abs).href,
      sourceRel: "logo.png",
    });
  });

  it("accepts file:// under the root and planSessionLoad normalizes the display path", () => {
    const root = frontend();
    const href = pathToFileURL(join(root, "index.html")).href;
    const plan = planSessionLoad({ frontendRoot: root, path: href, origin: "" });
    expect(plan).toEqual({
      displayPath: "/index.html",
      loadUrl: href,
      forcedSource: "index.html",
      error: null,
    });
  });

  it("does not keep file:// as displayPath when the file is missing and origin is set", () => {
    const root = frontend();
    const href = pathToFileURL(join(root, "missing.tsx")).href;
    const plan = planSessionLoad({
      frontendRoot: root,
      path: href,
      origin: "http://127.0.0.1:5173",
    });
    expect(plan.displayPath.startsWith("file:")).toBe(false);
  });
});

describe("mergeLoadedSources", () => {
  it("puts the forced file first and dedupes CDP", () => {
    expect(mergeLoadedSources("index.html", ["src/main.tsx", "index.html"])).toEqual([
      "index.html",
      "src/main.tsx",
    ]);
    expect(mergeLoadedSources(null, ["a.tsx"])).toEqual(["a.tsx"]);
  });
});
