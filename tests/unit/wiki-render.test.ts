import { describe, expect, it } from "vitest";
import { wikiToHtml } from "../../src/renderer/lib/wiki-html";

describe("wikiToHtml", () => {
  it("marks broken links", () => {
    const html = wikiToHtml("[[Missing]]", []);
    expect(html).toContain("wiki-broken");
  });

  it("marks resolved links", () => {
    const html = wikiToHtml("[[Home]]", ["src/Home.md"]);
    expect(html).toContain("wiki-link");
    expect(html).not.toContain("wiki-broken");
  });
});
