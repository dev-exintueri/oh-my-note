export type ViewBounds = { x: number; y: number; width: number; height: number };

export function browserViewBounds(
  rect: { x: number; y: number; width: number; height: number } | null,
  overlayOpen: boolean
): ViewBounds {
  if (overlayOpen || rect == null) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  return {
    x: Math.round(rect.x),
    y: Math.round(rect.y),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
  };
}
