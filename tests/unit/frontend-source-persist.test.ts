import { describe, expect, it } from "vitest";
import { frontendSourcePersist } from "../../src/main/frontend-scan";

describe("frontendSourcePersist", () => {
  it("writes local only when rejectedMains change and graph only when files were created", () => {
    expect(
      frontendSourcePersist({
        prevRejected: ["src/App.css"],
        nextRejected: ["src/App.css"],
        createdRels: [],
      })
    ).toEqual({ writeLocal: false, writeGraph: false });

    expect(
      frontendSourcePersist({
        prevRejected: [],
        nextRejected: ["src/App.css"],
        createdRels: [],
      })
    ).toEqual({ writeLocal: true, writeGraph: false });

    expect(
      frontendSourcePersist({
        prevRejected: ["src/App.css"],
        nextRejected: ["src/App.css"],
        createdRels: ["src/New.md"],
      })
    ).toEqual({ writeLocal: false, writeGraph: true });
  });
});
