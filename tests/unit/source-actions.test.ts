import { describe, expect, it } from "vitest";
import { DEFAULT_CREATE_EXT, DEFAULT_REJECT_EXT } from "../../src/shared/ext-rules";
import { planSourceActions } from "../../src/shared/source-actions";

const opts = {
  createExt: DEFAULT_CREATE_EXT,
  rejectExt: DEFAULT_REJECT_EXT,
  ignore: [] as string[],
  rejectedMains: [] as string[],
  knownMains: new Set<string>(),
};

describe("planSourceActions", () => {
  it("splits create, reject, and ask", () => {
    expect(
      planSourceActions(["src/Home.tsx", "src/App.css", "src/extra.mjs"], opts)
    ).toEqual({
      create: ["src/Home.tsx"],
      reject: ["src/App.css"],
      ask: ["src/extra.mjs"],
    });
  });

  it("lets rejectedMains win over createExt", () => {
    expect(
      planSourceActions(["src/Home.tsx"], { ...opts, rejectedMains: ["src/Home.tsx"] })
    ).toEqual({ create: [], reject: [], ask: [] });
  });

  it("skips sources that already have mains", () => {
    expect(
      planSourceActions(["src/Home.tsx"], {
        ...opts,
        knownMains: new Set(["src/Home.tsx"]),
      })
    ).toEqual({ create: [], reject: [], ask: [] });
  });

  it("does not reject a rejectExt source that already has a main", () => {
    expect(
      planSourceActions(["src/App.css"], {
        ...opts,
        knownMains: new Set(["src/App.css"]),
      })
    ).toEqual({ create: [], reject: [], ask: [] });
  });
});
