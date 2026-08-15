# 파일 모드 라우팅 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** frontend 파일이면 서버 없이 `file://`로 열고 그 파일에서 메인 md를 시작하며, 파일이 아닐 때만 `origin + path`를 보조로 쓴다.

**Architecture:** 경로 해석·소스 병합은 `src/shared/page-target.ts`에 둔다. Main의 `PageSessionManager`가 그 결과로 `loadURL`하고, 파일 모드면 연 파일을 로드 소스 앞에 넣는다. Renderer는 Files 레일 Frontend 섹션, 통합 안내 Source 행, `page-error`만 연결한다.

**Tech Stack:** Electron, TypeScript, React 18, Vitest, Playwright Electron.

## Global Constraints

- 창 제목·앱 표시 이름: `my-app-note`.
- 파일 모드가 기본. 서버 실행은 보조.
- `githubUrl` / `frontendPath`는 필수. `startCommand` / `origin`은 빈 문자열 허용. 비우면 그 값으로 저장.
- Start 버튼·Start 명령: `hasWorkspace && startCommand !== "" && origin !== ""`.
- 주소창 값은 슬래시로 시작하는 frontend 상대 경로. `file://` 절대 경로는 루트 안일 때 `/${sourceRel}`로 정규화.
- `frontendPath` 밖 `file://`와 `..`는 `outside-root`. 임의 http(s) URL은 만들지 않음.
- 디렉터리 + `index.html`은 그 파일로 본다. `index.htm`은 쓰지 않는다. **frontend 루트 자체(`/`)는 디렉터리 인덱스로 보지 않는다.** `/index.html`을 직접 열거나, 비어 있지 않은 하위 폴더만 인덱스를 쓴다.
- 연 파일은 `isProjectSource`와 무관하게 로드 소스 맨 앞. CDP 추가는 기존 필터.
- Frontend 트리·안내 Source 목록은 `isProjectSource` (node_modules / `.git` / 바이너리 / `.map` / `ignore` 제외).
- testid: `frontend-tree`, `docs-tree`, `frontend-file`, `page-error`. 기존 `path-input`, `title-server`, `quick-guide`, `dialog-missing-mains` 유지.
- 기존 서버 E2E(Start → `/` → CDP)는 통과해야 한다. 파일 모드 E2E는 서버를 켜지 않는다.
- GitHub PR/이슈, 멀티루트 탐색기, 파일/페이지 탭 분리, 소스 전용 미리보기 패널은 만들지 않는다.
- Node 20+, npm, 시스템 `git`.

## File Structure

```
src/shared/page-target.ts              # resolvePageTarget, planSessionLoad, mergeLoadedSources
src/shared/workbench-state.ts          # startEnabled 시그니처
src/shared/quick-guide.ts              # GuideKind "source", sources[]
src/main/config-io.ts                  # 빈 startCommand/origin
src/main/frontend-tree.ts              # listFrontendFiles
src/main/page-session.ts               # file/http 로드, forced source, onError
src/main/index.ts                      # frontend:tree, events:page-error, setPath 반환
src/preload/index.ts
src/renderer/main.tsx
src/renderer/App.tsx
src/renderer/components/BrowserPane.tsx
src/renderer/components/WorkspaceRail.tsx
src/renderer/components/QuickGuide.tsx # kind 표시만 (이미 data-kind)
tests/unit/page-target.test.ts
tests/unit/config-io.test.ts
tests/unit/workbench-state.test.ts
tests/unit/frontend-tree.test.ts
tests/unit/quick-guide.test.ts
tests/integration/ipc-channels.test.ts
tests/e2e/file-mode.spec.ts
```

---

### Task 1: 경로 해석

**Files:**
- Create: `src/shared/page-target.ts`
- Modify: `src/main/page-session.ts` — `joinOriginPath` / `normalizePagePath`를 `page-target.ts`에서 re-export
- Test: `tests/unit/page-target.test.ts`

**Interfaces:**
- Consumes: 없음
- Produces:
  - `PageTarget = { kind: "file"; url: string; sourceRel: string } | { kind: "http"; url: string } | { kind: "none"; reason: "outside-root" | "no-target" }`
  - `resolvePageTarget(input: { frontendRoot: string; path: string; origin: string }): PageTarget`
  - `displayPathFor(target: PageTarget, rawPath: string): string`
  - `planSessionLoad(input): { displayPath: string; loadUrl: string | null; forcedSource: string | null; error: "outside-root" | "no-target" | null }`
  - `mergeLoadedSources(forced: string | null, cdp: string[]): string[]`
  - `joinOriginPath(origin: string, path: string): string`
  - `normalizePagePath(path: string): string`

- [ ] **Step 1: Write the failing test**

```ts
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import {
  mergeLoadedSources,
  planSessionLoad,
  resolvePageTarget,
} from "../../src/shared/page-target";

function frontend(): string {
  const root = mkdtempSync(join(tmpdir(), "omn-fe-"));
  mkdirSync(join(root, "src", "pages"), { recursive: true });
  writeFileSync(join(root, "index.html"), "<html></html>");
  writeFileSync(join(root, "src", "pages", "Home.tsx"), "export {}");
  mkdirSync(join(root, "design"));
  writeFileSync(join(root, "design", "index.html"), "<p>design</p>");
  return root;
}

describe("resolvePageTarget", () => {
  it("resolves a real file to file:// and sourceRel", () => {
    const root = frontend();
    const abs = join(root, "src", "pages", "Home.tsx");
    expect(resolvePageTarget({ frontendRoot: root, path: "/src/pages/Home.tsx", origin: "" })).toEqual({
      kind: "file",
      url: pathToFileURL(abs).href,
      sourceRel: "src/pages/Home.tsx",
    });
  });

  it("uses index.html inside a non-root directory", () => {
    const root = frontend();
    expect(resolvePageTarget({ frontendRoot: root, path: "/design", origin: "" })).toEqual({
      kind: "file",
      url: pathToFileURL(join(root, "design", "index.html")).href,
      sourceRel: "design/index.html",
    });
  });

  it("does not treat / as the frontend root index.html", () => {
    const root = frontend();
    expect(resolvePageTarget({ frontendRoot: root, path: "/", origin: "" })).toEqual({
      kind: "none",
      reason: "no-target",
    });
    expect(resolvePageTarget({ frontendRoot: root, path: "/", origin: "http://127.0.0.1:5173" })).toEqual({
      kind: "http",
      url: "http://127.0.0.1:5173/",
    });
  });

  it("rejects .. and file:// outside the root", () => {
    const root = frontend();
    expect(resolvePageTarget({ frontendRoot: root, path: "/../secret", origin: "" }).kind).toBe("none");
    expect(resolvePageTarget({ frontendRoot: root, path: "/../secret", origin: "" })).toMatchObject({
      reason: "outside-root",
    });
    expect(
      resolvePageTarget({
        frontendRoot: root,
        path: pathToFileURL(join(tmpdir(), "outside.html")).href,
        origin: "",
      })
    ).toMatchObject({ kind: "none", reason: "outside-root" });
  });

  it("falls back to http when the path is not a file and origin is set", () => {
    const root = frontend();
    expect(resolvePageTarget({ frontendRoot: root, path: "/home", origin: "http://127.0.0.1:5173" })).toEqual({
      kind: "http",
      url: "http://127.0.0.1:5173/home",
    });
  });

  it("returns no-target when there is no file and no origin", () => {
    const root = frontend();
    expect(resolvePageTarget({ frontendRoot: root, path: "/home", origin: "" })).toEqual({
      kind: "none",
      reason: "no-target",
    });
  });

  it("treats a binary under the root as a file target", () => {
    const root = frontend();
    writeFileSync(join(root, "logo.png"), "x");
    const abs = join(root, "logo.png");
    expect(resolvePageTarget({ frontendRoot: root, path: "/logo.png", origin: "" })).toEqual({
      kind: "file",
      url: pathToFileURL(abs).href,
      sourceRel: "logo.png",
    });
  });

  it("accepts file:// under the root and planSessionLoad normalizes the display path", () => {
    const root = frontend();
    const href = pathToFileURL(join(root, "index.html")).href;
    const plan = planSessionLoad({ frontendRoot: root, path: href, origin: "" });
    expect(plan).toEqual({
      displayPath: "/index.html",
      loadUrl: href,
      forcedSource: "index.html",
      error: null,
    });
  });
});

describe("mergeLoadedSources", () => {
  it("puts the forced file first and dedupes CDP", () => {
    expect(mergeLoadedSources("index.html", ["src/main.tsx", "index.html"])).toEqual([
      "index.html",
      "src/main.tsx",
    ]);
    expect(mergeLoadedSources(null, ["a.tsx"])).toEqual(["a.tsx"]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/page-target.test.ts`

Expected: FAIL with cannot find module `../../src/shared/page-target`

- [ ] **Step 3: Write minimal implementation**

`src/shared/page-target.ts`:

```ts
import { existsSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { toPosix } from "./path-mirror";

export type PageTarget =
  | { kind: "file"; url: string; sourceRel: string }
  | { kind: "http"; url: string }
  | { kind: "none"; reason: "outside-root" | "no-target" };

export function joinOriginPath(origin: string, path: string): string {
  const base = origin.replace(/\/+$/, "");
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${base}${p}`;
}

export function normalizePagePath(path: string): string {
  return path.startsWith("/") ? path : `/${path}`;
}

function isInsideOrRoot(absPath: string, root: string): boolean {
  const rel = relative(root, absPath);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

function fileTarget(abs: string, frontendRoot: string): PageTarget {
  return {
    kind: "file",
    url: pathToFileURL(abs).href,
    sourceRel: toPosix(relative(frontendRoot, abs)),
  };
}

function asLocalAbs(path: string): string | null {
  if (!path.startsWith("file:")) return null;
  try {
    return fileURLToPath(path);
  } catch {
    return null;
  }
}

export function resolvePageTarget(input: {
  frontendRoot: string;
  path: string;
  origin: string;
}): PageTarget {
  const raw = input.path.trim();
  const origin = input.origin.trim();
  const root = input.frontendRoot.trim();
  const fromFile = asLocalAbs(raw);

  if (fromFile) {
    if (!root || !isInsideOrRoot(fromFile, resolve(root))) {
      return { kind: "none", reason: "outside-root" };
    }
    return resolveExisting(resolve(fromFile), resolve(root), origin, raw);
  }

  const rel = raw.replace(/^\/+/, "");
  if (rel.split(/[\\/]/).includes("..")) {
    return { kind: "none", reason: "outside-root" };
  }
  if (root && rel) {
    const abs = resolve(root, rel);
    if (!isInsideOrRoot(abs, resolve(root))) {
      return { kind: "none", reason: "outside-root" };
    }
    return resolveExisting(abs, resolve(root), origin, raw);
  }
  if (origin) return { kind: "http", url: joinOriginPath(origin, normalizePagePath(raw || "/")) };
  return { kind: "none", reason: "no-target" };
}

function resolveExisting(abs: string, root: string, origin: string, raw: string): PageTarget {
  if (existsSync(abs)) {
    const st = statSync(abs);
    if (st.isFile()) return fileTarget(abs, root);
    if (st.isDirectory()) {
      const rel = toPosix(relative(root, abs));
      if (rel !== "") {
        const index = join(abs, "index.html");
        if (existsSync(index) && statSync(index).isFile()) return fileTarget(index, root);
      }
    }
  }
  if (origin) return { kind: "http", url: joinOriginPath(origin, normalizePagePath(raw.startsWith("file:") ? "/" : raw)) };
  return { kind: "none", reason: "no-target" };
}

export function displayPathFor(target: PageTarget, rawPath: string): string {
  if (target.kind === "file") return `/${target.sourceRel}`;
  if (rawPath.startsWith("file:")) return rawPath;
  return normalizePagePath(rawPath || "/");
}

export function planSessionLoad(input: {
  frontendRoot: string;
  path: string;
  origin: string;
}): {
  displayPath: string;
  loadUrl: string | null;
  forcedSource: string | null;
  error: "outside-root" | "no-target" | null;
} {
  const target = resolvePageTarget(input);
  const displayPath = displayPathFor(target, input.path);
  if (target.kind === "file") {
    return { displayPath, loadUrl: target.url, forcedSource: target.sourceRel, error: null };
  }
  if (target.kind === "http") {
    return { displayPath, loadUrl: target.url, forcedSource: null, error: null };
  }
  return { displayPath, loadUrl: null, forcedSource: null, error: target.reason };
}

export function mergeLoadedSources(forced: string | null, cdp: string[]): string[] {
  const out = forced ? [forced] : [];
  for (const src of cdp) {
    if (!out.includes(src)) out.push(src);
  }
  return out;
}
```

`src/main/page-session.ts` 상단:

```ts
import { WebContentsView, type BrowserWindow, type Rectangle } from "electron";
import { attachCdpSourceIndex } from "./cdp-source-index";
export { joinOriginPath, normalizePagePath } from "../shared/page-target";
import { normalizePagePath } from "../shared/page-target";
```

기존 `joinOriginPath` / `normalizePagePath` 함수 본문은 삭제한다. `normalizePagePath` import는 `add` / `setPath`가 그대로 쓰게 둔다.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/page-target.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/shared/page-target.ts src/main/page-session.ts tests/unit/page-target.test.ts
git commit -m "feat: resolve file:// page targets before origin"
```

---

### Task 2: 선택적 startCommand / origin

**Files:**
- Modify: `src/main/config-io.ts`
- Test: `tests/unit/config-io.test.ts`

**Interfaces:**
- Consumes: `SharedSettings` (`src/shared/types.ts`) — 필드 이름은 그대로, 빈 문자열 허용
- Produces: `parseSharedSettings`가 `githubUrl`만 비어 있지 않으면 성공. `mergeSharedSettingsPatch`는 `startCommand`/`origin`이 문자열이면 빈 값이어도 저장.

- [ ] **Step 1: Write the failing test**

`tests/unit/config-io.test.ts`에서 아래를 바꾼다.

`throws SETTINGS_INVALID when required frontend fields are missing` — `githubUrl`만 있는 문서는 **성공**하고 command/origin은 `""`.

```ts
  it("allows missing startCommand and origin as empty strings", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-cfg-"));
    writeConfig(root, "settings.json", {
      frontend: { githubUrl: "https://github.com/org/the-app.git" },
    });
    expect(readShared(root)).toEqual({
      frontend: {
        githubUrl: "https://github.com/org/the-app.git",
        startCommand: "",
        origin: "",
        ignore: [],
      },
    });
  });
```

`mergeSharedSettingsPatch`의 `skips empty required strings...`를 교체:

```ts
  it("persists empty startCommand and origin and still skips empty githubUrl", () => {
    expect(
      mergeSharedSettingsPatch(current, {
        githubUrl: "",
        startCommand: "",
        origin: "",
        ignore: ["build/**"],
      })
    ).toEqual({
      frontend: {
        githubUrl: "https://github.com/org/the-app.git",
        startCommand: "",
        origin: "",
        ignore: ["build/**"],
      },
    });
  });
```

`throws SETTINGS_INVALID when required frontend fields are empty`는 `githubUrl: ""`만 거절하면 된다. start/origin이 채워진 기존 케이스는 유지하거나 `githubUrl` 빈 값 테스트로 이름을 맞춘다.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/config-io.test.ts`

Expected: FAIL — missing start/origin still throws, empty origin is kept as the previous value

- [ ] **Step 3: Write minimal implementation**

`parseSharedSettings`:

```ts
  if (!isNonEmptyString(frontend.githubUrl)) invalid();
  const ignore = Array.isArray(frontend.ignore)
    ? frontend.ignore.filter((item): item is string => typeof item === "string")
    : [];
  return {
    frontend: {
      githubUrl: frontend.githubUrl,
      startCommand: typeof frontend.startCommand === "string" ? frontend.startCommand : "",
      origin: typeof frontend.origin === "string" ? frontend.origin : "",
      ignore,
    },
  };
```

`startCommand`/`origin`의 `isNonEmptyString` 필수 검사를 제거한다.

`mergeSharedSettingsPatch`:

```ts
      githubUrl: isNonEmptyString(patch.githubUrl) ? patch.githubUrl : current.frontend.githubUrl,
      startCommand: typeof patch.startCommand === "string" ? patch.startCommand : current.frontend.startCommand,
      origin: typeof patch.origin === "string" ? patch.origin : current.frontend.origin,
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/config-io.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/main/config-io.ts tests/unit/config-io.test.ts
git commit -m "feat: allow empty startCommand and origin in settings"
```

---

### Task 3: Start 활성 조건

**Files:**
- Modify: `src/shared/workbench-state.ts`
- Modify: `src/renderer/App.tsx` — `startEnabled` / `visibleGuideCommands` 호출부
- Test: `tests/unit/workbench-state.test.ts`

**Interfaces:**
- Consumes: 없음
- Produces:
  - `startEnabled(input: { hasWorkspace: boolean; startCommand: string; origin: string }): boolean`
  - `visibleGuideCommands`에 `startCommand?: string`, `origin?: string` 추가. `start-server`는 `startEnabled`가 true일 때만.

- [ ] **Step 1: Write the failing test**

`tests/unit/workbench-state.test.ts`의 `startEnabled`와 start 명령 테스트를 교체:

```ts
describe("startEnabled", () => {
  it("requires workspace, startCommand, and origin", () => {
    expect(startEnabled({ hasWorkspace: false, startCommand: "npm run dev", origin: "http://localhost:1" })).toBe(false);
    expect(startEnabled({ hasWorkspace: true, startCommand: "", origin: "http://localhost:1" })).toBe(false);
    expect(startEnabled({ hasWorkspace: true, startCommand: "npm run dev", origin: "" })).toBe(false);
    expect(startEnabled({ hasWorkspace: true, startCommand: "npm run dev", origin: "http://localhost:1" })).toBe(true);
  });
});
```

`visibleGuideCommands` 워크스페이스 있음 테스트에 `startCommand: "npm run dev"`, `origin: "http://localhost:1"`을 넣는다. 추가:

```ts
  it("hides start-server when command or origin is empty", () => {
    const ids = visibleGuideCommands({
      hasWorkspace: true,
      settingsOpen: false,
      serverRunning: false,
      startCommand: "",
      origin: "",
    }).map((c) => c.id);
    expect(ids).not.toContain("start-server");
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/workbench-state.test.ts`

Expected: FAIL — `startEnabled(true)` 시그니처/동작이 옛 것과 다름

- [ ] **Step 3: Write minimal implementation**

```ts
export function startEnabled(input: {
  hasWorkspace: boolean;
  startCommand: string;
  origin: string;
}): boolean {
  return input.hasWorkspace && input.startCommand.length > 0 && input.origin.length > 0;
}
```

`visibleGuideCommands` input에 `startCommand?: string`, `origin?: string`을 더하고 필터에:

```ts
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
```

`App.tsx`:

```ts
        serverEnabled={startEnabled({
          hasWorkspace,
          startCommand: settingsValues.startCommand,
          origin: settingsValues.origin,
        })}
```

`rankGuideItems`에 넘기는 `visibleGuideCommands`에도 같은 `startCommand` / `origin`을 넣는다.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/workbench-state.test.ts`

Expected: PASS. 이어서 `npx vitest run` — `startEnabled` 호출부 컴파일 오류가 있으면 같은 커밋에서 `App.tsx`를 고친다.

- [ ] **Step 5: Commit**

```bash
git add src/shared/workbench-state.ts src/renderer/App.tsx tests/unit/workbench-state.test.ts
git commit -m "feat: enable Start only when command and origin exist"
```

---

### Task 4: Frontend 파일 목록

**Files:**
- Create: `src/main/frontend-tree.ts`
- Test: `tests/unit/frontend-tree.test.ts`

**Interfaces:**
- Consumes: `isProjectSource(relPath: string, ignoreGlobs: string[]): boolean` from `src/shared/source-filter.ts`, `toPosix` from `src/shared/path-mirror.ts`
- Produces: `listFrontendFiles(root: string, ignore: string[]): string[]`

- [ ] **Step 1: Write the failing test**

```ts
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { listFrontendFiles } from "../../src/main/frontend-tree";

describe("listFrontendFiles", () => {
  it("lists project sources and skips node_modules, git, binaries, and ignore", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-ft-"));
    mkdirSync(join(root, "src"), { recursive: true });
    mkdirSync(join(root, "node_modules", "x"), { recursive: true });
    mkdirSync(join(root, ".git"), { recursive: true });
    writeFileSync(join(root, "index.html"), "<html></html>");
    writeFileSync(join(root, "src", "Home.tsx"), "export {}");
    writeFileSync(join(root, "src", "logo.png"), "x");
    writeFileSync(join(root, "skip.ts"), "export {}");
    writeFileSync(join(root, "node_modules", "x", "a.js"), "1");
    writeFileSync(join(root, ".git", "config"), "1");
    expect(listFrontendFiles(root, ["skip.ts"]).sort()).toEqual(["index.html", "src/Home.tsx"]);
  });

  it("returns [] when the root is missing", () => {
    expect(listFrontendFiles(join(tmpdir(), "omn-missing-fe"), [])).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/frontend-tree.test.ts`

Expected: FAIL with cannot find module

- [ ] **Step 3: Write minimal implementation**

```ts
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { toPosix } from "../shared/path-mirror";
import { isProjectSource } from "../shared/source-filter";

export function listFrontendFiles(root: string, ignore: string[]): string[] {
  if (!root || !existsSync(root)) return [];
  const out: string[] = [];
  const walk = (dir: string): void => {
    let names: string[] = [];
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names) {
      if (name === ".git" || name === "node_modules") continue;
      const abs = join(dir, name);
      let st;
      try {
        st = statSync(abs);
      } catch {
        continue;
      }
      if (st.isDirectory()) walk(abs);
      else {
        const rel = toPosix(relative(root, abs));
        if (isProjectSource(rel, ignore)) out.push(rel);
      }
    }
  };
  walk(root);
  return out;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/frontend-tree.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/main/frontend-tree.ts tests/unit/frontend-tree.test.ts
git commit -m "feat: list frontend files for the Files rail"
```

---

### Task 5: 통합 안내 Source 행

**Files:**
- Modify: `src/shared/quick-guide.ts`
- Test: `tests/unit/quick-guide.test.ts`

**Interfaces:**
- Consumes: 기존 `fileScore`, `GuideRun` `{ type: "page"; path: string }`
- Produces: `GuideKind`에 `"source"` 추가. `GuideInput.sources: string[]`. 입력 시 Source 점수는 File과 동일. 빈 입력에는 Source 없음. 같은 경로 recent Page와 겹치면 Source만.

- [ ] **Step 1: Write the failing test**

`input()` 헬퍼에 `sources: []`를 넣는다.

추가:

```ts
  it("ranks frontend sources and omits them on empty query", () => {
    expect(rankGuideItems(input({ sources: ["src/pages/Home.tsx"] })).some((item) => item.kind === "source")).toBe(
      false
    );
    const items = rankGuideItems(
      input({
        query: "Home",
        sources: ["src/pages/Home.tsx", "src/pages/HomePage.tsx"],
        recents: { docs: [], pages: ["/src/pages/Home.tsx"] },
        files: [],
        commands: [],
      })
    );
    expect(items.filter((item) => item.kind === "source")).toHaveLength(2);
    expect(items.filter((item) => item.kind === "page")).toHaveLength(0);
    expect(items[0]).toMatchObject({
      kind: "source",
      label: "Home.tsx",
      score: 100,
      run: { type: "page", path: "/src/pages/Home.tsx" },
    });
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/quick-guide.test.ts`

Expected: FAIL — `sources` / `source` kind 없음

- [ ] **Step 3: Write minimal implementation**

`GuideKind`에 `"source"`를 추가. `GuideInput`에 `sources: string[]`.

`rankGuideItems` 입력 분기, File 루프 뒤에:

```ts
  const sourceSet = new Set(input.sources.map((rel) => `/${rel.replace(/^\/+/, "")}`));
  for (const relPath of input.sources) {
    const score = fileScore(relPath, q);
    if (score == null) continue;
    const path = `/${relPath.replace(/^\/+/, "")}`;
    items.push({
      id: `source:${relPath}`,
      kind: "source",
      label: basename(relPath),
      detail: relPath,
      score,
      run: { type: "page", path },
    });
  }
  for (const path of input.recents.pages) {
    if (!includes(path, q)) continue;
    if (sourceSet.has(path) || sourceSet.has(normalizePagePathSafe(path))) continue;
    items.push({
      id: `page:${path}`,
      kind: "page",
      label: path,
      score: 70,
      run: { type: "page", path },
    });
  }
```

`normalizePagePathSafe`는 이 파일 안에서 `path.startsWith("/") ? path : \`/${path}\``로 둔다. 빈 입력 분기는 `sources`를 넣지 않는다. 기존 recent pages 루프를 위 중복 제거 버전으로 교체한다.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/quick-guide.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/shared/quick-guide.ts tests/unit/quick-guide.test.ts
git commit -m "feat: rank frontend files as Source guide rows"
```

---

### Task 6: 페이지 세션 파일 로드

**Files:**
- Modify: `src/main/page-session.ts`
- Test: `tests/unit/page-target.test.ts`에 이미 `planSessionLoad`이 있음. 이 태스크는 세션이 그 결과를 쓰는지에 대한 단위를 `tests/unit/page-session-load.test.ts`에 둔다 — Electron 뷰 없이 로드 계획만 검증하면 Task 1과 겹치므로, 여기서는 `PageSessionManager`가 `planSessionLoad` / `mergeLoadedSources`를 호출하도록 연결하고, CDP `onSources`가 forced source를 지우지 않는지 함수 레벨로 고정한다.

**Interfaces:**
- Consumes: `planSessionLoad`, `mergeLoadedSources`, `normalizePagePath` from `src/shared/page-target.ts`
- Produces: `PageSessionManager` constructor `(onSources, onError?)`. `setPath` 후 `session.path`는 `displayPath`. `kind === "file"`이면 즉시 `onSources(id, [sourceRel])`. CDP 콜백은 `mergeLoadedSources(forced, cdp)`. `error`면 `onError` 후 로드하지 않음. `loadURL` reject면 `onError(id, "load-failed")`.

- [ ] **Step 1: Write the failing test**

Task 1의 `planSessionLoad`이 이미 계약을 고정한다. 추가로 `tests/unit/page-session-load.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { mergeLoadedSources } from "../../src/shared/page-target";

describe("CDP merge contract used by PageSessionManager", () => {
  it("keeps the opened file when CDP emits later", () => {
    const emit = vi.fn();
    const forced = "src/pages/Home.tsx";
    emit(mergeLoadedSources(forced, []));
    emit(mergeLoadedSources(forced, ["src/pages/Home.tsx", "src/main.tsx"]));
    expect(emit.mock.calls[0]?.[0]).toEqual(["src/pages/Home.tsx"]);
    expect(emit.mock.calls[1]?.[0]).toEqual(["src/pages/Home.tsx", "src/main.tsx"]);
  });
});
```

이 테스트는 구현 전에도 통과할 수 있다. **실패를 만들려면** `page-session.ts`에서 `load`가 아직 `joinOriginPath`만 쓰는지 확인하는 스모크를 두지 말고, Step 3에서 `load`/`setPath`/`attachCdp`를 교체한 뒤 `npx vitest run tests/unit/page-target.test.ts tests/unit/page-session-load.test.ts`로 회귀를 본다. 구현 누락의 실패는 Task 9 E2E가 잡는다.

구현 연결이 이 태스크의 본체다. `load`가 `this.origin`만 보면 파일 모드가 동작하지 않는다.

- [ ] **Step 2: Confirm current load ignores files**

`src/main/page-session.ts`의 `private load`가 `joinOriginPath(this.origin, session.path)`만 호출하는지 읽는다. origin이 비면 return. 이게 현재 실패 지점이다.

- [ ] **Step 3: Write minimal implementation**

`PageSessionManager`:

```ts
type Session = {
  id: string;
  path: string;
  view: WebContentsView;
  sources: string[];
  forcedSource: string | null;
  detachCdp: (() => void) | null;
};

export class PageSessionManager {
  constructor(
    private onSources: (pageId: string, sources: string[]) => void,
    private onError: ((pageId: string, reason: "outside-root" | "no-target" | "load-failed") => void) | null = null
  ) {}
```

`add` 세션 초기값에 `forcedSource: null`.

`setPath`:

```ts
  setPath(id: string, path: string): void {
    const session = this.sessions.get(id);
    if (!session) return;
    session.sources = [];
    session.forcedSource = null;
    session.path = path;
    this.load(session);
  }
```

`attachCdp`의 `onSources`:

```ts
      onSources: (sources) => {
        session.sources = mergeLoadedSources(session.forcedSource, sources);
        this.onSources(session.id, session.sources);
      },
```

`load`:

```ts
  private load(session: Session): void {
    const plan = planSessionLoad({
      frontendRoot: this.frontendRoot,
      path: session.path,
      origin: this.origin,
    });
    session.path = plan.displayPath;
    session.forcedSource = plan.forcedSource;
    if (plan.error) {
      session.sources = [];
      this.onError?.(session.id, plan.error);
      return;
    }
    if (plan.forcedSource) {
      session.sources = mergeLoadedSources(plan.forcedSource, []);
      this.onSources(session.id, session.sources);
    }
    if (!plan.loadUrl) return;
    void session.view.webContents.loadURL(plan.loadUrl).then(
      () => {},
      () => this.onError?.(session.id, "load-failed")
    );
  }
```

`add`에서 `if (this.origin) this.load(session)`을 `this.load(session)`으로 바꾼다. origin이 없어도 파일이면 로드해야 한다.

- [ ] **Step 4: Run unit tests**

Run: `npx vitest run tests/unit/page-target.test.ts tests/unit/page-session-load.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/main/page-session.ts tests/unit/page-session-load.test.ts
git commit -m "feat: load file:// pages and keep the opened source"
```

---

### Task 7: IPC · preload

**Files:**
- Modify: `src/main/index.ts`
- Modify: `src/preload/index.ts`
- Modify: `src/renderer/main.tsx`
- Test: `tests/integration/ipc-channels.test.ts`

**Interfaces:**
- Consumes: `listFrontendFiles`, `PageSessionManager` `onError`, `get(id)?.path`
- Produces:
  - `frontend:tree` → `string[]` (`frontendPath` 없거나 실패면 `[]`)
  - `events:page-error` `{ pageId: string; reason: "outside-root" | "no-target" | "load-failed" }`
  - `page:setPath` → `{ path: string }`
  - `window.api.frontend.tree(): Promise<string[]>`
  - `server:start`는 `startCommand` 또는 `origin`이 비면 throw `NO_SERVER_CONFIG`

- [ ] **Step 1: Write the failing test**

`tests/integration/ipc-channels.test.ts`의 `EXPECTED_CHANNELS`에 `"frontend:tree"`, `"events:page-error"`를 추가한다 (`docs:tree` 다음, `events:sources` 근처에 넣되 preload 배열 순서와 같게).

preload 배열 끝 또는 `docs:tree` 다음에 `frontend:tree`를 두고, events 목록에 `events:page-error`를 둔다. 테스트는 두 배열이 같아야 하므로 **같은 순서로** 고친다.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/integration/ipc-channels.test.ts`

Expected: FAIL — arrays differ

- [ ] **Step 3: Write minimal implementation**

`src/preload/index.ts` `API_CHANNELS`에 `frontend:tree`, `events:page-error`를 넣고:

```ts
  frontend: {
    tree: () => invoke("frontend:tree") as Promise<string[]>,
  },
```

`src/renderer/main.tsx` `Window.api`에:

```ts
      frontend: {
        tree: () => Promise<string[]>;
      };
```

`page.setPath` 타입을 `Promise<{ path: string }>`로 바꾼다.

`src/main/index.ts`:

```ts
import { listFrontendFiles } from "./frontend-tree";

const pages = new PageSessionManager(
  (pageId, sources) => {
    handleCollectedSources(pageId, sources);
  },
  (pageId, reason) => {
    send("events:page-error", { pageId, reason });
  }
);
```

```ts
  ipcMain.handle("page:setPath", async (_event, id: string, path: string) => {
    pages.setPath(id, path);
    return { path: pages.get(id)?.path ?? path };
  });

  ipcMain.handle("frontend:tree", async () => {
    if (!local?.frontendPath) return [];
    try {
      return listFrontendFiles(local.frontendPath, shared?.frontend.ignore ?? []);
    } catch {
      return [];
    }
  });
```

`server:start` 맨 위:

```ts
    if (!shared.frontend.startCommand || !shared.frontend.origin) {
      throw new Error("NO_SERVER_CONFIG");
    }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/integration/ipc-channels.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/main/index.ts src/preload/index.ts src/renderer/main.tsx tests/integration/ipc-channels.test.ts
git commit -m "feat: add frontend tree and page-error IPC"
```

---

### Task 8: 셸 UI 연결

**Files:**
- Modify: `src/renderer/components/BrowserPane.tsx`
- Modify: `src/renderer/components/WorkspaceRail.tsx`
- Modify: `src/renderer/App.tsx`
- Test: 단위 컴포넌트 테스트는 없음. `npx tsc --noEmit`과 기존 `npx vitest run`으로 타입·회귀를 본다.

**Interfaces:**
- Consumes: `window.api.frontend.tree`, `events:page-error`, `page.setPath` → `{ path }`, `rankGuideItems` `sources`, Task 3 `startEnabled`
- Produces: Files 레일 Frontend/Docs 섹션, 주소창 에러, 안내 Source 행이 페이지를 염

- [ ] **Step 1: Write the failing UI contract as assertions in the components**

이 태스크는 DOM testid가 스펙이다. 구현 전에 `WorkspaceRail`에 `frontend-tree`가 없음을 확인한다.

- [ ] **Step 2: Confirm missing testids**

`rg frontend-tree src/renderer` → no matches. 이게 실패 상태다.

- [ ] **Step 3: Write minimal implementation**

`BrowserPane.tsx` props에 `error: string | null`을 추가하고 input 아래에:

```tsx
      {props.error ? <p data-testid="page-error">{props.error}</p> : null}
```

에러 문구:

- `outside-root` → `Path is outside the frontend folder`
- `no-target` → `Not a frontend file and no server origin`
- `load-failed` → `Failed to load page`

`WorkspaceRail.tsx`:

```tsx
export function WorkspaceRail(props: {
  panel: RailPanel | null;
  onPanelChange: (panel: RailPanel | null) => void;
  onOpenFrontend?: (relPath: string) => void;
}) {
```

`files` 패널:

```tsx
          {panel === "files" && (
            <>
              <div data-testid="frontend-tree">
                <p>Frontend</p>
                <ul className="rail-file-list">
                  {frontendFiles.map((rel) => (
                    <li key={rel}>
                      <button
                        type="button"
                        data-testid="frontend-file"
                        data-rel={rel}
                        onClick={() => props.onOpenFrontend?.(`/${rel}`)}
                      >
                        {rel}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <div data-testid="docs-tree">
                <p>Docs</p>
                <ul className="rail-file-list">
                  {files.map((rel) => (
                    <li key={rel}>{rel}</li>
                  ))}
                </ul>
              </div>
            </>
          )}
```

`frontendFiles` state. `panel === "files"`일 때 `window.api.frontend.tree()`를 호출해 채운다 (`docs.tree`와 같이).

`App.tsx`:

- `pageError` state (`string | null`). `setActivePath` 시작 시 null.
- `events:page-error`에서 `payload.pageId === activeId`이면 reason을 위 문구로 저장.
- `setActivePath`가 `page.setPath` 결과를 받아 `path`를 탭에 반영:

```ts
  async function setActivePath(path: string): Promise<void> {
    const id = activeIdRef.current;
    setPageError(null);
    setPages((current) => current.map((page) => (page.id === id ? { ...page, path } : page)));
    const result = await window.api.page.setPath(id, path);
    const rec = result && typeof result === "object" ? (result as { path?: string }) : null;
    if (typeof rec?.path === "string" && rec.path !== path) {
      setPages((current) => current.map((page) => (page.id === id ? { ...page, path: rec.path as string } : page)));
    }
    if (path !== "/") {
      void window.api.recents.add("page", typeof rec?.path === "string" ? rec.path : path);
    }
  }
```

- guide `rankGuideItems`에 `sources`를 넣는다. guide effect에서 `window.api.frontend.tree()`를 docs tree와 같이 불러 `string[]`로 필터한다.
- `BrowserPane`에 `error={pageError}` .
- `WorkspaceRail`에 `onOpenFrontend={(path) => { backToWorkbench(); void setActivePath(path); }}`.

- [ ] **Step 4: Typecheck and unit tests**

Run: `npx tsc --noEmit && npx vitest run`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/renderer/App.tsx src/renderer/components/BrowserPane.tsx src/renderer/components/WorkspaceRail.tsx
git commit -m "feat: open frontend files from the rail, guide, and address bar"
```

---

### Task 9: E2E 파일 모드

**Files:**
- Create: `tests/e2e/file-mode.spec.ts`
- Modify: `tests/e2e/helpers.ts` — `completeWizard`가 빈 command/origin을 넣을 수 있게 이미 `overrides`가 있음. 파일 모드용 헬퍼는 스펙대로 서버를 켜지 않는다.

**Interfaces:**
- Consumes: Task 8 testid, `completeWizard`, `setPagePath`, `waitForMissingMains`, `acceptMains`
- Produces: 서버 없이 HTML/TSX → md, `/home` 에러, 안내 Source, 기존 Start → `/` 시나리오는 기존 spec 파일이 담당

- [ ] **Step 1: Write the failing E2E tests**

```ts
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  acceptMains,
  cleanupTemp,
  completeWizard,
  createTempWorkspace,
  launchApp,
  setPagePath,
  waitForConfigFiles,
  waitForMissingMains,
} from "./helpers";

test("opens index.html without a server and can create the mirrored main", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs, { startCommand: "", origin: "" });
    await waitForConfigFiles(dirs.docs);
    await setPagePath(page, "/index.html");
    await waitForMissingMains(page, ["index.html"]);
    await acceptMains(page);
    expect(existsSync(join(dirs.docs, "index.md"))).toBe(true);
    expect(readFileSync(join(dirs.docs, "index.md"), "utf8")).toContain("source: index.html");
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("opens a tsx file from the frontend tree", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs, { startCommand: "", origin: "" });
    await waitForConfigFiles(dirs.docs);
    await page.getByTestId("rail-files").click();
    await page.locator('[data-testid="frontend-file"][data-rel="src/pages/Home.tsx"]').click();
    await waitForMissingMains(page);
    await expect(page.getByTestId("path-input")).toHaveValue("/src/pages/Home.tsx");
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("shows page-error for a missing path without origin", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs, { startCommand: "", origin: "" });
    await waitForConfigFiles(dirs.docs);
    await setPagePath(page, "/home");
    await expect(page.getByTestId("page-error")).toBeVisible();
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("quick guide Source opens a frontend file", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs, { startCommand: "", origin: "" });
    await waitForConfigFiles(dirs.docs);
    await page.getByTestId("title-guide").click();
    await page.getByTestId("quick-guide-input").fill("Home.tsx");
    await page.locator('[data-testid="quick-guide-item"][data-kind="source"]').first().click();
    await expect(page.getByTestId("path-input")).toHaveValue("/src/pages/Home.tsx");
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});
```

기존 `tests/e2e/shell.spec.ts` / 서버 spec은 수정하지 않는다. Start → `/`는 루트를 파일 인덱스로 보지 않으므로 그대로 HTTP다.

- [ ] **Step 2: Run E2E to verify they fail**

Run: `npx playwright test tests/e2e/file-mode.spec.ts`

Expected: FAIL — wizard may succeed but path/tree/guide/error testids or missing-mains for `index.html` are absent if earlier tasks were skipped. 이 태스크를 순서대로 실행하면 구현이 이미 있으므로 PASS할 수 있다. 실패하면 Task 6–8 연결을 고친다.

- [ ] **Step 3: Fix gaps if tests fail**

흔한 구멍:

- `completeWizard` 후 설정 화면이 열려 있으면 `path-input`이 없음 → `page-tab` 클릭 또는 Back으로 워크벤치로 돌아간다. 실패하면 각 테스트 앞줄에 `await page.getByTestId("page-tab").click()`을 넣는다.
- `events:missing-mains`가 파일 소스 즉시 emit에서 안 뜨면 `handleCollectedSources`가 빈 배열을 무시하는지 `src/main/index.ts`를 확인한다. 연 파일 하나면 대화상자가 떠야 한다.
- Settings create가 빈 origin을 거절하면 `SettingsView` 제출 검증을 제거한다. 빈 문자열을 그대로 `workspace:new`에 넘긴다.

- [ ] **Step 4: Run E2E and unit suite**

Run: `npx vitest run && npx playwright test tests/e2e/file-mode.spec.ts`

Expected: PASS

기존 서버 E2E도 한 번:

Run: `npx playwright test tests/e2e/shell.spec.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add tests/e2e/file-mode.spec.ts tests/e2e/helpers.ts src/renderer/components/SettingsView.tsx
git commit -m "test: cover file-mode routing without a frontend server"
```

`SettingsView`를 안 바꿨으면 커밋에서 뺀다.

---
