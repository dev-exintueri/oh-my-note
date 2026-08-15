# VS Code 셸 · 설정 · 통합 안내 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** my-app-note 작업 화면을 VS Code Dark Modern 크롬으로 맞추고, 설정을 가운데 전용 화면으로 분리하며, 문서 이름·본문·명령·최근 경로를 한 목록에서 고르는 통합 안내를 넣는다.

**Architecture:** 순수 로직(테마, 최근 항목, 안내 랭킹, 설정 모드)은 `src/shared`에 둔다. Main은 prefs·검색·폴더 고르기·네이티브 메뉴·IPC를 맡고, Renderer는 기존 패널을 셸로 감싼다. `menu:command`는 기존 preload 규칙에 맞춰 `events:menu-command`로 보낸다.

**Tech Stack:** Electron, TypeScript, React 18, CSS 변수, Vitest, Playwright Electron.

## Global Constraints

- 창 제목·앱 표시 이름: `my-app-note`.
- 기본 테마: `dark` (Dark Modern). 설정에서 `light` / `system` 변경 가능.
- 테마 저장: `userData/preferences.json`의 `theme`. 워크스페이스가 있으면 `settings.local.json`의 `ui.theme`에도 같은 값. 둘 다 있으면 userData가 이긴다.
- 설정 화면은 가운데만 교체. 타이틀바·액티비티 바·상태 바는 유지. 워크스페이스 없으면 닫지 않음.
- New/Open은 File 메뉴와 웰컴 버튼. 타이틀바에는 Start/Stop + 검색 상자 + 톱니바퀴만.
- `Cmd+P`와 `Cmd+Shift+P`는 같은 통합 안내. prefix 없음. 본문 검색은 문서 `.md`만. `.git` / `.config` 제외.
- 최근 항목: `ui.recents.docs` / `ui.recents.pages`, 각 최대 20, 중복 없이 최신이 앞.
- 마법사 필드 `data-testid`는 유지: `wizard-github`, `wizard-start`, `wizard-origin`, `wizard-frontend`, `wizard-submit`.
- 새 testid: `settings-view`, `title-settings`, `welcome-new`, `welcome-open`, `quick-guide`. 레일 testid(`rail-files` 등)와 `title-server`는 유지.
- 기존 E2E 시나리오 1–9는 통과해야 한다. 마법사만 웰컴 → 설정 폼으로 이동.
- GitHub PR/이슈, 검색 인덱스, prefix 팔레트, 줄 점프 하이라이트는 만들지 않는다.
- Node 20+, npm, 시스템 `git`.

## File Structure

```
src/shared/theme.ts                 # ThemePref, resolveTheme
src/shared/recents.ts               # parse/add, 20개 제한
src/shared/ui-settings.ts           # ui.theme / recents + 모르는 키 유지
src/shared/quick-guide.ts           # rankGuideItems
src/shared/workbench-state.ts       # settingsMode, 안내 명령 목록
src/shared/settings-form.ts         # ignore 줄 파싱
src/shared/types.ts                 # ThemePref re-export만 필요하면 유지
src/main/vault-md.ts                # listVaultMarkdown (index에서 이동)
src/main/docs-search.ts             # searchMarkdown
src/main/app-prefs.ts               # userData preferences.json
src/main/app-menu.ts                # 네이티브 메뉴
src/main/git-docs.ts                # status에 branch 추가
src/main/index.ts                   # IPC, titleBarStyle, pickNew
src/preload/index.ts
src/renderer/main.tsx               # window.api 타입
src/renderer/styles.css             # VS Code 토큰
src/renderer/App.tsx
src/renderer/components/TitleBar.tsx
src/renderer/components/SettingsView.tsx
src/renderer/components/QuickGuide.tsx
src/renderer/components/StatusBar.tsx
src/renderer/components/WorkspaceRail.tsx
tests/unit/theme.test.ts
tests/unit/recents.test.ts
tests/unit/ui-settings.test.ts
tests/unit/quick-guide.test.ts
tests/unit/workbench-state.test.ts
tests/unit/settings-form.test.ts
tests/unit/docs-search.test.ts
tests/unit/app-prefs.test.ts
tests/integration/ipc-channels.test.ts
tests/integration/git-docs.test.ts
tests/e2e/helpers.ts
tests/e2e/shell.spec.ts
```

---

### Task 1: 테마 해석

**Files:**
- Create: `src/shared/theme.ts`
- Test: `tests/unit/theme.test.ts`

**Interfaces:**
- Consumes: 없음
- Produces: `ThemePref`, `ThemeResolved`, `isThemePref(value: unknown): value is ThemePref`, `resolveTheme(pref: ThemePref, systemPrefersDark: boolean): ThemeResolved`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { isThemePref, resolveTheme } from "../../src/shared/theme";

describe("isThemePref", () => {
  it("accepts dark, light, system", () => {
    expect(isThemePref("dark")).toBe(true);
    expect(isThemePref("light")).toBe(true);
    expect(isThemePref("system")).toBe(true);
    expect(isThemePref("Dark Modern")).toBe(false);
    expect(isThemePref(null)).toBe(false);
  });
});

describe("resolveTheme", () => {
  it("returns dark or light as-is", () => {
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("light", true)).toBe("light");
  });

  it("maps system to the OS preference", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/theme.test.ts`
Expected: FAIL — cannot find module `../../src/shared/theme`

- [ ] **Step 3: Write minimal implementation**

```ts
export type ThemePref = "dark" | "light" | "system";
export type ThemeResolved = "dark" | "light";

export function isThemePref(value: unknown): value is ThemePref {
  return value === "dark" || value === "light" || value === "system";
}

export function resolveTheme(pref: ThemePref, systemPrefersDark: boolean): ThemeResolved {
  if (pref === "system") return systemPrefersDark ? "dark" : "light";
  return pref;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/theme.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add tests/unit/theme.test.ts src/shared/theme.ts
git commit -m "feat: resolve dark, light, and system theme"
```

---

### Task 2: 최근 문서·페이지

**Files:**
- Create: `src/shared/recents.ts`
- Test: `tests/unit/recents.test.ts`

**Interfaces:**
- Consumes: 없음
- Produces: `Recents`, `RECENTS_LIMIT` (20), `emptyRecents()`, `parseRecents(raw: unknown): Recents`, `addRecent(list: string[], value: string, limit?: number): string[]`, `addRecentDoc(recents: Recents, relPath: string): Recents`, `addRecentPage(recents: Recents, path: string): Recents`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { addRecent, addRecentDoc, emptyRecents, parseRecents, RECENTS_LIMIT } from "../../src/shared/recents";

describe("addRecent", () => {
  it("inserts at the front, drops duplicates, and caps at 20", () => {
    expect(addRecent(["b", "c"], "a")).toEqual(["a", "b", "c"]);
    expect(addRecent(["a", "b"], "b")).toEqual(["b", "a"]);
    const many = Array.from({ length: 25 }, (_, i) => `f${i}`);
    const next = addRecent(many, "new");
    expect(next[0]).toBe("new");
    expect(next).toHaveLength(RECENTS_LIMIT);
    expect(next).not.toContain("f24");
  });
});

describe("parseRecents", () => {
  it("returns empty arrays for junk and keeps valid strings", () => {
    expect(parseRecents(null)).toEqual({ docs: [], pages: [] });
    expect(parseRecents({ docs: ["Home.md", 1], pages: ["/x"] })).toEqual({
      docs: ["Home.md"],
      pages: ["/x"],
    });
  });
});

describe("addRecentDoc", () => {
  it("updates only docs", () => {
    const start = emptyRecents();
    const next = addRecentDoc(start, "src/Home.md");
    expect(next.docs).toEqual(["src/Home.md"]);
    expect(next.pages).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/recents.test.ts`
Expected: FAIL — cannot find module

- [ ] **Step 3: Write minimal implementation**

```ts
export type Recents = { docs: string[]; pages: string[] };

export const RECENTS_LIMIT = 20;

export function emptyRecents(): Recents {
  return { docs: [], pages: [] };
}

function asStringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export function parseRecents(raw: unknown): Recents {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return emptyRecents();
  const rec = raw as Record<string, unknown>;
  return { docs: asStringList(rec.docs), pages: asStringList(rec.pages) };
}

export function addRecent(list: string[], value: string, limit = RECENTS_LIMIT): string[] {
  return [value, ...list.filter((item) => item !== value)].slice(0, limit);
}

export function addRecentDoc(recents: Recents, relPath: string): Recents {
  return { ...recents, docs: addRecent(recents.docs, relPath) };
}

export function addRecentPage(recents: Recents, path: string): Recents {
  return { ...recents, pages: addRecent(recents.pages, path) };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/recents.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add tests/unit/recents.test.ts src/shared/recents.ts
git commit -m "feat: cap recent docs and page paths at 20"
```

---

### Task 3: 통합 안내 랭킹

**Files:**
- Create: `src/shared/quick-guide.ts`
- Test: `tests/unit/quick-guide.test.ts`

**Interfaces:**
- Consumes: `Recents` from `src/shared/recents.ts`
- Produces: `GuideKind`, `GuideRun`, `GuideItem`, `GuideCommand`, `GuideInput`, `rankGuideItems(input: GuideInput): GuideItem[]` (최대 50)

점수: basename 정확 100, basename 접두 80, 경로 포함 60, 페이지 path 포함 70, 명령 접두 55, 명령 포함 40, 본문 30. 빈 입력은 pages → docs → commands. 같은 문서의 File/Recent는 File만(입력 있을 때) 또는 Recent만(빈 입력). Text는 File과 공존.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { rankGuideItems, type GuideInput } from "../../src/shared/quick-guide";

const commands = [
  { id: "settings", label: "Settings" },
  { id: "start-server", label: "Start Server" },
  { id: "show-files", label: "Show Files" },
];

function input(partial: Partial<GuideInput>): GuideInput {
  return {
    query: "",
    files: [],
    textHits: [],
    recents: { docs: [], pages: [] },
    commands,
    ...partial,
  };
}

describe("rankGuideItems", () => {
  it("orders empty query as pages, docs, then commands", () => {
    const items = rankGuideItems(
      input({
        recents: { docs: ["b.md", "a.md"], pages: ["/home", "/x"] },
      })
    );
    expect(items.map((item) => item.kind)).toEqual([
      "page",
      "page",
      "recent",
      "recent",
      "command",
      "command",
      "command",
    ]);
    expect(items[0]?.run).toEqual({ type: "page", path: "/home" });
    expect(items[2]?.run).toEqual({ type: "doc", relPath: "b.md" });
  });

  it("scores basename exact above prefix and drops non-matches", () => {
    const items = rankGuideItems(
      input({
        query: "Home",
        files: ["src/Home.md", "src/HomePage.md", "other.md"],
        commands: [{ id: "settings", label: "Settings" }],
      })
    );
    expect(items.map((item) => item.label)).toEqual(["Home.md", "HomePage.md"]);
    expect(items[0]?.score).toBe(100);
    expect(items[1]?.score).toBe(80);
  });

  it("dedupes recent+file as file when querying, keeps text rows", () => {
    const items = rankGuideItems(
      input({
        query: "auth",
        files: ["concepts/auth.md"],
        recents: { docs: ["concepts/auth.md"], pages: [] },
        textHits: [{ relPath: "concepts/auth.md", line: 3, snippet: "login auth flow" }],
        commands: [],
      })
    );
    expect(items.filter((item) => item.kind === "file")).toHaveLength(1);
    expect(items.filter((item) => item.kind === "recent")).toHaveLength(0);
    expect(items.filter((item) => item.kind === "text")).toHaveLength(1);
  });

  it("caps at 50", () => {
    const files = Array.from({ length: 80 }, (_, i) => `n${i}.md`);
    expect(rankGuideItems(input({ query: "n", files }))).toHaveLength(50);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/quick-guide.test.ts`
Expected: FAIL — cannot find module

- [ ] **Step 3: Write minimal implementation**

```ts
import type { Recents } from "./recents";

export type GuideKind = "page" | "recent" | "file" | "text" | "command";

export type GuideRun =
  | { type: "page"; path: string }
  | { type: "doc"; relPath: string }
  | { type: "command"; id: string };

export type GuideItem = {
  id: string;
  kind: GuideKind;
  label: string;
  detail?: string;
  score: number;
  run: GuideRun;
};

export type GuideCommand = { id: string; label: string };

export type GuideInput = {
  query: string;
  files: string[];
  textHits: { relPath: string; line: number; snippet: string }[];
  recents: Recents;
  commands: GuideCommand[];
};

function basename(relPath: string): string {
  const parts = relPath.split("/");
  return parts[parts.length - 1] ?? relPath;
}

function stem(fileName: string): string {
  return fileName.replace(/\.md$/i, "");
}

function includes(hay: string, needle: string): boolean {
  return hay.toLowerCase().includes(needle.toLowerCase());
}

function starts(hay: string, needle: string): boolean {
  return hay.toLowerCase().startsWith(needle.toLowerCase());
}

function fileScore(relPath: string, query: string): number | null {
  const name = basename(relPath);
  const base = stem(name);
  if (base.toLowerCase() === query.toLowerCase() || name.toLowerCase() === query.toLowerCase()) {
    return 100;
  }
  if (starts(base, query) || starts(name, query)) return 80;
  if (includes(relPath, query)) return 60;
  return null;
}

export function rankGuideItems(input: GuideInput): GuideItem[] {
  const q = input.query.trim();
  const items: GuideItem[] = [];

  if (q.length === 0) {
    for (const path of input.recents.pages) {
      items.push({
        id: `page:${path}`,
        kind: "page",
        label: path,
        score: 0,
        run: { type: "page", path },
      });
    }
    for (const relPath of input.recents.docs) {
      items.push({
        id: `recent:${relPath}`,
        kind: "recent",
        label: basename(relPath),
        detail: relPath,
        score: 0,
        run: { type: "doc", relPath },
      });
    }
    for (const command of input.commands) {
      items.push({
        id: `cmd:${command.id}`,
        kind: "command",
        label: command.label,
        score: 0,
        run: { type: "command", id: command.id },
      });
    }
    return items.slice(0, 50);
  }

  for (const relPath of input.files) {
    const score = fileScore(relPath, q);
    if (score == null) continue;
    items.push({
      id: `file:${relPath}`,
      kind: "file",
      label: basename(relPath),
      detail: relPath,
      score,
      run: { type: "doc", relPath },
    });
  }
  for (const path of input.recents.pages) {
    if (!includes(path, q)) continue;
    items.push({
      id: `page:${path}`,
      kind: "page",
      label: path,
      score: 70,
      run: { type: "page", path },
    });
  }
  for (const relPath of input.recents.docs) {
    if (input.files.includes(relPath)) continue;
    const score = fileScore(relPath, q);
    if (score == null) continue;
    items.push({
      id: `recent:${relPath}`,
      kind: "recent",
      label: basename(relPath),
      detail: relPath,
      score,
      run: { type: "doc", relPath },
    });
  }
  for (const hit of input.textHits) {
    items.push({
      id: `text:${hit.relPath}:${hit.line}`,
      kind: "text",
      label: basename(hit.relPath),
      detail: hit.snippet,
      score: 30,
      run: { type: "doc", relPath: hit.relPath },
    });
  }
  for (const command of input.commands) {
    if (!includes(command.label, q)) continue;
    items.push({
      id: `cmd:${command.id}`,
      kind: "command",
      label: command.label,
      score: starts(command.label, q) ? 55 : 40,
      run: { type: "command", id: command.id },
    });
  }

  return items.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label)).slice(0, 50);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/quick-guide.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add tests/unit/quick-guide.test.ts src/shared/quick-guide.ts
git commit -m "feat: rank mixed quick-guide items"
```

---

### Task 4: ui 설정 파싱과 ignore 줄

**Files:**
- Create: `src/shared/ui-settings.ts`
- Create: `src/shared/settings-form.ts`
- Test: `tests/unit/ui-settings.test.ts`
- Test: `tests/unit/settings-form.test.ts`

**Interfaces:**
- Consumes: `ThemePref`, `isThemePref` from `src/shared/theme.ts`; `Recents`, `parseRecents` from `src/shared/recents.ts`
- Produces: `parseUiSettings(ui: Record<string, unknown>): { theme?: ThemePref; recents: Recents; extra: Record<string, unknown> }`, `writeUiSettings(current: Record<string, unknown>, patch: { theme?: ThemePref; recents?: Recents }): Record<string, unknown>`, `parseIgnoreText(text: string): string[]`, `formatIgnore(ignore: string[]): string`

- [ ] **Step 1: Write the failing tests**

```ts
// tests/unit/ui-settings.test.ts
import { describe, expect, it } from "vitest";
import { parseUiSettings, writeUiSettings } from "../../src/shared/ui-settings";

describe("parseUiSettings", () => {
  it("reads theme and recents and keeps unknown keys", () => {
    const parsed = parseUiSettings({
      theme: "light",
      recents: { docs: ["a.md"], pages: ["/"] },
      split: 0.4,
    });
    expect(parsed.theme).toBe("light");
    expect(parsed.recents).toEqual({ docs: ["a.md"], pages: ["/"] });
    expect(parsed.extra).toEqual({ split: 0.4 });
  });

  it("ignores invalid theme", () => {
    expect(parseUiSettings({ theme: "neon" }).theme).toBeUndefined();
  });
});

describe("writeUiSettings", () => {
  it("patches theme without dropping unknown keys", () => {
    expect(writeUiSettings({ split: 0.4, theme: "dark" }, { theme: "system" })).toEqual({
      split: 0.4,
      theme: "system",
    });
  });
});
```

```ts
// tests/unit/settings-form.test.ts
import { describe, expect, it } from "vitest";
import { formatIgnore, parseIgnoreText } from "../../src/shared/settings-form";

describe("parseIgnoreText", () => {
  it("drops blank lines and trims", () => {
    expect(parseIgnoreText("  dist/**  \n\n*.map\n")).toEqual(["dist/**", "*.map"]);
  });
});

describe("formatIgnore", () => {
  it("joins with newlines", () => {
    expect(formatIgnore(["a", "b"])).toBe("a\nb");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/ui-settings.test.ts tests/unit/settings-form.test.ts`
Expected: FAIL — cannot find modules

- [ ] **Step 3: Write minimal implementation**

```ts
// src/shared/ui-settings.ts
import { parseRecents, type Recents } from "./recents";
import { isThemePref, type ThemePref } from "./theme";

export function parseUiSettings(ui: Record<string, unknown>): {
  theme?: ThemePref;
  recents: Recents;
  extra: Record<string, unknown>;
} {
  const extra = { ...ui };
  delete extra.theme;
  delete extra.recents;
  return {
    theme: isThemePref(ui.theme) ? ui.theme : undefined,
    recents: parseRecents(ui.recents),
    extra,
  };
}

export function writeUiSettings(
  current: Record<string, unknown>,
  patch: { theme?: ThemePref; recents?: Recents }
): Record<string, unknown> {
  const next = { ...current };
  if (patch.theme !== undefined) next.theme = patch.theme;
  if (patch.recents !== undefined) next.recents = patch.recents;
  return next;
}
```

```ts
// src/shared/settings-form.ts
export function parseIgnoreText(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function formatIgnore(ignore: string[]): string {
  return ignore.join("\n");
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/unit/ui-settings.test.ts tests/unit/settings-form.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/shared/ui-settings.ts src/shared/settings-form.ts tests/unit/ui-settings.test.ts tests/unit/settings-form.test.ts
git commit -m "feat: parse ui settings and ignore globs"
```

---

### Task 5: 문서 md 검색과 vault 목록

**Files:**
- Create: `src/main/vault-md.ts`
- Create: `src/main/docs-search.ts`
- Modify: `src/main/index.ts` — `listVaultMarkdown`를 `vault-md.ts`에서 import
- Test: `tests/unit/docs-search.test.ts`

**Interfaces:**
- Consumes: `toPosix` from `src/shared/path-mirror.ts`
- Produces: `listVaultMarkdown(root: string): string[]` (`.git` / `node_modules` / `.config` 제외), `searchMarkdown(root: string, query: string): { relPath: string; line: number; snippet: string }[]` (빈 query는 `[]`, 파일당 첫 일치, snippet 80자, 읽기 실패는 skip)

- [ ] **Step 1: Write the failing test**

```ts
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { searchMarkdown } from "../../src/main/docs-search";
import { listVaultMarkdown } from "../../src/main/vault-md";

function vault(): string {
  const root = mkdtempSync(join(tmpdir(), "omn-search-"));
  mkdirSync(join(root, "src"), { recursive: true });
  mkdirSync(join(root, ".git"), { recursive: true });
  mkdirSync(join(root, ".config"), { recursive: true });
  writeFileSync(join(root, "src", "Home.md"), "# Home\nlogin AUTH flow\n");
  writeFileSync(join(root, ".git", "secret.md"), "auth hidden");
  writeFileSync(join(root, ".config", "notes.md"), "auth config");
  writeFileSync(join(root, "skip.bin"), "auth");
  return root;
}

describe("listVaultMarkdown", () => {
  it("lists md files and skips .git and .config", () => {
    const root = vault();
    expect(listVaultMarkdown(root)).toEqual(["src/Home.md"]);
  });
});

describe("searchMarkdown", () => {
  it("returns the first case-insensitive line hit and ignores skipped dirs", () => {
    const root = vault();
    expect(searchMarkdown(root, "")).toEqual([]);
    expect(searchMarkdown(root, "auth")).toEqual([
      { relPath: "src/Home.md", line: 2, snippet: "login AUTH flow" },
    ]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/docs-search.test.ts`
Expected: FAIL — cannot find module

- [ ] **Step 3: Write minimal implementation and move the walker**

`src/main/vault-md.ts`에 현재 `index.ts`의 `listVaultMarkdown` 본문을 옮긴다. `index.ts`는 `import { listVaultMarkdown } from "./vault-md"`만 쓴다.

```ts
// src/main/docs-search.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { listVaultMarkdown } from "./vault-md";

const SNIPPET = 80;

export function searchMarkdown(
  root: string,
  query: string
): { relPath: string; line: number; snippet: string }[] {
  const q = query.trim();
  if (q.length === 0) return [];
  const needle = q.toLowerCase();
  const hits: { relPath: string; line: number; snippet: string }[] = [];
  for (const relPath of listVaultMarkdown(root)) {
    let text: string;
    try {
      text = readFileSync(join(root, relPath), "utf8");
    } catch {
      continue;
    }
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? "";
      if (!line.toLowerCase().includes(needle)) continue;
      hits.push({
        relPath,
        line: i + 1,
        snippet: line.trim().slice(0, SNIPPET),
      });
      break;
    }
  }
  return hits;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/unit/docs-search.test.ts`
Expected: PASS. 이어서 `npx vitest run`으로 `listVaultMarkdown` 이동이 기존 테스트를 깨지 않는지 확인. git 훅이 막으면 `all` 권한으로 재실행.

- [ ] **Step 5: Commit**

```bash
git add src/main/vault-md.ts src/main/docs-search.ts src/main/index.ts tests/unit/docs-search.test.ts
git commit -m "feat: search markdown in the docs vault"
```

---

### Task 6: 앱 prefs와 git 브랜치

**Files:**
- Create: `src/main/app-prefs.ts`
- Modify: `src/main/git-docs.ts` — `docsStatus`가 `{ porcelain: string; branch: string | null }`를 반환
- Test: `tests/unit/app-prefs.test.ts`
- Modify: `tests/integration/git-docs.test.ts` — `branch`가 문자열인지 확인

**Interfaces:**
- Consumes: `ThemePref`, `isThemePref` from `src/shared/theme.ts`
- Produces: `readPrefs(userDataDir: string): { theme: ThemePref }` (기본 `dark`), `writePrefs(userDataDir: string, prefs: { theme: ThemePref }): void` (`preferences.json`), `docsStatus`의 `branch`

- [ ] **Step 1: Write the failing tests**

```ts
// tests/unit/app-prefs.test.ts
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readPrefs, writePrefs } from "../../src/main/app-prefs";

describe("app prefs", () => {
  it("defaults to dark and round-trips theme", () => {
    const dir = mkdtempSync(join(tmpdir(), "omn-prefs-"));
    expect(readPrefs(dir)).toEqual({ theme: "dark" });
    writePrefs(dir, { theme: "system" });
    expect(readPrefs(dir)).toEqual({ theme: "system" });
    expect(JSON.parse(readFileSync(join(dir, "preferences.json"), "utf8"))).toEqual({
      theme: "system",
    });
  });

  it("falls back to dark when the file is junk", () => {
    const dir = mkdtempSync(join(tmpdir(), "omn-prefs-"));
    writePrefs(dir, { theme: "light" });
    const { writeFileSync } = require("node:fs") as typeof import("node:fs");
    writeFileSync(join(dir, "preferences.json"), "{", "utf8");
    expect(readPrefs(dir)).toEqual({ theme: "dark" });
  });
});
```

`tests/integration/git-docs.test.ts`의 `returns porcelain after an uncommitted write`에 다음을 추가한다:

```ts
expect(typeof (await docsStatus(work)).branch === "string" || (await docsStatus(work)).branch === null).toBe(true);
```

더 명확히: 같은 테스트에서 `const status = await docsStatus(work); expect(status.porcelain).toContain("note.md"); expect(status.branch === null || status.branch.length > 0).toBe(true);`

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/app-prefs.test.ts tests/integration/git-docs.test.ts`
Expected: FAIL — `app-prefs` 모듈 없음. git-docs는 `branch` 없음.

- [ ] **Step 3: Write minimal implementation**

```ts
// src/main/app-prefs.ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isThemePref, type ThemePref } from "../shared/theme";

export function readPrefs(userDataDir: string): { theme: ThemePref } {
  const path = join(userDataDir, "preferences.json");
  if (!existsSync(path)) return { theme: "dark" };
  try {
    const raw = JSON.parse(readFileSync(path, "utf8")) as unknown;
    if (raw !== null && typeof raw === "object" && isThemePref((raw as { theme?: unknown }).theme)) {
      return { theme: (raw as { theme: ThemePref }).theme };
    }
  } catch {
    // junk file
  }
  return { theme: "dark" };
}

export function writePrefs(userDataDir: string, prefs: { theme: ThemePref }): void {
  mkdirSync(userDataDir, { recursive: true });
  writeFileSync(join(userDataDir, "preferences.json"), JSON.stringify(prefs, null, 2) + "\n", "utf8");
}
```

`docsStatus`에 `git rev-parse --abbrev-ref HEAD`를 추가한다. 실패하면 `branch: null`.

```ts
export async function docsStatus(root: string): Promise<{ porcelain: string; branch: string | null }> {
  try {
    const git = simpleGit(root);
    const porcelain = await git.raw(["status", "--porcelain"]);
    let branch: string | null = null;
    try {
      const name = (await git.raw(["rev-parse", "--abbrev-ref", "HEAD"])).trim();
      branch = name.length > 0 ? name : null;
    } catch {
      branch = null;
    }
    return { porcelain, branch };
  } catch (err) {
    rethrow(err);
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/unit/app-prefs.test.ts tests/integration/git-docs.test.ts`
Expected: PASS (`git-docs`는 sandbox에서 hook 쓰면 `all` 권한)

- [ ] **Step 5: Commit**

```bash
git add src/main/app-prefs.ts src/main/git-docs.ts tests/unit/app-prefs.test.ts tests/integration/git-docs.test.ts
git commit -m "feat: persist app theme prefs and expose git branch"
```

---

### Task 7: IPC, 메뉴, 창 크롬

**Files:**
- Create: `src/main/app-menu.ts`
- Modify: `src/preload/index.ts` — 채널과 `api` 메서드
- Modify: `src/main/index.ts` — 핸들러, `titleBarStyle: "hiddenInset"` (darwin), `setApplicationMenu`
- Modify: `src/renderer/main.tsx` — `window.api` 타입
- Modify: `tests/integration/ipc-channels.test.ts` — `EXPECTED_CHANNELS`에 새 채널

**Interfaces:**
- Consumes: Task 1–6의 함수들, 기존 `createWorkspace` / `openWorkspace` / `writeLocal` / `writeShared` / `verifyFrontendPath`
- Produces:

```ts
workspace.pickNew(): Promise<{ ok: true; root: string } | { ok: false; cancelled?: true; error?: string }>
workspace.pickDir(): Promise<{ ok: true; root: string } | { ok: false; cancelled?: true }>
workspace.new(payload & { root?: string; ignore?: string[] })
settings.get(): Promise<{ root: string | null; shared: SharedSettings | null; local: LocalSettings | null; theme: ThemePref }>
settings.save(patch: { shared?: SharedSettings["frontend"]; local?: Partial<Pick<LocalSettings, "frontendPath" | "githubToken" | "ui">> }): Promise<{ ok: true } | { ok: false; error: string }>
prefs.get(): Promise<{ theme: ThemePref }>
prefs.set(theme: ThemePref): Promise<{ ok: true; theme: ThemePref }>
docs.search(query: string): Promise<{ relPath: string; line: number; snippet: string }[]>
recents.list(): Promise<Recents>
recents.add(kind: "doc" | "page", value: string): Promise<Recents>
api.on("events:menu-command", listener)
api.platform: NodeJS.Platform
```

`workspace:new`는 `payload.root`가 있으면 폴더 대화를 건너뛴다. `ignore`가 있으면 `settings.json`에 넣는다. `prefs:set`은 userData와, 워크스페이스가 있으면 `local.ui.theme`를 같이 갱신한다. `settings:get`의 theme은 userData가 이긴다.

메뉴 액션 payload: `{ action: "new" | "open" | "settings" | "guide" | "theme"; theme?: ThemePref }`.

- [ ] **Step 1: Write the failing channel test**

`tests/integration/ipc-channels.test.ts`의 `EXPECTED_CHANNELS`에 아래를 기존 목록 **뒤**에 추가한다 (순서 고정):

```ts
  "workspace:pickNew",
  "workspace:pickDir",
  "settings:get",
  "settings:save",
  "prefs:get",
  "prefs:set",
  "docs:search",
  "recents:list",
  "recents:add",
  "events:menu-command",
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/integration/ipc-channels.test.ts`
Expected: FAIL — arrays differ

- [ ] **Step 3: Write minimal implementation**

`src/preload/index.ts`의 `API_CHANNELS`에 같은 문자열을 같은 순서로 추가하고 `contextBridge`에 메서드를 붙인다:

```ts
platform: process.platform,
workspace: {
  new: (payload: unknown) => invoke("workspace:new", payload),
  open: () => invoke("workspace:open"),
  state: () => invoke("workspace:state"),
  pickNew: () => invoke("workspace:pickNew"),
  pickDir: () => invoke("workspace:pickDir"),
},
settings: {
  get: () => invoke("settings:get"),
  save: (payload: unknown) => invoke("settings:save", payload),
},
prefs: {
  get: () => invoke("prefs:get"),
  set: (theme: unknown) => invoke("prefs:set", theme),
},
docs: {
  // existing +
  search: (query: string) => invoke("docs:search", query),
},
recents: {
  list: () => invoke("recents:list"),
  add: (kind: "doc" | "page", value: string) => invoke("recents:add", kind, value),
},
```

`src/main/app-menu.ts`:

```ts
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
```

`createWindow`에 `titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default"`를 넣고, 창을 만든 뒤 `Menu.setApplicationMenu(buildAppMenu(mainWindow))`를 호출한다.

`registerIpc`에 핸들러를 추가한다. `pickNew`는 `pickDirectory` 후 `readdirSync(root).length > 0`이면 `{ ok: false, error: "Directory must be empty" }`. `workspace:new`는 `const root = typeof payload.root === "string" && payload.root.length > 0 ? payload.root : await pickDirectory();` 그리고 `ignore: Array.isArray(payload.ignore) ? payload.ignore.filter(...) : []`.

`settings:get`:

```ts
const theme = readPrefs(app.getPath("userData")).theme;
return { root: workspaceRoot, shared, local, theme };
```

`prefs:set`: `isThemePref`가 아니면 `{ ok: false }`. `writePrefs`. workspace가 있으면 `local.ui = writeUiSettings(local.ui, { theme })` 후 `writeLocal`.

`recents:add`: workspace 없으면 `{ docs: [], pages: [] }`. 있으면 `addRecentDoc` / `addRecentPage` 후 `writeLocal`.

`docs:search`: workspace 없으면 `[]`, 있으면 `searchMarkdown(requireRoot(), query)`.

`src/renderer/main.tsx`의 `Window.api`에 같은 메서드 시그니처를 추가한다.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/integration/ipc-channels.test.ts && npx tsc --noEmit`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/preload/index.ts src/main/app-menu.ts src/main/index.ts src/renderer/main.tsx tests/integration/ipc-channels.test.ts
git commit -m "feat: add settings IPC, app menu, and hidden title bar"
```

---

### Task 8: 워크벤치 상태와 VS Code 셸

**Files:**
- Create: `src/shared/workbench-state.ts`
- Create: `src/renderer/components/StatusBar.tsx`
- Modify: `src/renderer/components/TitleBar.tsx` — 마법사·New/Open 제거. Start, 검색 상자, 톱니바퀴
- Modify: `src/renderer/components/WorkspaceRail.tsx` — 아이콘을 왼쪽 액티비티 바로
- Modify: `src/renderer/styles.css` — 스펙 §8 토큰
- Modify: `src/renderer/App.tsx` — 셸 배치 (설정 뷰는 Task 9)
- Test: `tests/unit/workbench-state.test.ts`

**Interfaces:**
- Consumes: `GuideCommand` from `src/shared/quick-guide.ts`
- Produces: `settingsMode({ hasWorkspace, pendingRoot, settingsOpen }): "welcome" | "create" | "edit" | "workbench"`, `startEnabled(hasWorkspace: boolean): boolean`, `visibleGuideCommands({ hasWorkspace, settingsOpen, serverRunning }): GuideCommand[]`

명령 id는 고정: `new-workspace`, `open-workspace`, `settings`, `back-to-workbench`, `start-server`, `stop-server`, `show-files`, `show-git`, `show-rejected`, `show-logs`, `toggle-sidebar`, `theme-dark`, `theme-light`, `theme-system`.

빈 안내 목록용 명령: Settings, Start 또는 Stop, Show Files/Git/Rejected/Logs. `visibleGuideCommands`는 **실행 가능한 전체 명령**을 반환하고, 빈 입력 필터는 QuickGuide가 `id`로 잘라도 된다. 이 함수는  Conditionally hide: 워크스페이스 없으면 start/stop/back/show-* 제외. 설정이 닫혀 있으면 back 제외. start/stop은 서버 상태에 하나만.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { settingsMode, startEnabled, visibleGuideCommands } from "../../src/shared/workbench-state";

describe("settingsMode", () => {
  it("maps welcome, create, edit, and workbench", () => {
    expect(settingsMode({ hasWorkspace: false, pendingRoot: null, settingsOpen: false })).toBe("welcome");
    expect(settingsMode({ hasWorkspace: false, pendingRoot: "/tmp/docs", settingsOpen: false })).toBe("create");
    expect(settingsMode({ hasWorkspace: true, pendingRoot: null, settingsOpen: true })).toBe("edit");
    expect(settingsMode({ hasWorkspace: true, pendingRoot: null, settingsOpen: false })).toBe("workbench");
  });
});

describe("startEnabled", () => {
  it("is false without a workspace", () => {
    expect(startEnabled(false)).toBe(false);
    expect(startEnabled(true)).toBe(true);
  });
});

describe("visibleGuideCommands", () => {
  it("hides server and sidebar commands without a workspace", () => {
    const ids = visibleGuideCommands({
      hasWorkspace: false,
      settingsOpen: false,
      serverRunning: false,
    }).map((c) => c.id);
    expect(ids).toEqual([
      "new-workspace",
      "open-workspace",
      "settings",
      "theme-dark",
      "theme-light",
      "theme-system",
    ]);
  });

  it("shows stop and back when those states are active", () => {
    const ids = visibleGuideCommands({
      hasWorkspace: true,
      settingsOpen: true,
      serverRunning: true,
    }).map((c) => c.id);
    expect(ids).toContain("stop-server");
    expect(ids).not.toContain("start-server");
    expect(ids).toContain("back-to-workbench");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/workbench-state.test.ts`
Expected: FAIL — cannot find module

- [ ] **Step 3: Write workbench-state and restyle the shell**

`src/shared/workbench-state.ts`에 위 규칙을 구현한다. 라벨: `New Workspace`, `Open Workspace`, `Settings`, `Back to Workbench`, `Start Server`, `Stop Server`, `Show Files`, `Show Git`, `Show Rejected`, `Show Logs`, `Toggle Sidebar`, `Theme: Dark Modern`, `Theme: Light+`, `Theme: System`.

`TitleBar` props:

```ts
export function TitleBar(props: {
  serverEnabled: boolean;
  running: boolean;
  onServerStart: () => void | Promise<unknown>;
  onServerStop: () => void;
  onOpenGuide: () => void;
  onOpenSettings: () => void;
}): JSX.Element
```

`data-testid="title-server"`는 유지. `disabled={!props.serverEnabled}`. 검색 상자 버튼 `data-testid="title-guide"`. 톱니 `data-testid="title-settings"`. 마법사 폼과 New/Open 버튼은 삭제한다.

`StatusBar`:

```ts
export function StatusBar(props: {
  folderName: string;
  branch: string;
  serverOn: boolean;
  pagePath: string;
}): JSX.Element
```

`data-testid="status-bar"`. 워크스페이스 없으면 folderName은 `no workspace`, branch는 `no git`.

`styles.css`는 `html { color-scheme: dark; }`와 `[data-theme="dark"]` / `[data-theme="light"]`에 스펙 토큰을 넣는다. 레이아웃:

- `.app` column, `--bg` / `--fg`
- `.titlebar` height 35px, `--titlebar`, 검색 상자 flex 1, mac 패딩 `.titlebar--mac { padding-left: 78px; }`
- `.activity-bar` width 48px, `--activity`, 세로 아이콘
- `.sidebar` width 220px, `--sidebar`
- `.statusbar` height 22px, `--statusbar`, 밝은 글자
- 버튼/인풋은 `--input` / `--border` / `--accent`

`WorkspaceRail` 아이콘 컬럼에 `activity-bar` 클래스를 주고, 패널은 `sidebar`로 둔다. `App`의 `.body` 순서는 액티비티 바 → 사이드바 → (기존 브라우저/문서/세로탭).

`App`의 `TitleBar` 호출에서 wizard props를 제거하고 `onOpenGuide` / `onOpenSettings`는 당장은 `() => {}`여도 된다. `titleEpoch`는 유지.

darwin이면 `document.documentElement.classList.add("is-mac")` 또는 TitleBar에 `window.api.platform === "darwin"`으로 `titlebar--mac`을 붙인다.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/unit/workbench-state.test.ts && npx tsc --noEmit`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/shared/workbench-state.ts tests/unit/workbench-state.test.ts src/renderer/components/TitleBar.tsx src/renderer/components/StatusBar.tsx src/renderer/components/WorkspaceRail.tsx src/renderer/styles.css src/renderer/App.tsx
git commit -m "feat: apply VS Code workbench chrome"
```

---

### Task 9: 설정 화면

**Files:**
- Create: `src/renderer/components/SettingsView.tsx`
- Modify: `src/renderer/App.tsx` — `settingsMode`, welcome/create/edit, 메뉴 이벤트
- Modify: `src/renderer/styles.css` — `.settings-view` 폼

**Interfaces:**
- Consumes: `settingsMode`, `workspace.pickNew` / `new` / `open` / `state`, `settings.get` / `save`, `prefs.set`, `formatIgnore` / `parseIgnoreText`, `events:menu-command`
- Produces: 가운데가 `settings-view`. create는 `workspace.new({ ...fields, root: pendingRoot, ignore })`. edit는 blur 시 `settings.save`. Escape는 edit에서만 워크벤치로.

- [ ] **Step 1: Write the failing E2E helper expectation as a unit-level smoke of mode wiring**

추가 단위 테스트는 Task 8에 이미 있다. 이 태스크는 설정 화면이 없으면 E2E가 깨지므로, 구현 전에 기존 helper가 `title-new`를 찾는 것을 확인하고 SettingsView를 붙인 뒤 helper를 바꾼다. **이 태스크에서는 helper를 아직 바꾸지 않는다.** 컴포넌트를 붙이고 `npx tsc --noEmit`으로 타입을 막는다.

구현 중 확인할 동작 (수동이 아니라 다음 태스크 E2E에서 자동화):

1. 워크스페이스 없으면 `settings-view` + `welcome-new` / `welcome-open`
2. `welcome-new` → `pickNew` 성공 → 마법사 필드 + `wizard-submit`
3. 워크스페이스 있으면 톱니/`Cmd+,`/`action: "settings"` → edit 폼
4. 페이지 탭 클릭과 Escape는 edit를 닫음. welcome/create는 Escape로 닫지 않음

- [ ] **Step 2: Skip a standalone failing unit run**

이 태스크는 UI 연결이다. Step 4의 `tsc`와 기존 단위 테스트가 회귀 게이트다.

- [ ] **Step 3: Implement SettingsView and wire App**

`SettingsView` props:

```ts
export type SettingsValues = {
  githubUrl: string;
  startCommand: string;
  origin: string;
  ignoreText: string;
  frontendPath: string;
  githubToken: string;
  theme: "dark" | "light" | "system";
};

export function SettingsView(props: {
  mode: "welcome" | "create" | "edit";
  values: SettingsValues;
  error: string | null;
  onChange: (patch: Partial<SettingsValues>) => void;
  onWelcomeNew: () => void;
  onWelcomeOpen: () => void;
  onCreate: () => void;
  onBlurSave: () => void;
  onPickFrontend: () => void;
  onBack: () => void;
}): JSX.Element
```

welcome: `welcome-new` / `welcome-open`만. create/edit: 스펙 필드. create에 `wizard-submit`. edit에 Back 버튼 `data-testid="settings-back"`. 테마는 `<select data-testid="settings-theme">` 옵션 `dark` / `light` / `system`. ignore는 `<textarea data-testid="settings-ignore">`. token은 `type="password"` `data-testid="settings-token"`. frontend 고르기 `data-testid="settings-pick-frontend"`.

`App` 상태:

```ts
const [hasWorkspace, setHasWorkspace] = useState(false);
const [pendingRoot, setPendingRoot] = useState<string | null>(null);
const [settingsOpen, setSettingsOpen] = useState(true);
const [settingsValues, setSettingsValues] = useState<SettingsValues>(emptySettings);
const [themePref, setThemePref] = useState<ThemePref>("dark");
```

마운트 시 `workspace.state()`와 `settings.get()`으로 hydrate. `root`가 있으면 `hasWorkspace=true`, `settingsOpen=false`. 테마는 `applyTheme(theme)`로 `document.documentElement.dataset.theme = resolveTheme(...)`.

`events:menu-command`:
- `new` → `pickNew` → 성공 시 `pendingRoot`, 워크스페이스가 이미 있으면 그 창 교체는 create 제출 때 `workspace.new`가 한다
- `open` → `workspace.open()` 후 기존 `applyWorkspaceResult`
- `settings` → `setSettingsOpen(true)`
- `theme` → `prefs.set`

가운데: `mode !== "workbench"`이면 `SettingsView`, 아니면 브라우저/문서/세로탭. 페이지 탭은 `hasWorkspace`일 때만. 탭 클릭 시 `setSettingsOpen(false)`.

`applyWorkspaceResult` 성공 시 `hasWorkspace=true`, `pendingRoot=null`, `settingsOpen=false`.

edit blur: `settings.save({ shared: { githubUrl, startCommand, origin, ignore: parseIgnoreText(ignoreText) }, local: { frontendPath, githubToken: githubToken || null } })`. 테마 변경은 즉시 `prefs.set`.

- [ ] **Step 4: Run typecheck and unit tests**

Run: `npx tsc --noEmit && npx vitest run tests/unit/workbench-state.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/renderer/components/SettingsView.tsx src/renderer/App.tsx src/renderer/styles.css src/renderer/main.tsx
git commit -m "feat: add dedicated settings view"
```

---

### Task 10: 통합 안내와 최근 항목·테마 적용

**Files:**
- Create: `src/renderer/components/QuickGuide.tsx`
- Modify: `src/renderer/App.tsx` — 오버레이, 명령 실행, recents
- Modify: `src/renderer/styles.css` — `.quick-guide` 오버레이

**Interfaces:**
- Consumes: `rankGuideItems`, `visibleGuideCommands`, `docs.tree`, `docs.search`, `recents.list` / `add`, TitleBar `onOpenGuide`, `events:menu-command` `guide`
- Produces: `data-testid="quick-guide"` 목록. 행 `data-testid="quick-guide-item"` + `data-kind`. 입력 `data-testid="quick-guide-input"`

- [ ] **Step 1: Write a failing ranking integration-style test for command execution map**

`tests/unit/workbench-state.test.ts`에 이미 명령 id가 있다. QuickGuide는 그 id를 그대로 `run.type === "command"`로 넘긴다. 추가 단위 테스트는 필요 없다. 구현 후 `tsc`와 기존 단위 테스트가 게이트다.

- [ ] **Step 2: Confirm existing unit tests still pass before wiring**

Run: `npx vitest run tests/unit/quick-guide.test.ts tests/unit/workbench-state.test.ts`
Expected: PASS

- [ ] **Step 3: Implement QuickGuide and wire commands**

```ts
export function QuickGuide(props: {
  open: boolean;
  items: GuideItem[];
  query: string;
  onQuery: (value: string) => void;
  onClose: () => void;
  onPick: (item: GuideItem) => void;
}): JSX.Element | null
```

`open`이 false면 `null`. 열리면 입력에 포커스. Escape는 `onClose`. Enter는 활성 행 `onPick`. 빈 입력일 때 최근+명령은 `rankGuideItems`가 처리하므로 App이 tree/search/recents/commands를 넣어 호출한다.

App:

- `guideOpen`, `guideQuery`, `guideItems`
- 열릴 때 `docs.tree()`, `recents.list()`, query가 있으면 `docs.search(query)` 후 `rankGuideItems`
- debounce search 200ms
- `onPick`:
  - `page` → 활성 탭 path 변경, `recents.add("page", path)`, 설정 닫기, 안내 닫기
  - `doc` → 기존 wiki/user-open과 같이 카드 추가, `recents.add("doc", relPath)`, 안내 닫기
  - `command` → 아래 표

| id | 동작 |
|---|---|
| new-workspace | 메뉴 `new`와 동일 |
| open-workspace | `workspace.open` |
| settings | `setSettingsOpen(true)` |
| back-to-workbench | `setSettingsOpen(false)` |
| start-server / stop-server | 기존 서버 함수 |
| show-files/git/rejected/logs | `WorkspaceRail`에 패널을 여는 콜백 또는 lift된 `railPanel` 상태 |
| toggle-sidebar | 패널이 있으면 `null`, 없으면 `"files"` |
| theme-* | `prefs.set` |

문서 카드를 위키/파일/안내로 열 때마다 `recents.add("doc", relPath)`. `BrowserPane` path 확정 시 `recents.add("page", path)`.

테마: `prefs.get` / `prefs.set` / 시스템 `matchMedia("(prefers-color-scheme: dark)")` 리스너로 `dataset.theme` 갱신.

- [ ] **Step 4: Run typecheck and unit tests**

Run: `npx tsc --noEmit && npx vitest run`
Expected: PASS (git 테스트는 필요 시 `all`)

- [ ] **Step 5: Commit**

```bash
git add src/renderer/components/QuickGuide.tsx src/renderer/App.tsx src/renderer/styles.css src/renderer/components/WorkspaceRail.tsx
git commit -m "feat: add unified quick guide"
```

---

### Task 11: E2E helper와 셸 시나리오

**Files:**
- Modify: `tests/e2e/helpers.ts` — `title-new` 대기/클릭을 웰컴 설정 플로우로
- Create: `tests/e2e/shell.spec.ts`

**Interfaces:**
- Consumes: Task 9–10 UI testids
- Produces: 기존 시나리오 1–9 통과 + 셸 시나리오

- [ ] **Step 1: Update helpers (this will fail old assumptions until UI matches)**

`launchApp`의 대기:

```ts
await page.getByTestId("title-settings").waitFor();
```

`completeWizard`:

```ts
export async function completeWizard(
  page: Page,
  dirs: E2EDirs,
  overrides: { startCommand?: string; origin?: string } = {}
): Promise<void> {
  await page.getByTestId("welcome-new").click();
  await page.getByTestId("wizard-github").waitFor();
  await page.getByTestId("wizard-github").fill(GITHUB_URL);
  await page.getByTestId("wizard-start").fill(overrides.startCommand ?? dirs.startCommand);
  await page.getByTestId("wizard-origin").fill(overrides.origin ?? dirs.origin);
  await page.getByTestId("wizard-frontend").fill(dirs.frontend);
  await page.getByTestId("wizard-submit").click();
}
```

- [ ] **Step 2: Run existing E2E to see current failures (optional locally)**

Run: `npx playwright test tests/e2e/workspace.spec.ts`
Expected: 구현이 맞으면 PASS. `welcome-new`가 없으면 FAIL.

- [ ] **Step 3: Add shell.spec.ts**

```ts
import { test, expect } from "@playwright/test";
import {
  cleanupTemp,
  completeWizard,
  createTempWorkspace,
  launchApp,
  waitForConfigFiles,
} from "./helpers";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

test("opens settings from the gear after a workspace exists", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    await expect(page.getByTestId("settings-view")).toHaveCount(0);
    await page.getByTestId("title-settings").click();
    await expect(page.getByTestId("settings-view")).toBeVisible();
    await expect(page.getByTestId("wizard-github")).toBeVisible();
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("theme select sets data-theme on html", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await page.getByTestId("title-settings").click();
    await page.getByTestId("settings-theme").selectOption("light");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("quick guide opens and can open a doc by name", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    mkdirSync(join(dirs.docs, "notes"), { recursive: true });
    writeFileSync(join(dirs.docs, "notes", "GuideHit.md"), "# GuideHit\nunique-guide-token\n");
    await page.getByTestId("title-guide").click();
    await expect(page.getByTestId("quick-guide")).toBeVisible();
    await page.getByTestId("quick-guide-input").fill("GuideHit");
    await expect(page.locator('[data-testid="quick-guide-item"][data-kind="file"]')).toBeVisible();
    await page.locator('[data-testid="quick-guide-item"][data-kind="file"]').click();
    await expect(page.getByTestId("doc-card")).toContainText("GuideHit");
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});

test("text search shows a Text row", async () => {
  const dirs = createTempWorkspace();
  const { app, page } = await launchApp(dirs.docs, { E2E_FRONTEND: dirs.frontend });
  try {
    await completeWizard(page, dirs);
    await waitForConfigFiles(dirs.docs);
    mkdirSync(join(dirs.docs, "notes"), { recursive: true });
    writeFileSync(join(dirs.docs, "notes", "Body.md"), "unique-guide-token in body\n");
    await page.getByTestId("title-guide").click();
    await page.getByTestId("quick-guide-input").fill("unique-guide-token");
    await expect(page.locator('[data-testid="quick-guide-item"][data-kind="text"]')).toBeVisible();
  } finally {
    await app.close();
    cleanupTemp(dirs.root);
  }
});
```

create 직후 워크스페이스 watcher가 새 md를 보려면, 파일을 **Create 이후**에 쓰는 편이 안전하다. 세 번째 테스트의 사전 `writeFileSync`는 제거하고 Create 뒤에만 쓴다 (위에 이미 Create 뒤 write가 있음). 첫 write는 삭제한다.

- [ ] **Step 4: Run E2E**

Run: `npx playwright test`
Expected: 기존 시나리오 + `shell.spec.ts` PASS. Electron은 `ELECTRON_RUN_AS_NODE`를 unset한 환경에서 실행.

- [ ] **Step 5: Commit**

```bash
git add tests/e2e/helpers.ts tests/e2e/shell.spec.ts
git commit -m "test: cover settings view, theme, and quick guide"
```

---

## Self-Review

**Spec coverage**

| 스펙 | 태스크 |
|---|---|
| Dark Modern 토큰, Light+, system | 1, 6, 8, 9, 10 |
| userData + `ui.theme`, userData 우선 | 6, 7 |
| 셸: hiddenInset, 왼쪽 액티비티 바, 상태 바, 타이틀바 Start/검색/톱니 | 7, 8 |
| 네이티브 메뉴와 단축키 | 7 |
| 설정 welcome/create/edit, 마법사 이동, blur 저장 | 7, 9 |
| ignore / token / frontend 고르기 | 4, 7, 9 |
| 통합 안내 혼합 랭킹, md 본문 검색, 최근 20 | 2, 3, 5, 10 |
| 명령 목록 | 8, 10 |
| IPC | 7 |
| 에러: 빈 폴더, 검증 실패 인라인, 검색 skip | 5, 7, 9 |
| E2E 1–9 + 설정/테마/안내 | 11 |

**Placeholder scan:** Task 9 Step 1–2는 UI라 단위 FAIL 사이클이 약하다. 게이트는 `tsc`와 Task 11 E2E다. “similar to Task N” 없음.

**Type consistency:** `ThemePref`, `Recents`, `GuideItem.run`, 명령 id, recents `kind: "doc" | "page"`가 전 태스크에서 같다. 메뉴는 스펙의 `menu:command` 대신 `events:menu-command`를 쓴다.
