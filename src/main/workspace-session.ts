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
