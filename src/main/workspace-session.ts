export function attachWorkspaceSession(args: {
  server: { stop: () => void };
  watcher: { close: () => void; watch: (docsRoot: string, frontendRoot: string) => void };
  root: string;
  frontendPath: string;
}): void {
  args.server.stop();
  args.watcher.close();
  if (args.frontendPath) {
    args.watcher.watch(args.root, args.frontendPath);
  }
}

export function reattachWatcherIfPathChanged(args: {
  watcher: { close: () => void; watch: (docsRoot: string, frontendRoot: string) => void };
  root: string;
  previousFrontendPath: string;
  nextFrontendPath: string;
}): void {
  if (args.previousFrontendPath === args.nextFrontendPath) return;
  if (!args.nextFrontendPath) return;
  args.watcher.close();
  args.watcher.watch(args.root, args.nextFrontendPath);
}

/** Full frontend scan only on first persist or a real path change (spec §4.1). */
export function shouldScanFrontendOnPathPersist(
  previousFrontendPath: string,
  nextFrontendPath: string
): boolean {
  return previousFrontendPath !== nextFrontendPath && nextFrontendPath.length > 0;
}
