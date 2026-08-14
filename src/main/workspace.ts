import { readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import type { LocalSettings, SharedSettings } from "../shared/types";
import {
  DEFAULT_LOCAL,
  readLocal,
  readShared,
  sharedSettingsExists,
  writeConfigGitignore,
  writeLocal,
  writeShared,
} from "./config-io";

export {
  CONFIG_GITIGNORE,
  readLocal,
  readShared,
  writeLocal,
  writeShared,
} from "./config-io";

export function createWorkspace(root: string, shared: SharedSettings): void {
  const entries = readdirSync(root);
  if (entries.length > 0) {
    throw new Error("Directory must be empty");
  }
  execFileSync("git", ["init", root]);
  writeShared(root, shared);
  writeLocal(root, { ...DEFAULT_LOCAL });
  writeConfigGitignore(root);
}

export function openWorkspace(root: string): {
  shared: SharedSettings;
  local: LocalSettings;
} {
  if (!sharedSettingsExists(root)) {
    throw new Error("SETTINGS_MISSING");
  }
  const shared = readShared(root);
  let local = readLocal(root);
  if (local === null) {
    local = { ...DEFAULT_LOCAL };
    writeLocal(root, local);
  }
  return { shared, local };
}
