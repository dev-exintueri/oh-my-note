export function WorkspaceRail() {
  return (
    <aside className="workspace-rail">
      <button type="button" data-testid="rail-files">
        Files
      </button>
      <button type="button" data-testid="rail-git">
        Git
      </button>
      <button type="button" data-testid="rail-rejected">
        Rejected
      </button>
      <button type="button" data-testid="rail-logs">
        Logs
      </button>
    </aside>
  );
}
