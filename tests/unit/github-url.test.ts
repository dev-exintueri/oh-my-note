import { describe, expect, it } from "vitest";
import { normalizeGitHubRepo, sameGitHubRepo } from "../../src/shared/github-url";

describe("normalizeGitHubRepo", () => {
  it("parses https, ssh, and git@ forms to the same host/owner/repo", () => {
    const a = normalizeGitHubRepo("https://github.com/org/the-app.git");
    const b = normalizeGitHubRepo("git@github.com:org/the-app.git");
    const c = normalizeGitHubRepo("ssh://git@github.com/org/the-app");
    expect(a).toEqual({ host: "github.com", owner: "org", repo: "the-app" });
    expect(b).toEqual(a);
    expect(c).toEqual(a);
  });

  it("returns null for non-github-like strings", () => {
    expect(normalizeGitHubRepo("not a url")).toBeNull();
  });
});

describe("sameGitHubRepo", () => {
  it("treats https and ssh of the same repo as equal", () => {
    expect(
      sameGitHubRepo(
        "https://github.com/org/the-app.git",
        "git@github.com:org/the-app.git"
      )
    ).toBe(true);
  });

  it("returns false for different owner or repo", () => {
    expect(
      sameGitHubRepo(
        "https://github.com/org/the-app.git",
        "https://github.com/org/other.git"
      )
    ).toBe(false);
  });
});
