import { DocCard } from "./DocCard";

function fileName(relPath: string): string {
  return relPath.split("/").pop() ?? relPath;
}

export function DocCardStack(props: { files: string[] }) {
  return (
    <section className="doc-stack">
      {props.files.map((relPath) => (
        <DocCard key={relPath} fileName={fileName(relPath)} />
      ))}
    </section>
  );
}
