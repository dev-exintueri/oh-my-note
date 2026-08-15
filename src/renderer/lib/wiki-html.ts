import MarkdownIt, { type MarkdownIt as MarkdownItInstance, type StateInline, type Token } from "markdown-it";
import { resolveWikiTarget } from "../../shared/wiki";

const WIKI_RE = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/;

function wikiPlugin(md: MarkdownItInstance, files: string[]): void {
  md.inline.ruler.before("link", "wiki_link", (state: StateInline): boolean => {
    if (state.src.charCodeAt(state.pos) !== 0x5b /* [ */) return false;
    const slice = state.src.slice(state.pos, state.posMax);
    const m = slice.match(WIKI_RE);
    if (!m || m.index !== 0) return false;

    const target = m[1].trim();
    const alias = m[2]?.trim() ?? null;
    const broken = resolveWikiTarget(target, files).kind === "broken";
    const label = alias ?? target;

    const token = state.push("wiki_link", "a", 0);
    token.attrs = [
      ["data-testid", "wiki-link"],
      ["data-target", target],
      ["class", broken ? "wiki-broken" : "wiki-link"],
      ["href", "#"],
    ];
    token.content = label;
    token.markup = m[0];

    state.pos += m[0].length;
    return true;
  });

  md.renderer.rules.wiki_link = (tokens: Token[], idx: number) => {
    const token = tokens[idx];
    const attrs = (token.attrs ?? [])
      .map(([name, value]) => `${name}="${md.utils.escapeHtml(String(value))}"`)
      .join(" ");
    return `<a ${attrs}>${md.utils.escapeHtml(token.content)}</a>`;
  };
}

export function wikiToHtml(markdown: string, files: string[]): string {
  const md = new MarkdownIt({ html: false, linkify: true, breaks: false });
  md.use((instance) => wikiPlugin(instance, files));
  return md.render(markdown);
}
