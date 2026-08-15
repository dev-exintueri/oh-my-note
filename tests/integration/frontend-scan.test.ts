import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_CREATE_EXT, DEFAULT_REJECT_EXT } from "../../src/shared/ext-rules";
import { scanFrontendSources } from "../../src/main/frontend-scan";

describe("scanFrontendSources", () => {
  it("creates mains for createExt and records rejectExt", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-scan-"));
    const fe = join(root, "fe");
    const docs = join(root, "docs");
    mkdirSync(join(fe, "src"), { recursive: true });
    mkdirSync(docs);
    writeFileSync(join(fe, "src/Home.tsx"), "export const Home = () => null;\n");
    writeFileSync(join(fe, "src/App.css"), "body{}\n");
    writeFileSync(join(fe, "src/extra.mjs"), "export {}\n");
    const result = scanFrontendSources({
      frontendRoot: fe,
      docsRoot: docs,
      createExt: DEFAULT_CREATE_EXT,
      rejectExt: DEFAULT_REJECT_EXT,
      ignore: [],
      rejectedMains: [],
    });
    expect(existsSync(join(docs, "src/Home.md"))).toBe(true);
    expect(existsSync(join(docs, "src/extra.md"))).toBe(false);
    expect(result.rejectedMains).toEqual(["src/App.css"]);
    expect(result.created).toEqual(["src/Home.tsx"]);
  });

  it("does not recreate rejected createExt files", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-scan-"));
    const fe = join(root, "fe");
    const docs = join(root, "docs");
    mkdirSync(join(fe, "src"), { recursive: true });
    mkdirSync(docs);
    writeFileSync(join(fe, "src/Home.tsx"), "export const Home = () => null;\n");
    const result = scanFrontendSources({
      frontendRoot: fe,
      docsRoot: docs,
      createExt: DEFAULT_CREATE_EXT,
      rejectExt: DEFAULT_REJECT_EXT,
      ignore: [],
      rejectedMains: ["src/Home.tsx"],
    });
    expect(existsSync(join(docs, "src/Home.md"))).toBe(false);
    expect(result.created).toEqual([]);
  });

  it("returns created rel paths for written mirror files", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-scan-"));
    const fe = join(root, "fe");
    const docs = join(root, "docs");
    mkdirSync(join(fe, "src"), { recursive: true });
    mkdirSync(join(docs, "src"), { recursive: true });
    writeFileSync(join(fe, "src/Home.tsx"), "export const Home = () => null;\n");
    writeFileSync(join(docs, "src/Home.md"), "---\nsource: src/Other.tsx\n---\n");
    const result = scanFrontendSources({
      frontendRoot: fe,
      docsRoot: docs,
      createExt: DEFAULT_CREATE_EXT,
      rejectExt: DEFAULT_REJECT_EXT,
      ignore: [],
      rejectedMains: [],
    });
    expect(result.created).toEqual(["src/Home.tsx"]);
    expect(result.createdRels).toEqual(["src/Home.tsx.md"]);
    expect(existsSync(join(docs, result.createdRels[0]!))).toBe(true);
    expect(existsSync(join(docs, "src/Home.md"))).toBe(true);
  });
});
