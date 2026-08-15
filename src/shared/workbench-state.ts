import type { GuideCommand } from "./quick-guide";

export type SettingsMode = "welcome" | "create" | "edit" | "workbench";

export function settingsMode(input: {
  hasWorkspace: boolean;
  pendingRoot: string | null;
  settingsOpen: boolean;
}): SettingsMode {
  if (input.pendingRoot) {
    return "create";
  }
  if (!input.hasWorkspace) {
    return "welcome";
  }
  return input.settingsOpen ? "edit" : "workbench";
}

export function startEnabled(input: {
  hasWorkspace: boolean;
  startCommand: string;
  origin: string;
}): boolean {
  return input.hasWorkspace && input.startCommand.length > 0 && input.origin.length > 0;
}

const GUIDE_COMMANDS: GuideCommand[] = [
  { id: "new-workspace", label: "New Workspace" },
  { id: "open-workspace", label: "Open Workspace" },
  { id: "settings", label: "Settings" },
  { id: "back-to-workbench", label: "Back to Workbench" },
  { id: "start-server", label: "Start Server" },
  { id: "stop-server", label: "Stop Server" },
  { id: "show-files", label: "Show Files" },
  { id: "show-git", label: "Show Git" },
  { id: "show-rejected", label: "Show Rejected" },
  { id: "show-logs", label: "Show Logs" },
  { id: "toggle-sidebar", label: "Toggle Sidebar" },
  { id: "theme-dark", label: "Theme: Dark Modern" },
  { id: "theme-light", label: "Theme: Light+" },
  { id: "theme-system", label: "Theme: System" },
];

const NEEDS_WORKSPACE = new Set([
  "back-to-workbench",
  "start-server",
  "stop-server",
  "show-files",
  "show-git",
  "show-rejected",
  "show-logs",
  "toggle-sidebar",
]);

export function visibleGuideCommands(input: {
  hasWorkspace: boolean;
  settingsOpen: boolean;
  serverRunning: boolean;
  pendingRoot?: string | null;
  startCommand?: string;
  origin?: string;
}): GuideCommand[] {
  return GUIDE_COMMANDS.filter((command) => {
    if (!input.hasWorkspace && NEEDS_WORKSPACE.has(command.id)) return false;
    if (command.id === "back-to-workbench" && !input.settingsOpen && !input.pendingRoot) return false;
    if (command.id === "start-server" && input.serverRunning) return false;
    if (
      command.id === "start-server" &&
      !startEnabled({
        hasWorkspace: input.hasWorkspace,
        startCommand: input.startCommand ?? "",
        origin: input.origin ?? "",
      })
    ) {
      return false;
    }
    if (command.id === "stop-server" && !input.serverRunning) return false;
    return true;
  });
}
