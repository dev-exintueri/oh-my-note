import { describe, expect, it } from "vitest";
import {
  classifySource,
  DEFAULT_CREATE_EXT,
  DEFAULT_REJECT_EXT,
  normalizeExt,
  parseExtList,
} from "../../src/shared/ext-rules";

describe("normalizeExt", () => {
  it("lowercases and adds a leading dot", () => {
    expect(normalizeExt("TS")).toBe(".ts");
    expect(normalizeExt(".Tsx")).toBe(".tsx");
  });
});

describe("parseExtList", () => {
  it("returns null for non-arrays and normalizes strings", () => {
    expect(parseExtList("ts")).toBeNull();
    expect(parseExtList(["ts", ".CSS", ""])).toEqual([".ts", ".css"]);
  });
});

describe("classifySource", () => {
  const create = DEFAULT_CREATE_EXT;
  const reject = DEFAULT_REJECT_EXT;

  it("classifies create, reject, ask, and ignore", () => {
    expect(classifySource("src/Home.tsx", create, reject, [])).toBe("create");
    expect(classifySource("src/App.css", create, reject, [])).toBe("reject");
    expect(classifySource("src/extra.mjs", create, reject, [])).toBe("ask");
    expect(classifySource("src/logo.png", create, reject, [])).toBe("ignore");
  });

  it("prefers create when an extension is in both lists", () => {
    expect(classifySource("a.css", [".css"], [".css"], [])).toBe("create");
  });

  it("ignores paths matching ignore globs", () => {
    expect(classifySource("src/Home.tsx", create, reject, ["src/**"])).toBe("ignore");
  });
});
