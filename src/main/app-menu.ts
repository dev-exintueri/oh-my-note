import { Menu, type BrowserWindow } from "electron";
import type { ThemePref } from "../shared/theme";

export function sendMenu(
  window: BrowserWindow | null,
  payload: { action: "new" | "open" | "settings" | "guide" | "theme"; theme?: ThemePref }
): void {
  window?.webContents.send("events:menu-command", payload);
}

export function buildAppMenu(window: BrowserWindow | null): Menu {
  const isMac = process.platform === "darwin";
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac
      ? [{
          role: "appMenu" as const,
          submenu: [
            { role: "about" as const },
            { type: "separator" as const },
            {
              label: "Settings…",
              accelerator: "CmdOrCtrl+,",
              click: () => sendMenu(window, { action: "settings" }),
            },
            { type: "separator" as const },
            { role: "hide" as const },
            { role: "quit" as const },
          ],
        }]
      : []),
    {
      label: "File",
      submenu: [
        { label: "New Workspace", click: () => sendMenu(window, { action: "new" }) },
        {
          label: "Open Workspace",
          accelerator: "CmdOrCtrl+O",
          click: () => sendMenu(window, { action: "open" }),
        },
        ...(!isMac
          ? [
              { type: "separator" as const },
              {
                label: "Settings",
                accelerator: "CmdOrCtrl+,",
                click: () => sendMenu(window, { action: "settings" }),
              },
            ]
          : []),
      ],
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        {
          label: "Command Palette",
          accelerator: "CmdOrCtrl+Shift+P",
          click: () => sendMenu(window, { action: "guide" }),
        },
        {
          label: "Go to File",
          accelerator: "CmdOrCtrl+P",
          click: () => sendMenu(window, { action: "guide" }),
        },
        { type: "separator" },
        {
          label: "Appearance",
          submenu: [
            { label: "Dark Modern", click: () => sendMenu(window, { action: "theme", theme: "dark" }) },
            { label: "Light+", click: () => sendMenu(window, { action: "theme", theme: "light" }) },
            { label: "System", click: () => sendMenu(window, { action: "theme", theme: "system" }) },
          ],
        },
      ],
    },
    { role: "windowMenu" },
  ];
  return Menu.buildFromTemplate(template);
}
