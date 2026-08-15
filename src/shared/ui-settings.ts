import { parseRecents, type Recents } from "./recents";
import { isThemePref, type ThemePref } from "./theme";

export function parseUiSettings(ui: Record<string, unknown>): {
  theme?: ThemePref;
  recents: Recents;
  extra: Record<string, unknown>;
} {
  const extra = { ...ui };
  delete extra.theme;
  delete extra.recents;
  return {
    theme: isThemePref(ui.theme) ? ui.theme : undefined,
    recents: parseRecents(ui.recents),
    extra,
  };
}

export function writeUiSettings(
  current: Record<string, unknown>,
  patch: { theme?: ThemePref; recents?: Recents }
): Record<string, unknown> {
  const next = { ...current };
  if (patch.theme !== undefined) next.theme = patch.theme;
  if (patch.recents !== undefined) next.recents = patch.recents;
  return next;
}
