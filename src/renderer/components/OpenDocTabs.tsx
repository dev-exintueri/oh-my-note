function fileName(relPath: string): string {
  return relPath.split("/").pop() ?? relPath;
}

export function OpenDocTabs(props: {
  files: string[];
  activeId: string | null;
  onSelect: (relPath: string) => void;
}) {
  return (
    <nav className="open-doc-tabs">
      {props.files.map((relPath) => (
        <button
          key={relPath}
          type="button"
          data-testid="open-doc-tab"
          data-active={props.activeId === relPath ? "true" : undefined}
          title={relPath}
          onClick={() => props.onSelect(relPath)}
        >
          {fileName(relPath)}
        </button>
      ))}
    </nav>
  );
}
