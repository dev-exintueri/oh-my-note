import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isThemePref, type ThemePref } from "../shared/theme";

export function readPrefs(userDataDir: string): { theme: ThemePref } {
  const path = join(userDataDir, "preferences.json");
  if (!existsSync(path)) return { theme: "dark" };
  try {
    const raw = JSON.parse(readFileSync(path, "utf8")) as unknown;
    if (raw !== null && typeof raw === "object" && isThemePref((raw as { theme?: unknown }).theme)) {
      return { theme: (raw as { theme: ThemePref }).theme };
    }
  } catch {
    // junk file
  }
  return { theme: "dark" };
}

export function writePrefs(userDataDir: string, prefs: { theme: ThemePref }): void {
  mkdirSync(userDataDir, { recursive: true });
  writeFileSync(join(userDataDir, "preferences.json"), JSON.stringify(prefs, null, 2) + "\n", "utf8");
}
