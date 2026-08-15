import type { WebContents } from "electron";
import { isProjectSource } from "../shared/source-filter";
import { extractSourcesFromSourceMap } from "../shared/sourcemap-paths";

const IDLE_MS = 1000;

export type CdpIdleReason = "debugger-enable" | "did-navigate" | "did-finish-load" | "script-parsed";

export function canArmCdpIdle(reason: CdpIdleReason): boolean {
  return reason === "script-parsed" || reason === "did-finish-load";
}

export function canEmitCdpSources(sources: string[], loadFinished: boolean): boolean {
  return sources.length > 0 || loadFinished;
}

type ScriptParsed = {
  url?: string;
  sourceMapURL?: string;
  header?: { sourceURL?: string };
};

function parseDataSourceMap(url: string): { sources?: string[] } | null {
  if (!url.startsWith("data:")) return null;
  const comma = url.indexOf(",");
  if (comma < 0) return null;
  const meta = url.slice(5, comma);
  const payload = url.slice(comma + 1);
  try {
    const json = /base64/i.test(meta)
      ? Buffer.from(payload, "base64").toString("utf8")
      : decodeURIComponent(payload);
    return JSON.parse(json) as { sources?: string[] };
  } catch {
    return null;
  }
}

async function fetchSourceMap(
  sourceMapURL: string,
  scriptUrl: string
): Promise<{ map: { sources?: string[] }; baseUrl: string } | null> {
  const data = parseDataSourceMap(sourceMapURL);
  if (data) return { map: data, baseUrl: scriptUrl };
  if (!sourceMapURL) return null;
  try {
    const href = new URL(sourceMapURL, scriptUrl || undefined).href;
    const res = await fetch(href);
    if (!res.ok) return null;
    return { map: (await res.json()) as { sources?: string[] }, baseUrl: href };
  } catch {
    return null;
  }
}

export function attachCdpSourceIndex(
  webContents: WebContents,
  args: {
    frontendRoot: string;
    ignore: string[];
    onSources: (relPaths: string[]) => void;
  }
): () => void {
  const collected = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastEmitted = "";
  let generation = 0;
  let loadFinished = false;

  const emitIfChanged = (): void => {
    const list = [...collected];
    if (!canEmitCdpSources(list, loadFinished)) return;
    const key = list.join("\0");
    if (key === lastEmitted) return;
    lastEmitted = key;
    args.onSources(list);
  };

  const bumpIdle = (reason: CdpIdleReason): void => {
    if (!canArmCdpIdle(reason)) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(emitIfChanged, IDLE_MS);
  };

  const ingestMap = (map: { sources?: string[] }, baseUrl: string): void => {
    for (const rel of extractSourcesFromSourceMap(map, args.frontendRoot, baseUrl || undefined)) {
      if (isProjectSource(rel, args.ignore)) collected.add(rel);
    }
  };

  const ingestUrl = (url: string | undefined): void => {
    if (!url) return;
    ingestMap({ sources: [url] }, url);
  };

  const dbg = webContents.debugger;
  const onMessage = (_event: unknown, method: string, params: ScriptParsed): void => {
    if (method === "CSS.styleSheetAdded") {
      ingestUrl(params.header?.sourceURL);
      bumpIdle("script-parsed");
      return;
    }
    if (method !== "Debugger.scriptParsed") return;
    const myGen = generation;
    void (async () => {
      ingestUrl(params.url);
      if (params.sourceMapURL) {
        const loaded = await fetchSourceMap(params.sourceMapURL, params.url ?? "");
        if (myGen !== generation) return;
        if (loaded) ingestMap(loaded.map, loaded.baseUrl);
      }
      if (myGen !== generation) return;
      bumpIdle("script-parsed");
    })();
  };

  const resetCollected = (): void => {
    generation += 1;
    collected.clear();
    lastEmitted = "";
    loadFinished = false;
  };

  const onNavigated = (): void => {
    resetCollected();
  };

  const onFinished = (): void => {
    loadFinished = true;
    bumpIdle("did-finish-load");
  };

  try {
    if (!dbg.isAttached()) dbg.attach("1.3");
  } catch {
    // already attached or not attachable
  }
  dbg.on("message", onMessage);
  void dbg.sendCommand("Debugger.enable").catch(() => {});
  void dbg.sendCommand("DOM.enable").catch(() => {});
  void dbg.sendCommand("CSS.enable").catch(() => {});
  webContents.on("did-navigate", onNavigated);
  webContents.on("did-finish-load", onFinished);

  return () => {
    resetCollected();
    if (timer) clearTimeout(timer);
    timer = null;
    dbg.removeListener("message", onMessage);
    webContents.removeListener("did-navigate", onNavigated);
    webContents.removeListener("did-finish-load", onFinished);
    try {
      if (dbg.isAttached()) dbg.detach();
    } catch {
      // ignore
    }
  };
}
