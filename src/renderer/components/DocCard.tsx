export function DocCard(props: { fileName: string }) {
  return (
    <article className="doc-card" data-testid="doc-card">
      <header data-testid="doc-card-header">{props.fileName}</header>
    </article>
  );
}
