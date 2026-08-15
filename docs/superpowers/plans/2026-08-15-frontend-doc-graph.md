# frontend 확장자 규칙과 문서 그래프 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** frontend 경로를 정하면 확장자 규칙으로 메인 md와 거절 목록을 채우고, 로컬 그래프로 한 홉 위키·백링크를 유지하며, 카드는 현재 소스의 메인과 한 홉만 보여 준다.

**Architecture:** `ext-rules` / `source-actions` / `doc-graph`는 순수 함수다. Main의 `doc-graph-store`가 `.config/graph.local.json`을 워크스페이스 오픈 때 vault에서 다시 쓰고, 스캔·워처·`docs:apply`가 증분 갱신한다. Renderer는 에디터 버퍼를 `docs:apply`로 넘기고, Docs 트리·백링크 클릭은 frontend `source`로 페이지를 바꾼다. `userOpened`는 제거한다.

**Tech Stack:** Electron, TypeScript, React 18, Vitest, Playwright Electron, chokidar.

## Global Constraints

- 창 제목·앱 표시 이름: `my-app-note`.
- 기본 `createExt`: `.ts` `.tsx` `.js` `.jsx` `.vue` `.svelte` `.html`.
- 기본 `rejectExt`: `.css` `.scss` `.sass` `.less` `.json`.
- 같은 확장자가 양쪽이면 `create`. `rejectedMains`에 있으면 create여도 만들지 않는다.
- 전체 frontend 스캔은 `frontendPath` 처음 저장·변경 때. 페이지 수집·워처 추가는 그 파일만 같은 규칙.
- `ask`는 페이지가 소스를 모았을 때만 대화상자. 워처 add의 `ask`는 묻지 않음.
- 카드 = 현재 로드 소스의 메인 + 그 메인 한 홉. 사용자 열기 없음.
- 메인에서 완성한 `[[대상]]`은 확인 없이 열거나 만든다. 홉 안의 링크는 파일만 만들고 카드는 열지 않음.
- 그래프 파일: `.config/graph.local.json` (`*.local.json` gitignore). `in`을 저장하지 않음.
- 고아 패널·여러 홉·위키 문법 변경·스크린샷 픽셀 비교는 만들지 않는다.
- E2E는 가시 사각형·탭 동기화·오버레이를 본다. testid만으로 레이아웃을 통과시키지 않는다.
- testid: `doc-backlinks`, `doc-backlink`, `settings-create-ext`, `settings-reject-ext`, `browser-host`, `docs-file`. 기존 `doc-card`, `dialog-missing-mains`, `frontend-file` 유지.
- Node 20+, npm, 시스템 `git`.

## File Structure

```
src/shared/ext-rules.ts                 # 확장자 정규화·분류·기본값
src/shared/source-actions.ts            # create/reject/ask 계획
src/shared/doc-graph.ts                 # 순수 그래프
src/shared/doc-group.ts                 # userOpened 제거, withBacklinks
src/shared/wiki.ts                      # wikiTargetRel (vault 밖 거부)
src/shared/types.ts                     # createExt/rejectExt, DocCard.backlinks
src/main/config-io.ts                   # 설정 파싱
src/main/doc-graph-store.ts             # graph.local.json
src/main/frontend-scan.ts               # 트리 스캔 후 md/거절 적용
src/main/index.ts                       # 스캔·워처·docs:apply·카드
src/preload/index.ts                    # docs:apply
src/renderer/main.tsx
src/renderer/App.tsx                    # userOpened 제거, 탐색
src/renderer/components/DocCard.tsx     # apply + backlinks
src/renderer/components/DocCardStack.tsx
src/renderer/components/WorkspaceRail.tsx
src/renderer/components/SettingsView.tsx
src/renderer/components/BrowserPane.tsx # data-hidden
src/renderer/styles.css
tests/unit/ext-rules.test.ts
tests/unit/source-actions.test.ts
tests/unit/doc-graph.test.ts
tests/unit/doc-group.test.ts
tests/unit/wiki.test.ts
tests/unit/config-io.test.ts
tests/integration/doc-graph-store.test.ts
tests/integration/frontend-scan.test.ts
tests/integration/workspace.test.ts
tests/e2e/helpers.ts
tests/e2e/docs.spec.ts
tests/e2e/doc-graph.spec.ts
```

---

### Task 1: 확장자 규칙

**Files:**
- Create: `src/shared/ext-rules.ts`
- Test: `tests/unit/ext-rules.test.ts`

**Interfaces:**
- Consumes: `isProjectSource(relPath, ignoreGlobs)` from `src/shared/source-filter.ts`
- Produces:
  - `DEFAULT_CREATE_EXT: string[]`
  - `DEFAULT_REJECT_EXT: string[]`
  - `normalizeExt(value: string): string` → 소문자 `.ext` (빈 문자열이면 `""`)
  - `parseExtList(raw: unknown): string[] | null` → 문자열 배열이면 정규화(빈 항목 제외), 아니면 `null`
  - `classifySource(relPath: string, createExt: string[], rejectExt: string[], ignore: string[]): "create" | "reject" | "ask" | "ignore"`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import {
  classifySource,
  DEFAULT_CREATE_EXT,
  DEFAULT_REJECT_EXT,
  normalizeExt,
  parseExtList,
} from "../../src/shared/ext-rules";

describe("normalizeExt", () => {
  it("lowercases and adds a leading dot", () => {
    expect(normalizeExt("TS")).toBe(".ts");
    expect(normalizeExt(".Tsx")).toBe(".tsx");
  });
});

describe("parseExtList", () => {
  it("returns null for non-arrays and normalizes strings", () => {
    expect(parseExtList("ts")).toBeNull();
    expect(parseExtList(["ts", ".CSS", ""])).toEqual([".ts", ".css"]);
  });
});

describe("classifySource", () => {
  const create = DEFAULT_CREATE_EXT;
  const reject = DEFAULT_REJECT_EXT;

  it("classifies create, reject, ask, and ignore", () => {
    expect(classifySource("src/Home.tsx", create, reject, [])).toBe("create");
    expect(classifySource("src/App.css", create, reject, [])).toBe("reject");
    expect(classifySource("src/extra.mjs", create, reject, [])).toBe("ask");
    expect(classifySource("src/logo.png", create, reject, [])).toBe("ignore");
  });

  it("prefers create when an extension is in both lists", () => {
    expect(classifySource("a.css", [".css"], [".css"], [])).toBe("create");
  });

  it("ignores paths matching ignore globs", () => {
    expect(classifySource("src/Home.tsx", create, reject, ["src/**"])).toBe("ignore");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/ext-rules.test.ts`

Expected: FAIL — `src/shared/ext-rules.ts` is not found.

- [ ] **Step 3: Write minimal implementation**

순서: `node_modules`와 `ignore` glob이면 `ignore`. 그다음 createExt → create, rejectExt → reject, `isProjectSource`면 ask, 아니면 ignore.

```ts
import picomatch from "picomatch";
import { isProjectSource } from "./source-filter";

export const DEFAULT_CREATE_EXT = [".ts", ".tsx", ".js", ".jsx", ".vue", ".svelte", ".html"];
export const DEFAULT_REJECT_EXT = [".css", ".scss", ".sass", ".less", ".json"];

export function normalizeExt(value: string): string {
  const t = value.trim().toLowerCase();
  if (t.length === 0) return "";
  return t.startsWith(".") ? t : `.${t}`;
}

export function parseExtList(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  return raw
    .filter((item): item is string => typeof item === "string")
    .map(normalizeExt)
    .filter((ext) => ext.length > 0);
}

function extOf(relPath: string): string {
  const base = relPath.replaceAll("\\", "/").split("/").pop() ?? "";
  const i = base.lastIndexOf(".");
  return i >= 0 ? base.slice(i).toLowerCase() : "";
}

export function classifySource(
  relPath: string,
  createExt: string[],
  rejectExt: string[],
  ignore: string[]
): "create" | "reject" | "ask" | "ignore" {
  const posix = relPath.replaceAll("\\", "/");
  if (posix.split("/").includes("node_modules")) return "ignore";
  if (ignore.some((g) => picomatch(g)(posix))) return "ignore";
  const ext = extOf(posix);
  if (createExt.includes(ext)) return "create";
  if (rejectExt.includes(ext)) return "reject";
  if (isProjectSource(posix, ignore)) return "ask";
  return "ignore";
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/ext-rules.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/shared/ext-rules.ts tests/unit/ext-rules.test.ts
git commit -m "feat: classify frontend sources by create and reject extensions"
```

---

### Task 2: 설정에 createExt / rejectExt

**Files:**
- Modify: `src/shared/types.ts` — `SharedSettings.frontend`에 `createExt: string[]`, `rejectExt: string[]`
- Modify: `src/main/config-io.ts` — `parseSharedSettings`, `mergeSharedSettingsPatch`
- Modify: `tests/unit/config-io.test.ts` — 기본값·패치. `toEqual`에 두 배열 포함
- Modify: `tests/integration/workspace.test.ts` — 생성 결과 스냅샷에 기본 배열

**Interfaces:**
- Consumes: `DEFAULT_CREATE_EXT`, `DEFAULT_REJECT_EXT`, `parseExtList` from Task 1
- Produces: `parseSharedSettings`가 배열이 없거나 잘못되면 기본값, `[]`는 빈 배열로 유지. `mergeSharedSettingsPatch`는 `createExt`/`rejectExt`가 배열이면 그 값, 아니면 현재 값.

- [ ] **Step 1: Write the failing test**

`tests/unit/config-io.test.ts`의 “allows missing startCommand…”에 기본 `createExt`/`rejectExt`를 기대값으로 넣는다. 새 케이스:

```ts
it("defaults createExt and rejectExt when omitted", () => {
  const root = mkdtempSync(join(tmpdir(), "omn-cfg-"));
  writeConfig(root, "settings.json", { frontend: { githubUrl: "" } });
  const s = readShared(root);
  expect(s.frontend.createExt).toEqual(DEFAULT_CREATE_EXT);
  expect(s.frontend.rejectExt).toEqual(DEFAULT_REJECT_EXT);
});

it("keeps an explicit empty createExt array", () => {
  const root = mkdtempSync(join(tmpdir(), "omn-cfg-"));
  writeConfig(root, "settings.json", {
    frontend: { githubUrl: "", createExt: [], rejectExt: [".css"] },
  });
  const s = readShared(root);
  expect(s.frontend.createExt).toEqual([]);
  expect(s.frontend.rejectExt).toEqual([".css"]);
});
```

기존 `toEqual` 전체 객체 단언마다 `createExt: DEFAULT_CREATE_EXT`, `rejectExt: DEFAULT_REJECT_EXT`를 넣는다. `workspace.test.ts`의 생성 결과도 같다.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/config-io.test.ts tests/integration/workspace.test.ts`

Expected: FAIL — `createExt` undefined.

- [ ] **Step 3: Write minimal implementation**

`types.ts` frontend에 두 배열을 추가한다.

`parseSharedSettings`:

```ts
createExt: parseExtList(frontend.createExt) ?? DEFAULT_CREATE_EXT,
rejectExt: parseExtList(frontend.rejectExt) ?? DEFAULT_REJECT_EXT,
```

`mergeSharedSettingsPatch`:

```ts
createExt: Array.isArray(patch.createExt) ? (parseExtList(patch.createExt) ?? current.frontend.createExt) : current.frontend.createExt,
rejectExt: Array.isArray(patch.rejectExt) ? (parseExtList(patch.rejectExt) ?? current.frontend.rejectExt) : current.frontend.rejectExt,
```

`workspace:new`의 `nextShared`에도 `createExt`/`rejectExt`를 payload에서 읽거나 기본값을 넣는다. TypeScript가 `SharedSettings`를 요구하면 이 태스크에서 컴파일이 깨지지 않게 기본값을 채운다.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/config-io.test.ts tests/integration/workspace.test.ts`

Expected: PASS. `npx tsc --noEmit`도 통과해야 한다. `SharedSettings` 리터럴이 모자라면 기본 배열을 넣는다.

- [ ] **Step 5: Commit**

```bash
git add src/shared/types.ts src/main/config-io.ts src/main/index.ts tests/unit/config-io.test.ts tests/integration/workspace.test.ts
git commit -m "feat: persist createExt and rejectExt in shared settings"
```

---

### Task 3: vault-safe 위키 대상 경로

**Files:**
- Modify: `src/shared/wiki.ts`
- Test: `tests/unit/wiki.test.ts`

**Interfaces:**
- Consumes: `resolveWikiTarget`, `createPathForBrokenWiki`
- Produces: `wikiTargetRel(target: string, vaultFiles: string[]): string | null` — 해석되면 그 경로, 깨진 링크면 `createPathForBrokenWiki`. `..` 세그먼트이거나 절대 경로면 `null`.

- [ ] **Step 1: Write the failing test**

```ts
import { wikiTargetRel } from "../../src/shared/wiki";

describe("wikiTargetRel", () => {
  const files = ["src/Home.md"];

  it("returns the resolved path or a new vault-relative md path", () => {
    expect(wikiTargetRel("Home", files)).toBe("src/Home.md");
    expect(wikiTargetRel("Note", files)).toBe("Note.md");
  });

  it("rejects paths that leave the vault", () => {
    expect(wikiTargetRel("../secret", files)).toBeNull();
    expect(wikiTargetRel("/etc/passwd", files)).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/wiki.test.ts`

Expected: FAIL — `wikiTargetRel` is not exported.

- [ ] **Step 3: Write minimal implementation**

```ts
function isInsideVault(rel: string): boolean {
  const p = rel.replaceAll("\\", "/");
  if (p.startsWith("/") || p.startsWith("~")) return false;
  return !p.split("/").includes("..");
}

export function wikiTargetRel(target: string, vaultFiles: string[]): string | null {
  const resolved = resolveWikiTarget(target, vaultFiles);
  const rel = resolved.kind === "broken" ? createPathForBrokenWiki(target) : resolved.relPath;
  return isInsideVault(rel) ? rel : null;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/wiki.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/shared/wiki.ts tests/unit/wiki.test.ts
git commit -m "feat: reject wiki targets that escape the docs vault"
```

---

### Task 4: 순수 문서 그래프

**Files:**
- Create: `src/shared/doc-graph.ts`
- Test: `tests/unit/doc-graph.test.ts`

**Interfaces:**
- Consumes: `readSourceFrontmatter`, `parseWikiLinks`, `wikiTargetRel`, `toPosix`
- Produces:
  - `DocNode = { source: string | null; out: string[] }`
  - `DocGraph = { docs: Record<string, DocNode> }`
  - `emptyGraph(): DocGraph`
  - `rebuildGraph(files: { relPath: string; content: string }[]): DocGraph`
  - `applyDoc(graph: DocGraph, relPath: string, content: string): DocGraph`
  - `removeDoc(graph: DocGraph, relPath: string): DocGraph`
  - `incoming(graph: DocGraph, relPath: string): string[]`
  - `hopsFromMains(graph: DocGraph, mainRels: string[]): { fromRel: string; toRel: string }[]`
  - `isOrphan(graph: DocGraph, relPath: string): boolean`
  - `vaultFiles(graph: DocGraph): string[]`

`out`은 `wikiTargetRel`이 준 경로만, 등장 순, 중복 없음. `hopsFromMains`는 `mainRels`의 `out` 중 `graph.docs`에 있는 것만. `isOrphan`은 `source == null`이고 `incoming`이 비었다.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import {
  applyDoc,
  hopsFromMains,
  incoming,
  isOrphan,
  rebuildGraph,
  removeDoc,
} from "../../src/shared/doc-graph";

const home = `---
source: src/Home.tsx
---
# Home
[[auth]]
`;
const auth = `# auth\n`;

describe("doc-graph", () => {
  it("rebuilds source and outgoing links", () => {
    const graph = rebuildGraph([
      { relPath: "src/Home.md", content: home },
      { relPath: "auth.md", content: auth },
    ]);
    expect(graph.docs["src/Home.md"]).toEqual({ source: "src/Home.tsx", out: ["auth.md"] });
    expect(incoming(graph, "auth.md")).toEqual(["src/Home.md"]);
    expect(hopsFromMains(graph, ["src/Home.md"])).toEqual([
      { fromRel: "src/Home.md", toRel: "auth.md" },
    ]);
    expect(isOrphan(graph, "auth.md")).toBe(false);
  });

  it("treats notes with no source and no inbound links as orphans", () => {
    const graph = rebuildGraph([{ relPath: "lone.md", content: "# lone\n" }]);
    expect(isOrphan(graph, "lone.md")).toBe(true);
  });

  it("applies and removes a single doc", () => {
    let graph = rebuildGraph([{ relPath: "src/Home.md", content: home }]);
    graph = applyDoc(graph, "auth.md", auth);
    expect(incoming(graph, "auth.md")).toEqual(["src/Home.md"]);
    graph = applyDoc(graph, "src/Home.md", `---\nsource: src/Home.tsx\n---\n# Home\n`);
    expect(hopsFromMains(graph, ["src/Home.md"])).toEqual([]);
    graph = removeDoc(graph, "auth.md");
    expect(graph.docs["auth.md"]).toBeUndefined();
  });

  it("does not hop to missing files and ignores vault-escaping links", () => {
    const graph = rebuildGraph([
      {
        relPath: "src/Home.md",
        content: `---\nsource: src/Home.tsx\n---\n[[Missing]] [[../x]]\n`,
      },
    ]);
    expect(graph.docs["src/Home.md"].out).toEqual(["Missing.md"]);
    expect(hopsFromMains(graph, ["src/Home.md"])).toEqual([]);
  });
});
```

`[[Missing]]`은 파일이 없어도 `out`에 `Missing.md`를 넣는다. 한 홉 카드는 `hopsFromMains`가 걸러 낸다.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/doc-graph.test.ts`

Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

`src/shared/doc-graph.ts`: `rebuildGraph`는 빈 그래프에서 각 파일을 `applyDoc`. `applyDoc`은 `vaultFiles = Object.keys(docs)`에 현재 `relPath`를 포함해 링크를 해석한다. `removeDoc`은 그 키만 삭제하고 다른 노드 `out`은 그대로 둔다 (깨진 링크).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/doc-graph.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/shared/doc-graph.ts tests/unit/doc-graph.test.ts
git commit -m "feat: index wiki outs and backlinks in a pure doc graph"
```

---

### Task 5: create / reject / ask 계획

**Files:**
- Create: `src/shared/source-actions.ts`
- Test: `tests/unit/source-actions.test.ts`

**Interfaces:**
- Consumes: `classifySource` from Task 1, `toPosix`
- Produces:

```ts
export function planSourceActions(
  sources: string[],
  opts: {
    createExt: string[];
    rejectExt: string[];
    ignore: string[];
    rejectedMains: string[];
    knownMains: Set<string>;
  }
): { create: string[]; reject: string[]; ask: string[] }
```

이미 `rejectedMains`면 세 배열 모두에서 뺀다. 이미 `knownMains`면 create/ask에 넣지 않는다. reject는 아직 목록에 없는 `reject` 분류만.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { DEFAULT_CREATE_EXT, DEFAULT_REJECT_EXT } from "../../src/shared/ext-rules";
import { planSourceActions } from "../../src/shared/source-actions";

const opts = {
  createExt: DEFAULT_CREATE_EXT,
  rejectExt: DEFAULT_REJECT_EXT,
  ignore: [] as string[],
  rejectedMains: [] as string[],
  knownMains: new Set<string>(),
};

describe("planSourceActions", () => {
  it("splits create, reject, and ask", () => {
    expect(
      planSourceActions(["src/Home.tsx", "src/App.css", "src/extra.mjs"], opts)
    ).toEqual({
      create: ["src/Home.tsx"],
      reject: ["src/App.css"],
      ask: ["src/extra.mjs"],
    });
  });

  it("lets rejectedMains win over createExt", () => {
    expect(
      planSourceActions(["src/Home.tsx"], { ...opts, rejectedMains: ["src/Home.tsx"] })
    ).toEqual({ create: [], reject: [], ask: [] });
  });

  it("skips sources that already have mains", () => {
    expect(
      planSourceActions(["src/Home.tsx"], {
        ...opts,
        knownMains: new Set(["src/Home.tsx"]),
      })
    ).toEqual({ create: [], reject: [], ask: [] });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/source-actions.test.ts`

Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

`classifySource` 후 위 규칙으로 세 배열에 `toPosix` 경로를 넣는다. 순서는 `sources` 순.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/source-actions.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/shared/source-actions.ts tests/unit/source-actions.test.ts
git commit -m "feat: plan create, reject, and ask actions for frontend sources"
```

---

### Task 6: 카드 그룹에서 userOpened 제거, 백링크 부착

**Files:**
- Modify: `src/shared/types.ts` — `DocCard`에 `backlinks: string[]`. `DocReason`의 `{ type: "user" }`는 남겨도 되지만 `recomputeGroup`은 쓰지 않음
- Modify: `src/shared/doc-group.ts` — `userOpened` 필드 삭제. `withBacklinks(cards, graph)`
- Modify: `tests/unit/doc-group.test.ts`
- Modify: `tests/unit/page-user-opened.test.ts` — `mergeUserCards`를 쓰던 테스트는 삭제하거나 “그룹에 노트를 넣지 않음”으로 교체. `forgetDocRel`은 `pageUserOpened` 없이 `pageCards`만 다루게 축소 가능

**Interfaces:**
- Consumes: `incoming` from Task 4
- Produces:
  - `GroupInput = { previous, loadedSources, mains, wikiHops }` (`userOpened` 없음)
  - `recomputeGroup(input): { cards: DocCard[]; closed: string[] }` — 각 카드 `backlinks: []`
  - `withBacklinks(cards: DocCard[], graph: DocGraph): DocCard[]`

- [ ] **Step 1: Write the failing test**

기존 “opens mains…”에서 `userOpened` 인자를 빼고 `backlinks: []`를 허용하거나 `withBacklinks`를 따로 테스트한다.

`keeps user-opened cards…`를 다음으로 교체:

```ts
it("does not keep notes that are not mains or hops", () => {
  const { cards } = recomputeGroup({
    previous: [],
    loadedSources: ["src/Home.tsx"],
    mains,
    wikiHops: [],
  });
  expect(cards.map((c) => c.relPath)).toEqual(["src/Home.md"]);
});

it("attaches inbound wiki paths as backlinks", () => {
  const graph = rebuildGraph([
    { relPath: "src/Home.md", content: "---\nsource: src/Home.tsx\n---\n[[auth]]\n" },
    { relPath: "auth.md", content: "# a\n" },
  ]);
  const { cards } = recomputeGroup({
    previous: [],
    loadedSources: ["src/Home.tsx"],
    mains,
    wikiHops: [{ fromRel: "src/Home.md", toRel: "auth.md" }],
  });
  const withLinks = withBacklinks(cards, graph);
  expect(withLinks.find((c) => c.relPath === "auth.md")?.backlinks).toEqual(["src/Home.md"]);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/doc-group.test.ts`

Expected: FAIL — `userOpened` still required and/or `withBacklinks` missing.

- [ ] **Step 3: Write minimal implementation**

`recomputeGroup`에서 `userOpened` 루프를 삭제한다. `withBacklinks`는 각 카드에 `incoming(graph, card.relPath)`를 넣는다.

`index.ts` / `App.tsx`가 아직 `userOpened`를 넘기면 이 태스크에서 빈 배열 대신 시그니처를 맞춘다. 컴파일 깨짐을 여기서 고친다: `recomputeCards`에서 `userOpened` 전달을 제거하고, renderer의 `mergeUserCards` 호출을 서버 카드 그대로 쓰게 바꾼다. `docs:open`은 카드를 재계산만 하고 user 목록에 넣지 않는다.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/doc-group.test.ts tests/unit/page-user-opened.test.ts`

Expected: PASS. `npx tsc --noEmit` PASS.

- [ ] **Step 5: Commit**

```bash
git add src/shared/doc-group.ts src/shared/types.ts src/shared/page-user-opened.ts src/main/index.ts src/renderer/App.tsx tests/unit/doc-group.test.ts tests/unit/page-user-opened.test.ts
git commit -m "feat: drop user-opened cards and attach backlinks to the group"
```

이 태스크에서 renderer의 `openUserDoc`가 컴파일을 깨면, 임시로 `docs:open`만 호출하고 로컬 `userOpenedByPage`를 제거한다. 탐색 UX(소스 전환)는 Task 11에서 완성한다.

---

### Task 7: graph.local.json 저장소

**Files:**
- Create: `src/main/doc-graph-store.ts`
- Test: `tests/integration/doc-graph-store.test.ts`

**Interfaces:**
- Consumes: `rebuildGraph`, `listVaultMarkdown` from `src/main/vault-md.ts`
- Produces:
  - `GRAPH_FILE = "graph.local.json"`
  - `graphPath(root: string): string`
  - `readGraphFile(root: string): DocGraph | null` — 없거나 JSON 깨지면 `null`
  - `writeGraphFile(root: string, graph: DocGraph): void`
  - `rebuildGraphFromVault(root: string): DocGraph` — 모든 md를 읽어 `rebuildGraph` 후 `writeGraphFile`

- [ ] **Step 1: Write the failing test**

```ts
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { rebuildGraphFromVault, readGraphFile, writeGraphFile } from "../../src/main/doc-graph-store";

describe("doc-graph-store", () => {
  it("rebuilds from vault markdown and overwrites a corrupt file", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-graph-"));
    mkdirSync(join(root, "src"), { recursive: true });
    writeFileSync(
      join(root, "src/Home.md"),
      `---\nsource: src/Home.tsx\n---\n[[auth]]\n`,
      "utf8"
    );
    writeFileSync(join(root, "auth.md"), "# a\n", "utf8");
    mkdirSync(join(root, ".config"), { recursive: true });
    writeFileSync(join(root, ".config/graph.local.json"), "{not-json", "utf8");
    const graph = rebuildGraphFromVault(root);
    expect(graph.docs["src/Home.md"].out).toEqual(["auth.md"]);
    expect(readGraphFile(root)?.docs["auth.md"].source).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/integration/doc-graph-store.test.ts`

Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

`.config`를 만들고 JSON을 `JSON.stringify(graph, null, 2) + "\n"`으로 쓴다. `readGraphFile`은 `docs`가 객체인지 검사하고 아니면 `null`. `rebuildGraphFromVault`는 읽기 실패한 md는 건너뛴다.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/integration/doc-graph-store.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/main/doc-graph-store.ts tests/integration/doc-graph-store.test.ts
git commit -m "feat: rebuild the local doc graph from the vault on demand"
```

---

### Task 8: frontend 스캔과 페이지 수집 규칙

**Files:**
- Create: `src/main/frontend-scan.ts`
- Test: `tests/integration/frontend-scan.test.ts`
- Modify: `src/main/index.ts` — `attachWorkspace`에서 `rebuildGraphFromVault`. `frontendPath`가 비어 있지 않으면 스캔. `syncLiveSettings`에서 path가 바뀌면 스캔. `handleCollectedSources`는 `planSourceActions`로 create를 쓰고 reject를 목록에 넣은 뒤, `ask`만 `missing-mains`로 보낸다
- Modify: `src/main/index.ts` — `wikiHopsFor`는 디스크 파싱 대신 `hopsFromMains(graph, [...mains.values()])`

**Interfaces:**
- Consumes: `listFrontendFiles`, `planSourceActions`, `resolveMainDocRelPath`, `renderMainDocTemplate`, `writeGraphFile`, `applyDoc`
- Produces:

```ts
export function scanFrontendSources(args: {
  frontendRoot: string;
  docsRoot: string;
  createExt: string[];
  rejectExt: string[];
  ignore: string[];
  rejectedMains: string[];
}): { created: string[]; rejectedMains: string[] }
```

create 대상은 미러 경로에 템플릿을 쓰고, 이미 md가 있으면 건너뛴다. 반환 `rejectedMains`는 기존 목록 + 새 reject (중복 없음).

- [ ] **Step 1: Write the failing test**

```ts
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_CREATE_EXT, DEFAULT_REJECT_EXT } from "../../src/shared/ext-rules";
import { scanFrontendSources } from "../../src/main/frontend-scan";

describe("scanFrontendSources", () => {
  it("creates mains for createExt and records rejectExt", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-scan-"));
    const fe = join(root, "fe");
    const docs = join(root, "docs");
    mkdirSync(join(fe, "src"), { recursive: true });
    mkdirSync(docs);
    writeFileSync(join(fe, "src/Home.tsx"), "export const Home = () => null;\n");
    writeFileSync(join(fe, "src/App.css"), "body{}\n");
    writeFileSync(join(fe, "src/extra.mjs"), "export {}\n");
    const result = scanFrontendSources({
      frontendRoot: fe,
      docsRoot: docs,
      createExt: DEFAULT_CREATE_EXT,
      rejectExt: DEFAULT_REJECT_EXT,
      ignore: [],
      rejectedMains: [],
    });
    expect(existsSync(join(docs, "src/Home.md"))).toBe(true);
    expect(existsSync(join(docs, "src/extra.md"))).toBe(false);
    expect(result.rejectedMains).toEqual(["src/App.css"]);
    expect(result.created).toEqual(["src/Home.tsx"]);
  });

  it("does not recreate rejected createExt files", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-scan-"));
    const fe = join(root, "fe");
    const docs = join(root, "docs");
    mkdirSync(join(fe, "src"), { recursive: true });
    mkdirSync(docs);
    writeFileSync(join(fe, "src/Home.tsx"), "export const Home = () => null;\n");
    const result = scanFrontendSources({
      frontendRoot: fe,
      docsRoot: docs,
      createExt: DEFAULT_CREATE_EXT,
      rejectExt: DEFAULT_REJECT_EXT,
      ignore: [],
      rejectedMains: ["src/Home.tsx"],
    });
    expect(existsSync(join(docs, "src/Home.md"))).toBe(false);
    expect(result.created).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/integration/frontend-scan.test.ts`

Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

`scanFrontendSources`: `listFrontendFiles` → `planSourceActions` (`knownMains`는 docs vault의 `readSourceFrontmatter`로 채움) → create 템플릿 기록 → reject 합치기.

`index.ts`:

- 모듈 스코프 `let graph = emptyGraph()`
- `attachWorkspace`: `graph = rebuildGraphFromVault(root)` (실패해도 empty 후 재구축). `nextLocal.frontendPath`가 있으면 `runFrontendScan()` (아래)
- `runFrontendScan()`: `scanFrontendSources` 결과를 `local.rejectedMains`에 쓰고 `writeLocal`. 생성된 md마다 `markSelfWrite` + `applyDoc`. `writeGraphFile`
- `syncLiveSettings`: `previousFrontendPath !== nextLocal.frontendPath`이고 새 경로가 비어 있지 않으면 `runFrontendScan()`
- `workspace:new`는 `attachWorkspace`를 타므로 스캔됨
- `handleCollectedSources`: `planSourceActions`로 create를 `writeMainTemplates`하고 reject를 `addRejected`한 뒤, `ask`만 `pendingByPage` / `events:missing-mains`
- `recomputeCards`: `wikiHops: hopsFromMains(graph, [...mains.values()])` then `withBacklinks`

create 직후 그래프에 노드가 있어야 한다. `writeMainTemplates` 끝에서 `applyDoc`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/integration/frontend-scan.test.ts tests/unit/doc-group.test.ts`

Expected: PASS. `npx tsc --noEmit` PASS.

- [ ] **Step 5: Commit**

```bash
git add src/main/frontend-scan.ts src/main/index.ts tests/integration/frontend-scan.test.ts
git commit -m "feat: auto-create mains and rejected lists from extension rules"
```

---

### Task 9: 문서·frontend 워처를 그래프와 규칙에 연결

**Files:**
- Modify: `src/main/index.ts` — `doc-change` / `doc-delete` / `frontend-change` / `frontend-delete`
- Modify: `tests/integration/file-watcher.test.ts` — 기존 self-write 유지. 새 통합 테스트는 `tests/integration/frontend-scan.test.ts`에 워처 없이 “한 파일 규칙 적용” 함수로 둬도 됨

**Interfaces:**
- Consumes: `applyDoc`, `removeDoc`, `planSourceActions`, `relFromAbs`
- Produces: 워처 콜백이 그래프·거절·카드를 갱신하고 `events:sources` / `events:doc-change`를 보냄. self-write md는 기존처럼 `doc-change`가 안 나옴. 그 경우 `docs:write`/`scan`이 이미 그래프를 갱신했으므로 워처에서 다시 `applyDoc`하지 않음.

문서 변경 (워처가 emit한 것만):

1. `rel`이 vault 안 md
2. 내용 읽어 `graph = applyDoc(...)` 후 `writeGraphFile`
3. 모든 페이지 `recomputeCards` + 활성 페이지 `sendPageState`
4. 기존처럼 renderer에 `events:doc-change` (열린 카드 reload)

문서 삭제: `removeDoc`, `forgetDocRel` (`pageUserOpened` 없이), `events:doc-delete`.

frontend add: `relative(frontendPath, abs)` → `planSourceActions([rel])` → create/reject 적용 (`ask`는 pending에 넣지 않음). frontend delete: 그 소스를 로드 중인 페이지에서 소스 목록이 갱신되면 카드가 닫힌다. 당장 CDP가 안 돌면 `pages`의 sources에서 그 rel을 빼지 말고, 다음 수집에 맡긴다. 다만 현재 `loadedSources`에 있으면 그 항목을 빼고 `recomputeCards`.

- [ ] **Step 1: Write the failing test**

`tests/integration/doc-graph-store.test.ts`에 순수 함수가 아니라 index 워처를 붙이기 어려우면, `src/main/frontend-scan.ts`에 `applyOneFrontendSource(args): { created, rejectedMains }`를 두고 테스트한다.

```ts
it("applies rules to a single added frontend file", () => {
  // same temp layout as scan test
  const first = scanFrontendSources({ ...base, rejectedMains: [] });
  writeFileSync(join(fe, "src/New.tsx"), "export {}\n");
  const second = applyOneFrontendSource({
    ...base,
    sourceRel: "src/New.tsx",
    rejectedMains: first.rejectedMains,
  });
  expect(second.created).toEqual(["src/New.tsx"]);
  expect(existsSync(join(docs, "src/New.md"))).toBe(true);
});
```

문서 외부 수정은 기존 `file-watcher.test.ts`가 emit을 보장한다. 그래프 적용은 Task 4 `applyDoc`으로 이미 검증. 이 태스크는 `index.ts`에서 `watcher.on("frontend-change", ...)`와 `doc-change`에서 `applyDoc`을 연결한다.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/integration/frontend-scan.test.ts`

Expected: FAIL — `applyOneFrontendSource` missing.

- [ ] **Step 3: Write minimal implementation**

`applyOneFrontendSource`는 `planSourceActions([sourceRel], …)` 후 scan과 같은 쓰기. `index.ts` 워처에서 호출. `doc-change` 핸들러:

```ts
watcher.on("doc-change", (absPath) => {
  const rel = relFromAbs(absPath);
  if (rel && workspaceRoot) {
    try {
      const content = readFileSync(absPath, "utf8");
      graph = applyDoc(graph, rel, content);
      writeGraphFile(workspaceRoot, graph);
      recomputeAllPages();
    } catch { /* missing file */ }
  }
  send("events:doc-change", absPath);
});
```

`recomputeAllPages`는 `pages`의 각 id에 대해 `recomputeCards` + 활성이면 `sendPageState`.

열린 dirty 카드는 renderer가 가져오기/유지를 처리한다. 워처가 디스크 기준으로 그래프를 갱신하면 유지 선택 전에 한 홉이 잠깐 어긋날 수 있다. 스펙은 “그래프는 화면에 보이는 내용”. 따라서 **활성 페이지에서 해당 rel이 열려 있으면 `doc-change`로 그래프를 디스크에서 덮지 않고** renderer `docs:apply`가 버퍼를 보낸 뒤에만 갱신한다. 카드가 없거나 dirty가 아닌 reload는 `docs:apply`가 디스크 내용과 같다.

단순화: main은 항상 디스크 `applyDoc`. renderer는 미저장이면 가져오기 전에 `docs:apply(rel, localBuffer)`를 유지 선택 시 호출하고, 가져오기면 reload 후 디스크가 워처로 이미 반영됨. **유지** 클릭 핸들러에서 `docs:apply`를 한 번 호출한다 (Task 11).

이 태스크의 main은 디스크 기준으로 `applyDoc`한다.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/integration/frontend-scan.test.ts tests/integration/file-watcher.test.ts tests/integration/doc-graph-store.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/main/frontend-scan.ts src/main/index.ts tests/integration/frontend-scan.test.ts
git commit -m "feat: apply doc graph and ext rules from workspace file watchers"
```

---

### Task 10: 라이브 위키 — docs:apply

**Files:**
- Modify: `src/main/index.ts` — `docs:apply`, `docs:write` 후 그래프 갱신
- Modify: `src/preload/index.ts`, `src/renderer/main.tsx`, `tests/integration/ipc-channels.test.ts`
- Test: `tests/unit/doc-graph.test.ts`에 `ensureWikiTargets` 순수 함수를 두고 main은 그것을 호출

**Interfaces:**
- Consumes: `wikiTargetRel`, `applyDoc`, `hopsFromMains`
- Produces:

```ts
export function ensureWikiTargets(
  graph: DocGraph,
  fromRel: string,
  createFiles: boolean
): { graph: DocGraph; created: string[] }
```

`fromRel`의 `out` 중 `graph.docs`에 없는 경로를 `created`에 넣는다. `createFiles`가 true일 때만 호출부가 디스크에 `# title\n`을 쓴다. 메인·홉 모두 파일은 만든다 (`createFiles` true). 카드에 넣을지는 `hopsFromMains`가 결정.

IPC `docs:apply(relPath, content)`:

1. `graph = applyDoc(graph, relPath, content)`
2. `ensureWikiTargets` → 없는 파일 `writeFileSync` + `markSelfWrite` + `applyDoc`
3. `writeGraphFile`
4. 활성 페이지 `recomputeCards` + `sendPageState`
5. return `{ pageId, cards }`

`docs:write`도 1·3·4를 한다 (생성은 apply가 이미 했을 수 있음).

- [ ] **Step 1: Write the failing test**

```ts
it("records new wiki targets and lists them as created", () => {
  let graph = rebuildGraph([
    { relPath: "src/Home.md", content: "---\nsource: src/Home.tsx\n---\n# H\n" },
  ]);
  graph = applyDoc(graph, "src/Home.md", "---\nsource: src/Home.tsx\n---\n[[Related note]]\n");
  const result = ensureWikiTargets(graph, "src/Home.md", true);
  expect(result.created).toEqual(["Related note.md"]);
  expect(result.graph.docs["Related note.md"].source).toBeNull();
});
```

`ensureWikiTargets`는 `src/shared/doc-graph.ts`에 둔다. 디스크 쓰기는 main.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/doc-graph.test.ts`

Expected: FAIL — `ensureWikiTargets` missing.

- [ ] **Step 3: Write minimal implementation**

`ensureWikiTargets`: `out` 경로가 `docs`에 없으면 `applyDoc(graph, rel, `# ${basename}\n`)`. IPC 채널 `"docs:apply"`를 preload `API_CHANNELS`와 `docs.apply`에 추가.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/doc-graph.test.ts tests/integration/ipc-channels.test.ts`

Expected: PASS. `npx tsc --noEmit` PASS.

- [ ] **Step 5: Commit**

```bash
git add src/shared/doc-graph.ts src/main/index.ts src/preload/index.ts src/renderer/main.tsx tests/unit/doc-graph.test.ts tests/integration/ipc-channels.test.ts
git commit -m "feat: create wiki targets and recompute hops on docs apply"
```

---

### Task 11: 셸 UX — 설정, 백링크, 탐색, 라이브 입력

**Files:**
- Modify: `src/renderer/components/SettingsView.tsx` — `createExtText`, `rejectExtText`, testid `settings-create-ext` / `settings-reject-ext`
- Modify: `src/renderer/App.tsx` — 설정 저장에 두 배열. `openUserDoc` 삭제. 위키 클릭은 no-op이거나 apply와 같은 카드 갱신만 (입력이 이미 apply). Docs/안내에서 메인이면 `setActivePath("/"+source)`. `overlayOpen` 유지
- Modify: `src/renderer/components/DocCard.tsx` — `onChange`에서 `docs.apply`. `backlinks` 목록
- Modify: `src/renderer/components/DocCardStack.tsx` — backlinks, `onBacklink`, `onDocsNavigate`
- Modify: `src/renderer/components/WorkspaceRail.tsx` — Docs `FileList` `buttonTestId="docs-file"` `onOpen`
- Modify: `src/renderer/components/BrowserPane.tsx` — `data-testid="browser-host"` `data-hidden={overlayOpen ? "true" : undefined}`
- Modify: `src/renderer/styles.css` — `.doc-backlinks`
- Modify: `src/shared/settings-form.ts` — ignore와 같은 parse/format를 createExt에 재사용 (`parseIgnoreText` / `formatIgnore`를 그대로 써도 됨). 저장 시 `parseExtList(parseIgnoreText(text).map(...))` 또는 줄을 `parseExtList`로

**Interfaces:**
- Consumes: `docs.apply`, 카드 `backlinks`, `data-source-rel`
- Produces: 사용자 열기 없음. 메인 문서 클릭 → `/${sourceRel}` 페이지. 노트 클릭 → `scrollToRel` if in cards else 무시. 외부 유지 시 `docs.apply(rel, buffer)`.

- [ ] **Step 1: Write the failing test**

유닛으로 셸을 돌리기 어렵다. 설정 직렬화 테스트:

```ts
// tests/unit/settings-form.test.ts 에 추가하거나 config와 함께
it("round-trips createExt lines", () => {
  expect(parseIgnoreText(".ts\n.tsx")).toEqual([".ts", ".tsx"]);
});
```

이 태스크의 실패는 `npx tsc --noEmit`과 기존 renderer 테스트가 아니라, 아래 Step 3 구현 후 E2E(Task 12)가 검증한다. 여기서는 SettingsValues에 필드가 없으면 컴파일이 깨지므로 구현과 함께 `tests/unit/config-io.test.ts` merge 패치에 createExt를 넣는 정도로 고정한다.

DocCard backlinks 마크업:

```tsx
<ul data-testid="doc-backlinks">
  {props.backlinks.map((rel) => (
    <li key={rel}>
      <button type="button" data-testid="doc-backlink" data-rel={rel} onClick={() => props.onBacklink?.(rel)}>
        {rel}
      </button>
    </li>
  ))}
</ul>
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsc --noEmit`

Expected: FAIL if SettingsValues / DocCard props are updated in tests first. 구현과 테스트를 한 태스크에서 맞춘다. 새 단언이 있는 테스트를 먼저 넣고 실패를 확인한 뒤 컴포넌트를 고친다.

- [ ] **Step 3: Write minimal implementation**

- `DocCard` `onChange`: `setValue` + `debouncedWrite.schedule` + `void window.api.docs.apply(relPath, next)` (ensureSourceFrontmatter는 apply에도 적용)
- `App` `onWikiClick`: 미리보기 클릭 시에도 apply가 이미 파일을 만들었으면 `events:sources`로 카드가 온다. 클릭은 스크롤만: `setScrollToRel` from `wikiTargetRel` if that card exists
- `onPickGuideItem` doc: `sourceRel`이 있으면 `setActivePath("/"+sourceRel)`, 없으면 현재 카드에 있을 때만 스크롤. 안내 항목에 source가 없으면 `docs:tree`와 같이 `data-source`가 없을 수 있음. 메인 여부는 `cards` 또는 apply 응답이 아니라, `window.api.docs.read` frontmatter — 무거움. **Docs 트리 onOpen**은 `rel`로 `docs.read`하지 않고, 현재 `cards`에서 메인 reason의 `relPath` 매칭 또는 graph가 필요. Main이 `docs:tree`를 `{ relPath, source: string | null }[]`로 바꾸면 깔끔하다.

`docs:tree` 반환을 `string[]`에서 `{ relPath: string; source: string | null }[]`로 바꾼다. preload 타입과 `WorkspaceRail`을 맞춘다. `ipc-channels`는 채널 이름만 검사하므로 유지. 기존 e2e가 트리 텍스트로 파일명을 보면 `FileList`는 여전히 `relPath`를 보여 준다.

```ts
ipcMain.handle("docs:tree", async () =>
  listVaultMarkdown(requireRoot()).map((relPath) => ({
    relPath,
    source: graph.docs[relPath]?.source ?? null,
  }))
);
```

Rail: `files`는 `relPath` 배열. `onOpenDoc(rel, source)`.

Quick guide 문서 행도 source를 쓰려면 `searchMarkdown`에 source를 붙이거나, 클릭 시 tree lookup. 검색 결과에 `source`를 넣으려면 `docs-search.ts`가 graph를 몰라야 한다. 클릭 핸들러에서 `files` 맵(rel→source)을 rail과 같이 `docs.tree`로 가져온다.

`App.onDocsOpen(rel, source)`:

```
if (source) void setActivePath("/" + source);
else if (cards.some(c => c.relPath === rel)) setScrollToRel(rel);
```

유지 버튼: `docs.apply(externalRel, currentBuffer)` — 버퍼는 DocCard 안에 있음. 기존 유지는 로컬 state만 지움. DocCard가 apply를 이미 키 입력마다 하므로 유지 시 추가 apply는 선택. 가져오기는 reloadToken.

`browser-host` `data-hidden`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsc --noEmit && npx vitest run`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/renderer src/main/index.ts src/main/docs-search.ts src/preload/index.ts src/shared/settings-form.ts tests
git commit -m "feat: wire live wiki hops, backlinks, and source-centered doc navigation"
```

---

### Task 12: E2E 동작과 UX 가시성

**Files:**
- Modify: `tests/e2e/helpers.ts` — `expectVisibleBox`, `waitForConfigFiles`에 Home.md(또는 createExt 산출물) poll. `openFrontendFile`
- Modify: `tests/e2e/docs.spec.ts` — 스캔 후 대화상자가 기본 `/`에서 안 뜨면 `waitForMissingMains`/`acceptMains`를 파일 모드 클릭으로 교체. 위키는 **입력만**으로 카드가 생김 (미리보기 클릭 불필요). 링크 삭제 시 카드·세로 탭 감소
- Create: `tests/e2e/doc-graph.spec.ts`

**Interfaces:**
- Consumes: Task 8–11 UI
- Produces: Playwright 시나리오

헬퍼:

```ts
export async function expectVisibleBox(locator: { boundingBox(): Promise<{ x: number; y: number; width: number; height: number } | null>; first(): unknown } | import("@playwright/test").Locator): Promise<void> {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, "expected a visible box").toBeTruthy();
  expect(box!.width).toBeGreaterThan(8);
  expect(box!.height).toBeGreaterThan(8);
}

export async function openFrontendFile(page: Page, rel: string): Promise<void> {
  await page.getByTestId("rail-files").click();
  await page.locator(`[data-testid="frontend-file"][data-rel="${rel}"]`).click();
}
```

- [ ] **Step 1: Write the failing test**

`tests/e2e/doc-graph.spec.ts`:

```ts
test("scan creates mains and rejected list, wiki type opens and closes a visible hop", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    await expect.poll(() => existsSync(join(dirs.docs, "src/pages/Home.md"))).toBe(true);
    await page.getByTestId("rail-files").click();
    await expectVisibleBox(page.getByTestId("docs-tree").getByText("src/pages/Home.md"));
    await page.getByTestId("rail-rejected").click();
    await expectVisibleBox(page.getByTestId("rejected-remove").or(page.locator(".rail-file-list")));
    await expect(page.getByText("src/App.css")).toBeVisible();

    await openFrontendFile(page, "src/pages/Home.tsx");
    await expectVisibleBox(page.getByTestId("doc-card").first());
    const tabsBefore = await page.getByTestId("page-tab").count();
    const editor = page.locator('[data-testid="md-editor-source"] .cm-content').first();
    await editor.click();
    await page.keyboard.press("End");
    await page.keyboard.type("\n[[Related note]]");
    await expect.poll(async () => page.getByTestId("doc-card").count()).toBeGreaterThan(1);
    await expect(page.getByTestId("page-tab")).toHaveCount(tabsBefore);
    await expect(page.getByTestId("open-doc-tab")).toHaveCount(await page.getByTestId("doc-card").count());
    await expectVisibleBox(page.locator('[data-card-id="Related note.md"]'));

    await editor.click();
    await page.keyboard.press("Meta+A");
    await page.keyboard.type("---\nsource: src/pages/Home.tsx\n---\n# Home.tsx\n");
    await expect(page.locator('[data-card-id="Related note.md"]')).toHaveCount(0);

    await openFrontendFile(page, "src/pages/Settings.tsx");
    await expect(page.locator('[data-card-id="Related note.md"]')).toHaveCount(0);
    await expectVisibleBox(page.locator('[data-source-rel="src/pages/Settings.tsx"]'));
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("ask-only source shows a real overlay under the title bar", async () => {
  const dirs = createTempWorkspace();
  writeFileSync(join(dirs.frontend, "src/extra.mjs"), "export {}\n");
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    await openFrontendFile(page, "src/extra.mjs");
    const overlay = page.getByTestId("dialog-missing-mains");
    await expect(overlay).toBeVisible();
    await expectVisibleBox(overlay.locator(".dialog"));
    const title = await page.getByTestId("title-settings").boundingBox();
    const dlg = await overlay.locator(".dialog").boundingBox();
    expect(title && dlg).toBeTruthy();
    expect(dlg!.y).toBeGreaterThanOrEqual(title!.y + title!.height - 1);
    await expect(page.getByTestId("browser-host")).toHaveAttribute("data-hidden", "true");
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});
```

거절 레일 항목은 `FileList`라 `rejected-remove`가 아님. `page.getByTestId("rail-rejected")` 후 `.rail-file-list button` 또는 텍스트 `src/App.css`. `expectVisibleBox(page.getByText("src/App.css"))`.

Docs 트리에서 메인 클릭 → path-input이 `/src/pages/Home.tsx`. 한 홉이 아닌 `Related note.md`를 스캔 후 수동 `writeFileSync`로 만들어 두고 클릭해도 카드 수가 늘지 않음.

기존 `docs.spec.ts` scenario 5: `waitForMissingMains`/`acceptMains`를 제거하고 `openFrontendFile(Home.tsx)` 후 타입만으로 카드 +1. 미리보기 클릭 단언은 유지해도 되지만 입력 직후 이미 카드가 있으면 카운트는 `expected["/"].length`가 아니라 파일 모드 소스 1개(+홉)다. 서버 CDP 시나리오는 별도 테스트로 남기되, createExt 때문에 대화상자가 안 뜨면 `startServer` 후 카드가 이미 있어야 한다.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx playwright test tests/e2e/doc-graph.spec.ts`

Expected: FAIL — scan/wiki/overlay assertions not met (or file missing until this task). 이전 태스크가 완전하면 일부는 PASS할 수 있다. 실패하는 단언을 헬퍼·스펙 파일 추가로 맞춘다.

- [ ] **Step 3: Write minimal implementation**

헬퍼와 e2e를 고친다. 거절 목록이 비면 `App.css`가 `isProjectSource`인지 확인 (`fixtures/sample-frontend/src/App.css`). Docs 트리 표시 문자열이 `src/pages/Home.md`. 위키 삭제 시 CodeMirror 전체 교체가 frontmatter를 깨면, `[[Related note]]`만 지우는 키 시퀀스를 쓴다 (End, Shift+ArrowLeft 등). 구현이 링크 한 줄만 지우면 카드가 닫혀야 한다.

`dialog-missing-mains`는 `hidden` 속성. `toBeVisible`은 hidden이면 실패. overlay의 `hidden={missing==null}`. extra.mjs 오픈 후 missing이 채워지는지 확인. file 모드 강제 소스가 extra.mjs → ask → 대화상자.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx playwright test tests/e2e/doc-graph.spec.ts tests/e2e/docs.spec.ts tests/e2e/file-mode.spec.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add tests/e2e
git commit -m "test: cover doc graph scan, live wiki hops, and overlay visibility"
```

---

## Self-review (spec coverage)

| Spec | Task |
|---|---|
| §3 createExt/rejectExt 기본값·분류 | 1, 2 |
| §4.1 frontendPath 스캔 | 5, 8 |
| §4.2 페이지 수집 시 같은 규칙, ask만 대화상자 | 8 |
| §4.3 frontend 워처 | 9 |
| §5 graph.local.json, out만 저장, 고아 판정 | 4, 7 |
| §5.1 오픈 재구축, 깨진 파일 | 7, 8 |
| §6 외부 md 변경/삭제 | 9 |
| §7 위키 입력·한 홉·vault 밖 | 3, 10, 11 |
| §8 카드 그룹, userOpened 없음, 소스 교체 | 6, 11 |
| §9 Docs/백링크 탐색 | 11 |
| §10 백링크 UI | 11 |
| §11 모듈 경계 | 1–10 파일 구조 |
| §12 실패 처리 | 7 (corrupt), 3 (escape), 5 (rejected wins), 8 (write 실패 시 카드 안 염 — `writeMainTemplates` try 후 apply) |
| §13 유닛/통합/E2E UX | 1–12 |

`writeMainTemplates`가 실패하면 그 소스는 그래프에 넣지 않는다: Task 8에서 파일 쓰기 try/catch 후 성공분만 `applyDoc`.
