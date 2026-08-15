export function activeCardId(ratios: { id: string; ratio: number }[]): string | null {
  if (ratios.length === 0) return null;
  return [...ratios].sort((a, b) => b.ratio - a.ratio)[0].id;
}
