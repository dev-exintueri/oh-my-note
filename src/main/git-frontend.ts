import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import simpleGit from "simple-git";
import { sameGitHubRepo } from "../shared/github-url";

export type VerifyFrontendResult =
  | { ok: true }
  | {
      ok: false;
      expected: string;
      actual: string | null;
      reason: "not-git" | "mismatch" | "empty";
    };

/** Rewrite https GitHub URLs to include an access token for authenticated clone. */
export function rewriteGitHubUrlWithToken(url: string, token: string): string {
  const match = url.match(/^https:\/\/(?:[^@]+@)?github\.com\/(.+)$/i);
  if (!match) return url;
  return `https://x-access-token:${token}@github.com/${match[1]}`;
}

/** Clone may use a tokenized URL; the stored origin must stay the clean githubUrl. */
export function cloneAndStoreUrls(
  githubUrl: string,
  token: string | null
): { cloneUrl: string; originUrl: string } {
  return {
    cloneUrl: token !== null ? rewriteGitHubUrlWithToken(githubUrl, token) : githubUrl,
    originUrl: githubUrl,
  };
}

export async function verifyFrontendPath(
  frontendPath: string,
  githubUrl: string
): Promise<VerifyFrontendResult> {
  if (!existsSync(frontendPath)) {
    return { ok: false, expected: githubUrl, actual: null, reason: "empty" };
  }
  let entries: string[];
  try {
    entries = readdirSync(frontendPath);
  } catch {
    return { ok: false, expected: githubUrl, actual: null, reason: "empty" };
  }
  if (entries.length === 0) {
    return { ok: false, expected: githubUrl, actual: null, reason: "empty" };
  }
  if (!existsSync(join(frontendPath, ".git"))) {
    return { ok: false, expected: githubUrl, actual: null, reason: "not-git" };
  }

  const remotes = await simpleGit(frontendPath).getRemotes(true);
  const origin = remotes.find((r) => r.name === "origin");
  const actual = origin?.refs.fetch ?? origin?.refs.push ?? null;

  if (actual === null || !sameGitHubRepo(actual, githubUrl)) {
    return { ok: false, expected: githubUrl, actual, reason: "mismatch" };
  }
  return { ok: true };
}

export async function cloneFrontend(
  dest: string,
  githubUrl: string,
  token: string | null
): Promise<void> {
  const { cloneUrl, originUrl } = cloneAndStoreUrls(githubUrl, token);
  await simpleGit().clone(cloneUrl, dest);
  if (token !== null) {
    await simpleGit(dest).remote(["set-url", "origin", originUrl]);
  }
}

export async function pullFrontend(frontendPath: string): Promise<void> {
  await simpleGit(frontendPath).pull();
}
