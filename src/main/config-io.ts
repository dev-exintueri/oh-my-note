import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_CREATE_EXT, DEFAULT_REJECT_EXT, parseExtList } from "../shared/ext-rules";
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

function invalid(): never {
  throw new Error("SETTINGS_INVALID");
}

function parseJsonFile(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    if (err instanceof SyntaxError) invalid();
    throw err;
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function parseSharedSettings(raw: unknown): SharedSettings {
  const root = asRecord(raw);
  const frontend = root ? asRecord(root.frontend) : null;
  if (!frontend) invalid();
  if (typeof frontend.githubUrl !== "string") invalid();
  const ignore = Array.isArray(frontend.ignore)
    ? frontend.ignore.filter((item): item is string => typeof item === "string")
    : [];
  return {
    frontend: {
      githubUrl: frontend.githubUrl,
      startCommand: typeof frontend.startCommand === "string" ? frontend.startCommand : "",
      origin: typeof frontend.origin === "string" ? frontend.origin : "",
      ignore,
      createExt: parseExtList(frontend.createExt) ?? DEFAULT_CREATE_EXT,
      rejectExt: parseExtList(frontend.rejectExt) ?? DEFAULT_REJECT_EXT,
    },
  };
}

export function applyLocalFrontendPathPatch(
  current: string,
  patch: string | undefined
): { ok: true; frontendPath: string; changed: boolean } | { ok: false; error: "empty" } {
  if (typeof patch !== "string") {
    return { ok: true, frontendPath: current, changed: false };
  }
  if (patch.length === 0) {
    if (current.length === 0) {
      return { ok: true, frontendPath: current, changed: false };
    }
    return { ok: false, error: "empty" };
  }
  return { ok: true, frontendPath: patch, changed: patch !== current };
}

export function mergeSharedSettingsPatch(
  current: SharedSettings,
  patch: Partial<SharedSettings["frontend"]>
): SharedSettings {
  const ignore = Array.isArray(patch.ignore)
    ? patch.ignore.filter((item): item is string => typeof item === "string")
    : current.frontend.ignore;
  return {
    frontend: {
      githubUrl: isNonEmptyString(patch.githubUrl) ? patch.githubUrl : current.frontend.githubUrl,
      startCommand: typeof patch.startCommand === "string" ? patch.startCommand : current.frontend.startCommand,
      origin: typeof patch.origin === "string" ? patch.origin : current.frontend.origin,
      ignore,
      createExt: Array.isArray(patch.createExt) ? (parseExtList(patch.createExt) ?? current.frontend.createExt) : current.frontend.createExt,
      rejectExt: Array.isArray(patch.rejectExt) ? (parseExtList(patch.rejectExt) ?? current.frontend.rejectExt) : current.frontend.rejectExt,
    },
  };
}

export function parseLocalSettings(raw: unknown): LocalSettings {
  const rec = asRecord(raw);
  if (!rec) invalid();
  return {
    frontendPath: typeof rec.frontendPath === "string" ? rec.frontendPath : DEFAULT_LOCAL.frontendPath,
    githubToken: typeof rec.githubToken === "string" ? rec.githubToken : null,
    rejectedMains: Array.isArray(rec.rejectedMains)
      ? rec.rejectedMains.filter((item): item is string => typeof item === "string")
      : [],
    ui: asRecord(rec.ui) ?? {},
  };
}

export function readShared(root: string): SharedSettings {
  return parseSharedSettings(parseJsonFile(sharedPath(root)));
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
  return parseLocalSettings(parseJsonFile(path));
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
