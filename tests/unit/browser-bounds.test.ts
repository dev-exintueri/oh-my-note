import { describe, expect, it } from "vitest";
import { browserViewBounds } from "../../src/shared/browser-bounds";

describe("browserViewBounds", () => {
  it("hides the native view while an overlay is open", () => {
    expect(
      browserViewBounds({ x: 80, y: 40, width: 640, height: 480 }, true)
    ).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });

  it("hides the native view when the host is gone", () => {
    expect(browserViewBounds(null, false)).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });

  it("rounds the host rectangle when the view should show", () => {
    expect(
      browserViewBounds({ x: 10.4, y: 20.6, width: 300.2, height: 400.8 }, false)
    ).toEqual({ x: 10, y: 21, width: 300, height: 401 });
  });
});
