import type { WebContents } from "electron";
import { isProjectSource } from "../shared/source-filter";
import { extractSourcesFromSourceMap } from "../shared/sourcemap-paths";

const IDLE_MS = 1000;

type ScriptParsed = {
  url?: string;
  sourceMapURL?: string;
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
): Promise<{ sources?: string[] } | null> {
  const data = parseDataSourceMap(sourceMapURL);
  if (data) return data;
  if (!sourceMapURL) return null;
  try {
    const href = new URL(sourceMapURL, scriptUrl || undefined).href;
    const res = await fetch(href);
    if (!res.ok) return null;
    return (await res.json()) as { sources?: string[] };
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

  const emitIfChanged = (): void => {
    const list = [...collected];
    const key = list.join("\0");
    if (key === lastEmitted) return;
    lastEmitted = key;
    args.onSources(list);
  };

  const bumpIdle = (): void => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(emitIfChanged, IDLE_MS);
  };

  const ingestMap = (map: { sources?: string[] }): void => {
    for (const rel of extractSourcesFromSourceMap(map, args.frontendRoot)) {
      if (isProjectSource(rel, args.ignore)) collected.add(rel);
    }
  };

  const dbg = webContents.debugger;
  const onMessage = (_event: unknown, method: string, params: ScriptParsed): void => {
    if (method !== "Debugger.scriptParsed") return;
    const myGen = generation;
    void (async () => {
      if (params.sourceMapURL) {
        const map = await fetchSourceMap(params.sourceMapURL, params.url ?? "");
        if (myGen !== generation) return;
        if (map) ingestMap(map);
      }
      if (myGen !== generation) return;
      bumpIdle();
    })();
  };

  const resetCollected = (): void => {
    generation += 1;
    collected.clear();
    lastEmitted = "";
  };

  const onNavigated = (): void => {
    resetCollected();
    bumpIdle();
  };

  try {
    if (!dbg.isAttached()) dbg.attach("1.3");
  } catch {
    // already attached or not attachable
  }
  dbg.on("message", onMessage);
  void dbg.sendCommand("Debugger.enable").then(bumpIdle).catch(() => {});
  webContents.on("did-navigate", onNavigated);

  return () => {
    resetCollected();
    if (timer) clearTimeout(timer);
    timer = null;
    dbg.removeListener("message", onMessage);
    webContents.removeListener("did-navigate", onNavigated);
    try {
      if (dbg.isAttached()) dbg.detach();
    } catch {
      // ignore
    }
  };
}
