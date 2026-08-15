import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

declare global {
  interface Window {
    api: {
      workspace: {
        new: (payload: {
          githubUrl: string;
          startCommand: string;
          origin: string;
          frontendPath: string;
        }) => Promise<unknown>;
        open: () => Promise<unknown>;
        state: () => Promise<unknown>;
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
        setPath: (id: string, path: string) => Promise<unknown>;
      };
      browser: {
        setBounds: (bounds: { x: number; y: number; width: number; height: number }) => void;
      };
      docs: {
        read: (relPath: string) => Promise<unknown>;
        write: (relPath: string, content: string) => Promise<unknown>;
        create: (relPath: string, content: string) => Promise<unknown>;
        open: (pageId: string, relPath: string) => Promise<unknown>;
        tree: () => Promise<unknown>;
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
