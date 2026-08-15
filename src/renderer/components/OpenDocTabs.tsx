function fileName(relPath: string): string {
  return relPath.split("/").pop() ?? relPath;
}

export function OpenDocTabs(props: { files: string[] }) {
  return (
    <nav className="open-doc-tabs">
      {props.files.map((relPath) => (
        <button key={relPath} type="button" data-testid="open-doc-tab">
          {fileName(relPath)}
        </button>
      ))}
    </nav>
  );
}
