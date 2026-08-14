const FM = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

export function renderMainDocTemplate(sourceRel: string): string {
  const base = sourceRel.split("/").pop() ?? sourceRel;
  return `---\nsource: ${sourceRel}\n---\n# ${base}\n`;
}

export function readSourceFrontmatter(markdown: string): string | null {
  const m = markdown.match(FM);
  if (!m) return null;
  const line = m[1].split(/\r?\n/).find((l) => l.startsWith("source:"));
  if (!line) return null;
  return line.slice("source:".length).trim() || null;
}

export function ensureSourceFrontmatter(markdown: string, sourceRel: string): string {
  if (readSourceFrontmatter(markdown) === sourceRel) return markdown;
  const m = markdown.match(FM);
  if (!m) return `---\nsource: ${sourceRel}\n---\n${markdown}`;
  const body = markdown.slice(m[0].length);
  const lines = m[1].split(/\r?\n/).filter((l) => !l.startsWith("source:"));
  lines.unshift(`source: ${sourceRel}`);
  return `---\n${lines.join("\n")}\n---\n${body}`;
}
