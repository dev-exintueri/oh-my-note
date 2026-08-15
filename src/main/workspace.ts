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

const CREATE_NOISE = new Set([".DS_Store", "Thumbs.db", "desktop.ini"]);

export function directoryCreateBlockReason(root: string): string | null {
  if (sharedSettingsExists(root)) {
    return "This folder is already a workspace. Use Open Workspace.";
  }
  const entries = readdirSync(root).filter(
    (name) => !CREATE_NOISE.has(name) && !name.startsWith("._")
  );
  if (entries.length > 0) {
    return "This folder is not empty. Choose an empty folder, or use Open Workspace.";
  }
  return null;
}

export function createWorkspace(root: string, shared: SharedSettings): void {
  const blocked = directoryCreateBlockReason(root);
  if (blocked) {
    throw new Error(blocked);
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
