import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  docsAddRemote,
  docsCommit,
  docsPull,
  docsPush,
  docsStatus,
} from "../../src/main/git-docs";

function git(cwd: string, ...args: string[]): void {
  execFileSync("git", ["-C", cwd, ...args], { stdio: "pipe" });
}

function gitOut(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
  });
}

/** Local-only identity for commits inside a temp test repo. */
function configureLocalIdentity(cwd: string): void {
  git(cwd, "config", "user.email", "test@example.com");
  git(cwd, "config", "user.name", "Test");
}

function makeBareAndWork(): { bare: string; work: string } {
  const root = mkdtempSync(join(tmpdir(), "omn-gd-"));
  const bare = join(root, "bare.git");
  const work = join(root, "work");
  execFileSync("git", ["init", "--bare", bare], { stdio: "pipe" });
  mkdirSync(work);
  execFileSync("git", ["init", work], { stdio: "pipe" });
  configureLocalIdentity(work);
  writeFileSync(join(work, "README.md"), "hello\n");
  git(work, "add", "README.md");
  git(work, "commit", "-m", "init");
  return { bare, work };
}

describe("docsStatus", () => {
  it("returns porcelain after an uncommitted write", async () => {
    const { work } = makeBareAndWork();
    writeFileSync(join(work, "note.md"), "draft\n");

    const status = await docsStatus(work);
    expect(status.porcelain).toContain("note.md");
    expect(status.branch === null || status.branch.length > 0).toBe(true);
    expect(status.porcelain.trim().length).toBeGreaterThan(0);
  });
});

describe("docsAddRemote", () => {
  it("adds origin remote", async () => {
    const { bare, work } = makeBareAndWork();

    await docsAddRemote(work, bare);

    const remotes = gitOut(work, "remote", "-v");
    expect(remotes).toContain("origin");
    expect(remotes).toContain(bare);
  });
});

describe("docsCommit, docsPush, docsPull", () => {
  it("commits, pushes to bare remote, and second clone pulls the file", async () => {
    const { bare, work } = makeBareAndWork();
    await docsAddRemote(work, bare);

    writeFileSync(join(work, "doc.md"), "content from work\n");
    await docsCommit(work, "add doc");
    await docsPush(work);

    const cloneDir = join(mkdtempSync(join(tmpdir(), "omn-gd-clone-")), "repo");
    execFileSync("git", ["clone", bare, cloneDir], { stdio: "pipe" });
    configureLocalIdentity(cloneDir);

    // Second clone starts with the pushed commit
    expect(readFileSync(join(cloneDir, "doc.md"), "utf8")).toBe("content from work\n");

    // Push another commit from work, then pull into clone
    writeFileSync(join(work, "doc.md"), "updated\n");
    await docsCommit(work, "update doc");
    await docsPush(work);

    await docsPull(cloneDir);
    expect(readFileSync(join(cloneDir, "doc.md"), "utf8")).toBe("updated\n");
  });

  it("pulls on the locally initialized worktree after push (no prior upstream)", async () => {
    const { bare, work } = makeBareAndWork();
    await docsAddRemote(work, bare);

    writeFileSync(join(work, "doc.md"), "from work\n");
    await docsCommit(work, "add doc");
    await docsPush(work);

    // Another peer updates the bare remote
    const peer = join(mkdtempSync(join(tmpdir(), "omn-gd-peer-")), "repo");
    execFileSync("git", ["clone", bare, peer], { stdio: "pipe" });
    configureLocalIdentity(peer);
    writeFileSync(join(peer, "doc.md"), "from peer\n");
    git(peer, "add", "doc.md");
    git(peer, "commit", "-m", "peer update");
    git(peer, "push", "origin", "HEAD");

    // Non-clone worktree must pull without relying on clone-established upstream
    await docsPull(work);
    expect(readFileSync(join(work, "doc.md"), "utf8")).toBe("from peer\n");
  });
});

describe("error handling", () => {
  it("rethrows Error with underlying err.message", async () => {
    const missing = join(mkdtempSync(join(tmpdir(), "omn-gd-err-")), "not-a-repo");

    await expect(docsStatus(missing)).rejects.toThrow(Error);
    await expect(docsStatus(missing)).rejects.toThrow(
      /not a git repository|does not exist|ENOENT|fatal/i
    );
  });
});
