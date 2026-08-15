import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { searchMarkdown } from "../../src/main/docs-search";
import { listVaultMarkdown } from "../../src/main/vault-md";

function vault(): string {
  const root = mkdtempSync(join(tmpdir(), "omn-search-"));
  mkdirSync(join(root, "src"), { recursive: true });
  mkdirSync(join(root, ".git"), { recursive: true });
  mkdirSync(join(root, ".config"), { recursive: true });
  writeFileSync(join(root, "src", "Home.md"), "# Home\nlogin AUTH flow\n");
  writeFileSync(join(root, ".git", "secret.md"), "auth hidden");
  writeFileSync(join(root, ".config", "notes.md"), "auth config");
  writeFileSync(join(root, "skip.bin"), "auth");
  return root;
}

describe("listVaultMarkdown", () => {
  it("lists md files and skips .git and .config", () => {
    const root = vault();
    expect(listVaultMarkdown(root)).toEqual(["src/Home.md"]);
  });
});

describe("searchMarkdown", () => {
  it("returns the first case-insensitive line hit and ignores skipped dirs", () => {
    const root = vault();
    expect(searchMarkdown(root, "")).toEqual([]);
    expect(searchMarkdown(root, "auth")).toEqual([
      { relPath: "src/Home.md", line: 2, snippet: "login AUTH flow" },
    ]);
  });
});
