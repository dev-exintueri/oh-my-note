import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LocalSettings, SharedSettings } from "../shared/types";

export const CONFIG_GITIGNORE = "settings.local.json\n*.local.json\n";

const CONFIG_DIR = ".config";
const SHARED_FILE = "settings.json";
const LOCAL_FILE = "settings.local.json";

export const DEFAULT_LOCAL: LocalSettings = {
  frontendPath: "",
  githubToken: null,
  rejectedMains: [],
  ui: {},
};

function configDir(root: string): string {
  return join(root, CONFIG_DIR);
}

function sharedPath(root: string): string {
  return join(configDir(root), SHARED_FILE);
}

function localPath(root: string): string {
  return join(configDir(root), LOCAL_FILE);
}

function ensureConfigDir(root: string): void {
  mkdirSync(configDir(root), { recursive: true });
}

export function readShared(root: string): SharedSettings {
  const raw = JSON.parse(readFileSync(sharedPath(root), "utf8")) as SharedSettings;
  if (!raw.frontend.ignore) {
    raw.frontend.ignore = [];
  }
  return raw;
}

export function writeShared(root: string, s: SharedSettings): void {
  ensureConfigDir(root);
  writeFileSync(sharedPath(root), JSON.stringify(s, null, 2) + "\n", "utf8");
}

export function readLocal(root: string): LocalSettings | null {
  const path = localPath(root);
  if (!existsSync(path)) {
    return null;
  }
  return JSON.parse(readFileSync(path, "utf8")) as LocalSettings;
}

export function writeLocal(root: string, s: LocalSettings): void {
  ensureConfigDir(root);
  writeFileSync(localPath(root), JSON.stringify(s, null, 2) + "\n", "utf8");
}

export function writeConfigGitignore(root: string): void {
  ensureConfigDir(root);
  writeFileSync(join(configDir(root), ".gitignore"), CONFIG_GITIGNORE, "utf8");
}

export function sharedSettingsExists(root: string): boolean {
  return existsSync(sharedPath(root));
}
