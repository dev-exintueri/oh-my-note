function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function normalizePathname(pathname: string): string {
  return pathname === "" ? "/" : pathname;
}

export function isRendererEntryUrl(url: string, entryUrl: string): boolean {
  const next = parseUrl(url);
  const entry = parseUrl(entryUrl);
  if (!next || !entry) return url === entryUrl;
  return (
    next.protocol === entry.protocol &&
    next.host === entry.host &&
    normalizePathname(next.pathname) === normalizePathname(entry.pathname)
  );
}

export function shouldOpenExternally(url: string, entryUrl: string): boolean {
  if (isRendererEntryUrl(url, entryUrl)) return false;
  const next = parseUrl(url);
  return next !== null && (next.protocol === "http:" || next.protocol === "https:");
}
