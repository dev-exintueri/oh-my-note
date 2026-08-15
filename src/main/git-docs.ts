import simpleGit from "simple-git";

function rethrow(err: unknown): never {
  throw new Error(err instanceof Error ? err.message : String(err));
}

export async function docsStatus(root: string): Promise<{ porcelain: string; branch: string | null }> {
  try {
    const git = simpleGit(root);
    const porcelain = await git.raw(["status", "--porcelain"]);
    let branch: string | null = null;
    try {
      const name = (await git.raw(["rev-parse", "--abbrev-ref", "HEAD"])).trim();
      branch = name.length > 0 ? name : null;
    } catch {
      branch = null;
    }
    return { porcelain, branch };
  } catch (err) {
    rethrow(err);
  }
}

export async function docsCommit(root: string, message: string): Promise<void> {
  try {
    const git = simpleGit(root);
    await git.add(".");
    await git.commit(message);
  } catch (err) {
    rethrow(err);
  }
}

export async function docsPull(root: string): Promise<void> {
  try {
    await simpleGit(root).pull("origin", "HEAD");
  } catch (err) {
    rethrow(err);
  }
}

export async function docsPush(root: string): Promise<void> {
  try {
    await simpleGit(root).push(["-u", "origin", "HEAD"]);
  } catch (err) {
    rethrow(err);
  }
}

export async function docsAddRemote(root: string, url: string): Promise<void> {
  try {
    await simpleGit(root).addRemote("origin", url);
  } catch (err) {
    rethrow(err);
  }
}
