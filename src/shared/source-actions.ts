import { classifySource } from "./ext-rules";
import { toPosix } from "./path-mirror";

export function planSourceActions(
  sources: string[],
  opts: {
    createExt: string[];
    rejectExt: string[];
    ignore: string[];
    rejectedMains: string[];
    knownMains: Set<string>;
  }
): { create: string[]; reject: string[]; ask: string[] } {
  const rejectedSet = new Set(opts.rejectedMains.map(toPosix));
  const knownSet = new Set([...opts.knownMains].map(toPosix));

  const create: string[] = [];
  const reject: string[] = [];
  const ask: string[] = [];

  for (const source of sources) {
    const posix = toPosix(source);
    if (rejectedSet.has(posix)) continue;

    const action = classifySource(source, opts.createExt, opts.rejectExt, opts.ignore);
    if (action === "create" && !knownSet.has(posix)) create.push(posix);
    else if (action === "reject" && !knownSet.has(posix)) reject.push(posix);
    else if (action === "ask" && !knownSet.has(posix)) ask.push(posix);
  }

  return { create, reject, ask };
}
