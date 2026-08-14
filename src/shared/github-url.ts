export type GitHubRepoId = { host: string; owner: string; repo: string };

export function normalizeGitHubRepo(url: string): GitHubRepoId | null {
  const trimmed = url.trim();
  const ssh = trimmed.match(/^git@([^:]+):([^/]+)\/(.+?)(?:\.git)?$/);
  if (ssh) {
    return { host: ssh[1].toLowerCase(), owner: ssh[2], repo: ssh[3] };
  }
  try {
    const withScheme = trimmed.startsWith("ssh://") || trimmed.startsWith("http")
      ? trimmed
      : `https://${trimmed}`;
    const u = new URL(withScheme);
    const parts = u.pathname.replace(/^\/+/, "").replace(/\.git$/, "").split("/");
    if (parts.length < 2 || !parts[0] || !parts[1]) return null;
    return { host: u.hostname.toLowerCase(), owner: parts[0], repo: parts[1] };
  } catch {
    return null;
  }
}

export function sameGitHubRepo(a: string, b: string): boolean {
  const na = normalizeGitHubRepo(a);
  const nb = normalizeGitHubRepo(b);
  if (!na || !nb) return false;
  return na.host === nb.host && na.owner === nb.owner && na.repo === nb.repo;
}
