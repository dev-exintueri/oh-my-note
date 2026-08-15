export function BrowserPane(props: {
  path: string;
  onPathChange: (path: string) => void;
}) {
  return (
    <section className="browser-pane">
      <input
        className="path-input"
        data-testid="path-input"
        value={props.path}
        onChange={(event) => props.onPathChange(event.target.value)}
      />
      <div className="browser-placeholder" data-testid="browser-placeholder" />
    </section>
  );
}
