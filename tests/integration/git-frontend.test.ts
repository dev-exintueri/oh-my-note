import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import simpleGit from "simple-git";
import {
  cloneAndStoreUrls,
  cloneFrontend,
  pullFrontend,
  rewriteGitHubUrlWithToken,
  verifyFrontendPath,
} from "../../src/main/git-frontend";

function git(cwd: string, ...args: string[]): void {
  execFileSync("git", ["-C", cwd, ...args], { stdio: "pipe" });
}

function makeBareWithCommit(): { bare: string; work: string } {
  const root = mkdtempSync(join(tmpdir(), "omn-gf-"));
  const bare = join(root, "bare.git");
  const work = join(root, "work");
  execFileSync("git", ["init", "--bare", bare], { stdio: "pipe" });
  mkdirSync(work);
  execFileSync("git", ["init", work], { stdio: "pipe" });
  git(work, "config", "user.email", "test@example.com");
  git(work, "config", "user.name", "Test");
  writeFileSync(join(work, "README.md"), "hello\n");
  git(work, "add", "README.md");
  git(work, "commit", "-m", "init");
  git(work, "remote", "add", "origin", bare);
  git(work, "push", "-u", "origin", "HEAD:main");
  return { bare, work };
}

describe("verifyFrontendPath", () => {
  it("accepts a clone whose origin matches githubUrl (https vs ssh)", async () => {
    const { bare } = makeBareWithCommit();
    const dest = join(mkdtempSync(join(tmpdir(), "omn-gf-clone-")), "repo");
    execFileSync("git", ["clone", bare, dest], { stdio: "pipe" });
    git(dest, "remote", "set-url", "origin", "git@github.com:org/the-app.git");

    const result = await verifyFrontendPath(dest, "https://github.com/org/the-app.git");
    expect(result).toEqual({ ok: true });
  });

  it("rejects a different origin", async () => {
    const { bare } = makeBareWithCommit();
    const dest = join(mkdtempSync(join(tmpdir(), "omn-gf-clone-")), "repo");
    execFileSync("git", ["clone", bare, dest], { stdio: "pipe" });
    git(dest, "remote", "set-url", "origin", "https://github.com/org/the-app.git");

    const result = await verifyFrontendPath(dest, "https://github.com/org/other.git");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("mismatch");
      expect(result.expected).toBe("https://github.com/org/other.git");
      expect(result.actual).toBe("https://github.com/org/the-app.git");
    }
  });

  it("reports empty directory as empty", async () => {
    const emptyDir = mkdtempSync(join(tmpdir(), "omn-gf-empty-"));
    const result = await verifyFrontendPath(emptyDir, "https://github.com/org/the-app.git");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("empty");
    }
  });

  it("reports missing directory as empty", async () => {
    const missing = join(mkdtempSync(join(tmpdir(), "omn-gf-miss-")), "nope");
    const result = await verifyFrontendPath(missing, "https://github.com/org/the-app.git");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("empty");
    }
  });

  it("reports non-git directory as not-git", async () => {
    const dir = mkdtempSync(join(tmpdir(), "omn-gf-nongit-"));
    writeFileSync(join(dir, "file.txt"), "x");
    const result = await verifyFrontendPath(dir, "https://github.com/org/the-app.git");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("not-git");
    }
  });
});

describe("rewriteGitHubUrlWithToken", () => {
  it("rewrites https github URLs with x-access-token", () => {
    expect(
      rewriteGitHubUrlWithToken("https://github.com/org/the-app.git", "tok123")
    ).toBe("https://x-access-token:tok123@github.com/org/the-app.git");
  });

  it("leaves non-https or non-github URLs unchanged", () => {
    expect(rewriteGitHubUrlWithToken("git@github.com:org/the-app.git", "tok")).toBe(
      "git@github.com:org/the-app.git"
    );
    expect(rewriteGitHubUrlWithToken("/tmp/local.git", "tok")).toBe("/tmp/local.git");
  });
});

describe("cloneAndStoreUrls", () => {
  it("clones with the tokenized URL but stores the clean origin", () => {
    const githubUrl = "https://github.com/org/the-app.git";
    const { cloneUrl, originUrl } = cloneAndStoreUrls(githubUrl, "super-secret-pat");
    expect(cloneUrl).toContain("super-secret-pat");
    expect(originUrl).toBe(githubUrl);
    expect(originUrl).not.toContain("super-secret-pat");
  });
});

describe("cloneFrontend and pullFrontend", () => {
  it("does not persist a token in the stored origin after clone", async () => {
    const { bare } = makeBareWithCommit();
    const dest = join(mkdtempSync(join(tmpdir(), "omn-gf-tok-")), "repo");

    await cloneFrontend(dest, bare, "super-secret-pat");

    const remotes = await simpleGit(dest).getRemotes(true);
    const origin = remotes.find((remote) => remote.name === "origin");
    expect(origin?.refs.fetch).toBe(bare);
    expect(JSON.stringify(origin)).not.toContain("super-secret-pat");
  });

  it("clones from a local bare remote and pulls updates", async () => {
    const { bare, work } = makeBareWithCommit();
    const dest = join(mkdtempSync(join(tmpdir(), "omn-gf-dest-")), "repo");

    await cloneFrontend(dest, bare, null);

    // Point origin at a GitHub-like URL so sameGitHubRepo can verify match
    git(dest, "remote", "set-url", "origin", "https://github.com/org/the-app.git");
    expect(await verifyFrontendPath(dest, "https://github.com/org/the-app.git")).toEqual({
      ok: true,
    });

    // Push a new commit from work, restore bare remote on dest, then pull
    writeFileSync(join(work, "extra.txt"), "more\n");
    git(work, "add", "extra.txt");
    git(work, "commit", "-m", "extra");
    git(work, "push", "origin", "HEAD:main");

    git(dest, "remote", "set-url", "origin", bare);
    git(dest, "checkout", "main");
    await pullFrontend(dest);
    expect(execFileSync("git", ["-C", dest, "show", "HEAD:extra.txt"], { encoding: "utf8" })).toBe(
      "more\n"
    );
  });
});
