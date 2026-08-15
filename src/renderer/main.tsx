import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { Recents } from "../shared/recents";
import type { ThemePref } from "../shared/theme";
import type { DocCard, LocalSettings, SharedSettings } from "../shared/types";
import { App } from "./App";
import "./styles.css";

declare global {
  interface Window {
    api: {
      platform: NodeJS.Platform;
      workspace: {
        new: (payload: {
          githubUrl: string;
          startCommand: string;
          origin: string;
          frontendPath: string;
          root?: string;
          ignore?: string[];
          createExt?: string[];
          rejectExt?: string[];
        }) => Promise<unknown>;
        open: () => Promise<unknown>;
        state: () => Promise<unknown>;
        pickNew: () => Promise<{ ok: true; root: string } | { ok: false; cancelled?: true; error?: string }>;
        pickDir: () => Promise<{ ok: true; root: string } | { ok: false; cancelled?: true }>;
      };
      settings: {
        get: () => Promise<{
          root: string | null;
          shared: SharedSettings | null;
          local: LocalSettings | null;
          theme: ThemePref;
        }>;
        save: (patch: {
          shared?: Partial<SharedSettings["frontend"]>;
          local?: Partial<Pick<LocalSettings, "frontendPath" | "githubToken" | "ui">>;
        }) => Promise<{ ok: true } | { ok: false; error: string }>;
      };
      prefs: {
        get: () => Promise<{ theme: ThemePref }>;
        set: (theme: ThemePref) => Promise<{ ok: true; theme: ThemePref }>;
      };
      server: {
        start: () => Promise<unknown>;
        stop: () => Promise<unknown>;
        logs: () => Promise<unknown>;
      };
      page: {
        add: (id?: string) => Promise<unknown>;
        close: (id: string) => Promise<unknown>;
        activate: (id: string) => Promise<unknown>;
        setPath: (id: string, path: string) => Promise<{ path: string }>;
      };
      browser: {
        setBounds: (bounds: { x: number; y: number; width: number; height: number }) => void;
      };
      frontend: {
        tree: () => Promise<string[]>;
      };
      docs: {
        read: (relPath: string) => Promise<unknown>;
        write: (relPath: string, content: string) => Promise<unknown>;
        apply: (relPath: string, content: string) => Promise<{ pageId: string | null; cards: DocCard[] }>;
        create: (relPath: string, content: string) => Promise<unknown>;
        open: (pageId: string, relPath: string) => Promise<unknown>;
        tree: () => Promise<{ relPath: string; source: string | null }[]>;
        search: (query: string) => Promise<{ relPath: string; line: number; snippet: string }[]>;
      };
      recents: {
        list: () => Promise<Recents>;
        add: (kind: "doc" | "page", value: string) => Promise<Recents>;
      };
      mains: {
        respond: (payload: { accept: boolean; pageId?: string }) => Promise<unknown>;
      };
      rejected: {
        list: () => Promise<unknown>;
        remove: (sourceRel: string) => Promise<unknown>;
        create: (sourceRel: string) => Promise<unknown>;
      };
      gitDocs: {
        status: () => Promise<unknown>;
        commit: (message: string) => Promise<unknown>;
        pull: () => Promise<unknown>;
        push: () => Promise<unknown>;
        addRemote: (url: string) => Promise<unknown>;
      };
      on(channel: string, listener: (...args: unknown[]) => void): () => void;
    };
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
