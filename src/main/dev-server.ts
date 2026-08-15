import { spawn, type ChildProcess } from "node:child_process";
import treeKill from "tree-kill";

const ORIGIN_WAIT_MS = 30_000;
const POLL_INTERVAL_MS = 500;
const FETCH_TIMEOUT_MS = 500;

export type DevServerExit = { code: number | null; error?: string };

export class DevServer {
  private proc: ChildProcess | null = null;
  private logBuf = "";
  private logCbs: Array<(chunk: string) => void> = [];
  private exitCbs: Array<(info: DevServerExit) => void> = [];
  private _running = false;

  get logs(): string {
    return this.logBuf;
  }

  get running(): boolean {
    return this._running;
  }

  onLog(cb: (chunk: string) => void): void {
    this.logCbs.push(cb);
  }

  onExit(cb: (info: DevServerExit) => void): void {
    this.exitCbs.push(cb);
  }

  private emitExit(info: DevServerExit): void {
    this._running = false;
    for (const cb of this.exitCbs) {
      cb(info);
    }
  }

  private appendLog(chunk: string): void {
    this.logBuf += chunk;
    for (const cb of this.logCbs) {
      cb(chunk);
    }
  }

  async start(cwd: string, command: string, origin: string): Promise<void> {
    if (this._running) {
      this.stop();
    }

    this.logBuf = "";
    this._running = true;

    const proc = spawn(command, {
      shell: true,
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
    });
    this.proc = proc;

    proc.stdout?.on("data", (data: Buffer | string) => {
      this.appendLog(String(data));
    });
    proc.stderr?.on("data", (data: Buffer | string) => {
      this.appendLog(String(data));
    });

    let settled = false;
    let exitCode: number | null = null;
    let spawnError: string | null = null;

    const exitPromise = new Promise<"exit">((resolve) => {
      proc.on("error", (err) => {
        spawnError = err.message;
        this.appendLog(`Process error: ${err.message}\n`);
        this.emitExit({ code: null, error: err.message });
        resolve("exit");
      });
      proc.on("exit", (code) => {
        exitCode = code;
        if (code !== null && code !== 0) {
          this.appendLog(`Process exited with code ${code}\n`);
        }
        if (!settled) {
          this._running = false;
        }
        this.emitExit({ code });
        resolve("exit");
      });
    });

    const deadline = Date.now() + ORIGIN_WAIT_MS;

    try {
      while (Date.now() < deadline) {
        if (spawnError || (exitCode !== null && exitCode !== 0)) {
          settled = true;
          this._running = false;
          throw new Error("START_FAILED");
        }

        try {
          await fetch(origin, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
          settled = true;
          return;
        } catch {
          // not ready yet
        }

        const remaining = deadline - Date.now();
        if (remaining <= 0) break;

        await Promise.race([
          exitPromise.then(() => "exit" as const),
          new Promise<"tick">((r) =>
            setTimeout(r, Math.min(POLL_INTERVAL_MS, remaining))
          ),
        ]);
      }

      if (spawnError || (exitCode !== null && exitCode !== 0)) {
        settled = true;
        this._running = false;
        throw new Error("START_FAILED");
      }

      settled = true;
      this.stop();
      throw new Error("ORIGIN_TIMEOUT");
    } catch (err) {
      if (!settled) {
        settled = true;
        this.stop();
      }
      throw err;
    }
  }

  stop(): void {
    const proc = this.proc;
    this.proc = null;
    this._running = false;
    if (!proc || proc.pid == null) return;
    treeKill(proc.pid, "SIGTERM", () => {
      // best-effort cleanup
    });
  }
}
