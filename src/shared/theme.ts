export type ThemePref = "dark" | "light" | "system";
export type ThemeResolved = "dark" | "light";

export function isThemePref(value: unknown): value is ThemePref {
  return value === "dark" || value === "light" || value === "system";
}

export function resolveTheme(pref: ThemePref, systemPrefersDark: boolean): ThemeResolved {
  if (pref === "system") return systemPrefersDark ? "dark" : "light";
  return pref;
}
