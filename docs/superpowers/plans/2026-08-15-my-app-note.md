# my-app-note Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Electron 앱 my-app-note를 만들어, 문서 git 워크스페이스에서 frontend 개발 서버를 띄우고 내장 브라우저 페이지가 로드한 소스에 대응하는 md 카드를 옆에 붙여 읽고 고친다.

**Architecture:** Main 프로세스가 git·개발 서버·CDP·파일 감시를 맡고, Renderer는 페이지 탭·문서 카드·워크스페이스 레이어 UI다. 페이지 탭마다 WebContentsView를 두고, 순수 로직(경로 미러, 위키, 거절 목록, 그룹 멤버십)은 `src/shared`에 두어 단위 테스트한다.

**Tech Stack:** Electron, TypeScript, React 18, electron-vite, CodeMirror 6, markdown-it, simple-git, chokidar, Vitest, Playwright (`@playwright/test` Electron 런처), 시스템 git.

## Global Constraints

- 창 제목·앱 표시 이름: `my-app-note`. 설정 파일 이름은 앱 이름에 묶지 않는다.
- 워크스페이스 = 문서 git repo 루트. 공유 config: `.config/settings.json`. 로컬: `.config/settings.local.json`. `.config/.gitignore`는 `settings.local.json`과 `*.local.json`을 무시한다.
- `settings.json` 필수 필드: `frontend.githubUrl`, `frontend.startCommand`, `frontend.origin`. 선택: `frontend.ignore` (string[]).
- `settings.local.json` 필드: `frontendPath` (절대 경로), `githubToken` (`null` 가능), `rejectedMains` (POSIX `/` 상대 경로), `ui` (없어도 됨).
- 주소창은 origin 밖 URL이 아니라 origin 아래 path만 받는다.
- 메인 md 미러: 마지막 확장자를 `.md`로. 충돌 시 `{name}{ext}.md`.
- 브라우저에 로드된 텍스트 소스만 추적. `node_modules`·바이너리·`.map`·`ignore` glob 제외.
- 문서 git만 commit/pull/push. frontend는 clone·remote 검증·pull만.
- GitHub PR/이슈 UI, 문서 머지 UI, Computer Use 테스트, Tauri, VS Code 확장은 만들지 않는다.
- origin 대기 타임아웃 30초. CDP 수집은 로드 후 1초 idle.
- 한 창 = 워크스페이스 하나. 다른 repo를 열면 현재 창을 교체한다.
- Node 20+, 시스템 `git` 필수. 패키지 매니저는 npm.

## File Structure

```
package.json
electron.vite.config.ts
vitest.config.ts
playwright.config.ts
tsconfig.json
src/shared/types.ts                 # 설정·카드·IPC 타입
src/shared/github-url.ts            # remote URL 정규화·비교
src/shared/path-mirror.ts           # 소스 → 메인 md 상대 경로
src/shared/source-filter.ts         # CDP 후보 필터
src/shared/wiki.ts                  # [[링크]] 파싱·해석
src/shared/main-doc.ts              # 템플릿·frontmatter
src/shared/rejected-mains.ts        # 거절 목록·생성 후보
src/shared/doc-group.ts             # 카드 멤버십·닫기
src/main/config-io.ts               # settings 읽기/쓰기
src/main/workspace.ts               # New/Open
src/main/git-frontend.ts            # clone 검증·clone·pull
src/main/git-docs.ts                # status/commit/pull/push
src/main/dev-server.ts              # spawn·origin 대기·로그
src/main/cdp-source-index.ts        # debugger + 소스맵
src/main/file-watcher.ts            # chokidar + self-write ignore
src/main/page-session.ts            # 탭당 WebContentsView
src/main/index.ts                   # 창·IPC
src/preload/index.ts
src/renderer/index.html
src/renderer/main.tsx
src/renderer/App.tsx
src/renderer/styles.css
src/renderer/components/TitleBar.tsx
src/renderer/components/PageTabs.tsx
src/renderer/components/BrowserPane.tsx
src/renderer/components/DocCardStack.tsx
src/renderer/components/DocCard.tsx
src/renderer/components/OpenDocTabs.tsx
src/renderer/components/WorkspaceRail.tsx
src/renderer/components/MdEditor.tsx
src/renderer/components/dialogs.tsx
fixtures/sample-frontend/           # Vite+React 픽스처
fixtures/expected-sources.json
tests/unit/
tests/integration/
tests/e2e/
.github/workflows/ci.yml
```

---

### Task 1: 프로젝트 스캐폴드와 GitHub URL 비교

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vitest.config.ts`
- Create: `src/shared/github-url.ts`
- Create: `tests/unit/github-url.test.ts`
- Modify: `.gitignore` (기존 `.superpowers/`에 `node_modules/`, `dist/`, `out/` 추가)

**Interfaces:**
- Consumes: 없음
- Produces: `normalizeGitHubRepo(url: string): { host: string; owner: string; repo: string } | null`, `sameGitHubRepo(a: string, b: string): boolean`

- [ ] **Step 1: Write the failing test**

```ts
// tests/unit/github-url.test.ts
import { describe, expect, it } from "vitest";
import { normalizeGitHubRepo, sameGitHubRepo } from "../../src/shared/github-url";

describe("normalizeGitHubRepo", () => {
  it("parses https, ssh, and git@ forms to the same host/owner/repo", () => {
    const a = normalizeGitHubRepo("https://github.com/org/the-app.git");
    const b = normalizeGitHubRepo("git@github.com:org/the-app.git");
    const c = normalizeGitHubRepo("ssh://git@github.com/org/the-app");
    expect(a).toEqual({ host: "github.com", owner: "org", repo: "the-app" });
    expect(b).toEqual(a);
    expect(c).toEqual(a);
  });

  it("returns null for non-github-like strings", () => {
    expect(normalizeGitHubRepo("not a url")).toBeNull();
  });
});

describe("sameGitHubRepo", () => {
  it("treats https and ssh of the same repo as equal", () => {
    expect(
      sameGitHubRepo(
        "https://github.com/org/the-app.git",
        "git@github.com:org/the-app.git"
      )
    ).toBe(true);
  });

  it("returns false for different owner or repo", () => {
    expect(
      sameGitHubRepo(
        "https://github.com/org/the-app.git",
        "https://github.com/org/other.git"
      )
    ).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/github-url.test.ts`
Expected: FAIL — `src/shared/github-url.ts` 없음 또는 vitest 미설치. 먼저 `package.json` / `vitest.config.ts` / `tsconfig.json`을 만들고 `npm install` 한 뒤 다시 실행하면 모듈 not found로 FAIL.

`package.json` scripts: `"test": "vitest run"`, `"test:watch": "vitest"`. dependencies 없음. devDependencies: `typescript`, `vitest`. `"type": "module"`.

- [ ] **Step 3: Write minimal implementation**

```ts
// src/shared/github-url.ts
export type GitHubRepoId = { host: string; owner: string; repo: string };

export function normalizeGitHubRepo(url: string): GitHubRepoId | null {
  const trimmed = url.trim();
  const ssh = trimmed.match(/^git@([^:]+):([^/]+)\/(.+?)(?:\.git)?$/);
  if (ssh) {
    return { host: ssh[1].toLowerCase(), owner: ssh[2], repo: ssh[3] };
  }
  try {
    const withScheme = trimmed.startsWith("ssh://") || trimmed.startsWith("http")
      ? trimmed
      : `https://${trimmed}`;
    const u = new URL(withScheme);
    const parts = u.pathname.replace(/^\/+/, "").replace(/\.git$/, "").split("/");
    if (parts.length < 2 || !parts[0] || !parts[1]) return null;
    return { host: u.hostname.toLowerCase(), owner: parts[0], repo: parts[1] };
  } catch {
    return null;
  }
}

export function sameGitHubRepo(a: string, b: string): boolean {
  const na = normalizeGitHubRepo(a);
  const nb = normalizeGitHubRepo(b);
  if (!na || !nb) return false;
  return na.host === nb.host && na.owner === nb.owner && na.repo === nb.repo;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/github-url.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json tsconfig.json vitest.config.ts src/shared/github-url.ts tests/unit/github-url.test.ts .gitignore
git commit -m "feat: add GitHub remote URL comparison helpers"
```

---

### Task 2: 경로 미러

**Files:**
- Create: `src/shared/path-mirror.ts`
- Create: `tests/unit/path-mirror.test.ts`

**Interfaces:**
- Consumes: 없음
- Produces: `defaultMainDocRelPath(sourceRelPath: string): string`, `collidedMainDocRelPath(sourceRelPath: string): string`, `resolveMainDocRelPath(sourceRelPath: string, existing: { relPath: string; sourceRel: string }[]): string`

- [ ] **Step 1: Write the failing test**

```ts
// tests/unit/path-mirror.test.ts
import { describe, expect, it } from "vitest";
import {
  collidedMainDocRelPath,
  defaultMainDocRelPath,
  resolveMainDocRelPath
} from "../../src/shared/path-mirror";

describe("defaultMainDocRelPath", () => {
  it("replaces the last extension with .md", () => {
    expect(defaultMainDocRelPath("src/pages/Home.tsx")).toBe("src/pages/Home.md");
  });

  it("normalizes backslashes to POSIX", () => {
    expect(defaultMainDocRelPath("src\\pages\\Home.tsx")).toBe("src/pages/Home.md");
  });
});

describe("resolveMainDocRelPath", () => {
  it("uses the default path when free", () => {
    expect(resolveMainDocRelPath("src/pages/Home.tsx", [])).toBe("src/pages/Home.md");
  });

  it("keeps the default path if it already maps to the same source", () => {
    expect(
      resolveMainDocRelPath("src/pages/Home.tsx", [
        { relPath: "src/pages/Home.md", sourceRel: "src/pages/Home.tsx" }
      ])
    ).toBe("src/pages/Home.md");
  });

  it("uses Name.ext.md when another source owns the default path", () => {
    expect(
      resolveMainDocRelPath("src/pages/Home.tsx", [
        { relPath: "src/pages/Home.md", sourceRel: "src/pages/Home.css" }
      ])
    ).toBe("src/pages/Home.tsx.md");
    expect(collidedMainDocRelPath("src/pages/Home.tsx")).toBe("src/pages/Home.tsx.md");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/path-mirror.test.ts`
Expected: FAIL module not found

- [ ] **Step 3: Write minimal implementation**

```ts
// src/shared/path-mirror.ts
export function toPosix(p: string): string {
  return p.replaceAll("\\", "/");
}

export function defaultMainDocRelPath(sourceRelPath: string): string {
  const posix = toPosix(sourceRelPath);
  const slash = posix.lastIndexOf("/");
  const dir = slash >= 0 ? posix.slice(0, slash + 1) : "";
  const base = slash >= 0 ? posix.slice(slash + 1) : posix;
  const dot = base.lastIndexOf(".");
  const name = dot > 0 ? base.slice(0, dot) : base;
  return `${dir}${name}.md`;
}

export function collidedMainDocRelPath(sourceRelPath: string): string {
  return `${toPosix(sourceRelPath)}.md`;
}

export function resolveMainDocRelPath(
  sourceRelPath: string,
  existing: { relPath: string; sourceRel: string }[]
): string {
  const source = toPosix(sourceRelPath);
  const def = defaultMainDocRelPath(source);
  const owner = existing.find((e) => e.relPath === def);
  if (!owner || toPosix(owner.sourceRel) === source) return def;
  return collidedMainDocRelPath(source);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/path-mirror.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/shared/path-mirror.ts tests/unit/path-mirror.test.ts
git commit -m "feat: map frontend source paths to mirrored markdown paths"
```

---

### Task 3: 소스 후보 필터

**Files:**
- Create: `src/shared/source-filter.ts`
- Create: `tests/unit/source-filter.test.ts`

**Interfaces:**
- Consumes: 없음
- Produces: `isProjectSource(relPath: string, ignoreGlobs: string[]): boolean`

- [ ] **Step 1: Write the failing test**

```ts
// tests/unit/source-filter.test.ts
import { describe, expect, it } from "vitest";
import { isProjectSource } from "../../src/shared/source-filter";

describe("isProjectSource", () => {
  it("keeps tsx and css", () => {
    expect(isProjectSource("src/App.tsx", [])).toBe(true);
    expect(isProjectSource("src/App.css", [])).toBe(true);
  });

  it("drops node_modules, images, fonts, wasm, and map files", () => {
    expect(isProjectSource("node_modules/react/index.js", [])).toBe(false);
    expect(isProjectSource("src/logo.png", [])).toBe(false);
    expect(isProjectSource("src/font.woff2", [])).toBe(false);
    expect(isProjectSource("src/mod.wasm", [])).toBe(false);
    expect(isProjectSource("src/App.js.map", [])).toBe(false);
  });

  it("honors extra ignore globs", () => {
    expect(isProjectSource("src/App.test.tsx", ["**/*.test.*"])).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/source-filter.test.ts`
Expected: FAIL module not found

- [ ] **Step 3: Write minimal implementation**

`picomatch`를 dev+runtime dependency로 추가한다 (`npm install picomatch` / `@types/picomatch`).

```ts
// src/shared/source-filter.ts
import picomatch from "picomatch";

const TEXT_EXT = new Set([
  ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs",
  ".vue", ".svelte", ".css", ".scss", ".sass", ".less",
  ".json", ".html"
]);
const BINARY_EXT = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".ico",
  ".woff", ".woff2", ".ttf", ".eot", ".otf",
  ".wasm", ".map"
]);

function extOf(relPath: string): string {
  const base = relPath.replaceAll("\\", "/").split("/").pop() ?? "";
  const i = base.lastIndexOf(".");
  return i >= 0 ? base.slice(i).toLowerCase() : "";
}

export function isProjectSource(relPath: string, ignoreGlobs: string[]): boolean {
  const posix = relPath.replaceAll("\\", "/");
  if (posix.split("/").includes("node_modules")) return false;
  const ext = extOf(posix);
  if (ext === ".map" || BINARY_EXT.has(ext)) return false;
  if (!TEXT_EXT.has(ext)) return false;
  if (ignoreGlobs.some((g) => picomatch(g)(posix))) return false;
  return true;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/source-filter.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/shared/source-filter.ts tests/unit/source-filter.test.ts package.json package-lock.json
git commit -m "feat: filter browser-loaded files down to project text sources"
```

---

### Task 4: 위키 링크 파싱과 해석

**Files:**
- Create: `src/shared/wiki.ts`
- Create: `tests/unit/wiki.test.ts`

**Interfaces:**
- Consumes: 없음
- Produces: `parseWikiLinks(markdown: string): WikiLink[]`, `resolveWikiTarget(target: string, files: string[]): WikiResolve`, `createPathForBrokenWiki(target: string): string`

- [ ] **Step 1: Write the failing test**

```ts
// tests/unit/wiki.test.ts
import { describe, expect, it } from "vitest";
import {
  createPathForBrokenWiki,
  parseWikiLinks,
  resolveWikiTarget
} from "../../src/shared/wiki";

describe("parseWikiLinks", () => {
  it("parses target and alias", () => {
    expect(parseWikiLinks("see [[Note|표시]] and [[path/to/Note]]")).toEqual([
      { raw: "[[Note|표시]]", target: "Note", alias: "표시" },
      { raw: "[[path/to/Note]]", target: "path/to/Note", alias: null }
    ]);
  });
});

describe("resolveWikiTarget", () => {
  const files = ["src/pages/Home.md", "concepts/auth.md", "dup/a.md", "other/a.md"];

  it("prefers an exact relative path", () => {
    expect(resolveWikiTarget("concepts/auth", files)).toEqual({
      kind: "exact",
      relPath: "concepts/auth.md"
    });
  });

  it("uses a unique basename", () => {
    expect(resolveWikiTarget("Home", files)).toEqual({
      kind: "unique-basename",
      relPath: "src/pages/Home.md"
    });
  });

  it("is broken when missing or ambiguous", () => {
    expect(resolveWikiTarget("missing", files)).toEqual({ kind: "broken" });
    expect(resolveWikiTarget("a", files)).toEqual({ kind: "broken" });
  });
});

describe("createPathForBrokenWiki", () => {
  it("puts basename-only notes at the vault root", () => {
    expect(createPathForBrokenWiki("Note")).toBe("Note.md");
  });

  it("keeps relative paths", () => {
    expect(createPathForBrokenWiki("path/to/Note")).toBe("path/to/Note.md");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/wiki.test.ts`
Expected: FAIL module not found

- [ ] **Step 3: Write minimal implementation**

```ts
// src/shared/wiki.ts
export type WikiLink = { raw: string; target: string; alias: string | null };
export type WikiResolve =
  | { kind: "exact" | "unique-basename"; relPath: string }
  | { kind: "broken" };

const WIKI_RE = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;

export function parseWikiLinks(markdown: string): WikiLink[] {
  const out: WikiLink[] = [];
  for (const m of markdown.matchAll(WIKI_RE)) {
    out.push({ raw: m[0], target: m[1].trim(), alias: m[2]?.trim() ?? null });
  }
  return out;
}

function stripMd(p: string): string {
  return p.replace(/\.md$/i, "");
}

export function resolveWikiTarget(target: string, files: string[]): WikiResolve {
  const want = target.replaceAll("\\", "/").replace(/\.md$/i, "");
  const exact = files.find((f) => stripMd(f) === want || f === want);
  if (exact) return { kind: "exact", relPath: exact };
  const base = want.split("/").pop() ?? want;
  const matches = files.filter((f) => {
    const b = (f.split("/").pop() ?? f).replace(/\.md$/i, "");
    return b === base;
  });
  if (matches.length === 1) return { kind: "unique-basename", relPath: matches[0] };
  return { kind: "broken" };
}

export function createPathForBrokenWiki(target: string): string {
  const t = target.replaceAll("\\", "/").replace(/\.md$/i, "");
  return `${t}.md`;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/wiki.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/shared/wiki.ts tests/unit/wiki.test.ts
git commit -m "feat: parse and resolve Obsidian-style wiki links"
```

---

### Task 5: 메인 문서 템플릿과 frontmatter

**Files:**
- Create: `src/shared/main-doc.ts`
- Create: `tests/unit/main-doc.test.ts`

**Interfaces:**
- Consumes: 없음
- Produces: `renderMainDocTemplate(sourceRel: string): string`, `readSourceFrontmatter(markdown: string): string | null`, `ensureSourceFrontmatter(markdown: string, sourceRel: string): string`

- [ ] **Step 1: Write the failing test**

```ts
// tests/unit/main-doc.test.ts
import { describe, expect, it } from "vitest";
import {
  ensureSourceFrontmatter,
  readSourceFrontmatter,
  renderMainDocTemplate
} from "../../src/shared/main-doc";

describe("renderMainDocTemplate", () => {
  it("writes source frontmatter and a heading", () => {
    expect(renderMainDocTemplate("src/pages/Home.tsx")).toBe(
      "---\nsource: src/pages/Home.tsx\n---\n# Home.tsx\n"
    );
  });
});

describe("ensureSourceFrontmatter", () => {
  it("inserts source when missing and leaves other keys", () => {
    const input = "---\ntags: a\n---\nbody\n";
    const out = ensureSourceFrontmatter(input, "src/pages/Home.tsx");
    expect(readSourceFrontmatter(out)).toBe("src/pages/Home.tsx");
    expect(out).toContain("tags: a");
    expect(out).toContain("body");
  });

  it("does not rewrite body when source already present", () => {
    const input = "---\nsource: src/pages/Home.tsx\n---\n# custom\n";
    expect(ensureSourceFrontmatter(input, "src/pages/Home.tsx")).toBe(input);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/main-doc.test.ts`
Expected: FAIL module not found

- [ ] **Step 3: Write minimal implementation**

```ts
// src/shared/main-doc.ts
const FM = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

export function renderMainDocTemplate(sourceRel: string): string {
  const base = sourceRel.split("/").pop() ?? sourceRel;
  return `---\nsource: ${sourceRel}\n---\n# ${base}\n`;
}

export function readSourceFrontmatter(markdown: string): string | null {
  const m = markdown.match(FM);
  if (!m) return null;
  const line = m[1].split(/\r?\n/).find((l) => l.startsWith("source:"));
  if (!line) return null;
  return line.slice("source:".length).trim() || null;
}

export function ensureSourceFrontmatter(markdown: string, sourceRel: string): string {
  if (readSourceFrontmatter(markdown) === sourceRel) return markdown;
  const m = markdown.match(FM);
  if (!m) return `---\nsource: ${sourceRel}\n---\n${markdown}`;
  const body = markdown.slice(m[0].length);
  const lines = m[1].split(/\r?\n/).filter((l) => !l.startsWith("source:"));
  lines.unshift(`source: ${sourceRel}`);
  return `---\n${lines.join("\n")}\n---\n${body}`;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/main-doc.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/shared/main-doc.ts tests/unit/main-doc.test.ts
git commit -m "feat: generate main markdown stubs with source frontmatter"
```

---

### Task 6: 거절 목록과 생성 후보

**Files:**
- Create: `src/shared/rejected-mains.ts`
- Create: `tests/unit/rejected-mains.test.ts`

**Interfaces:**
- Consumes: `toPosix` from `src/shared/path-mirror.ts`
- Produces: `addRejected(list: string[], sourceRel: string): string[]`, `removeRejected(list: string[], sourceRel: string): string[]`, `missingMainSources(loaded: string[], rejected: string[], knownMains: Set<string>): string[]`

`knownMains`는 **소스 상대 경로** 집합이다 (메인이 이미 있는 소스).

- [ ] **Step 1: Write the failing test**

```ts
// tests/unit/rejected-mains.test.ts
import { describe, expect, it } from "vitest";
import {
  addRejected,
  missingMainSources,
  removeRejected
} from "../../src/shared/rejected-mains";

describe("rejected mains", () => {
  it("adds uniquely and removes by posix path", () => {
    const a = addRejected([], "src\\App.css");
    expect(a).toEqual(["src/App.css"]);
    expect(addRejected(a, "src/App.css")).toEqual(["src/App.css"]);
    expect(removeRejected(a, "src/App.css")).toEqual([]);
  });

  it("lists loaded sources that are not rejected and have no main", () => {
    expect(
      missingMainSources(
        ["src/Home.tsx", "src/App.css", "src/x.ts"],
        ["src/App.css"],
        new Set(["src/x.ts"])
      )
    ).toEqual(["src/Home.tsx"]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/rejected-mains.test.ts`
Expected: FAIL module not found

- [ ] **Step 3: Write minimal implementation**

```ts
// src/shared/rejected-mains.ts
import { toPosix } from "./path-mirror";

export function addRejected(list: string[], sourceRel: string): string[] {
  const p = toPosix(sourceRel);
  return list.includes(p) ? list : [...list, p];
}

export function removeRejected(list: string[], sourceRel: string): string[] {
  const p = toPosix(sourceRel);
  return list.filter((x) => x !== p);
}

export function missingMainSources(
  loaded: string[],
  rejected: string[],
  knownMains: Set<string>
): string[] {
  const rej = new Set(rejected.map(toPosix));
  const known = new Set([...knownMains].map(toPosix));
  return loaded.map(toPosix).filter((s) => !rej.has(s) && !known.has(s));
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/rejected-mains.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/shared/rejected-mains.ts tests/unit/rejected-mains.test.ts
git commit -m "feat: track rejected main-doc sources and missing-main candidates"
```

---

### Task 7: 문서 그룹 멤버십과 닫기

**Files:**
- Create: `src/shared/types.ts` (DocCard, DocReason)
- Create: `src/shared/doc-group.ts`
- Create: `tests/unit/doc-group.test.ts`

**Interfaces:**
- Consumes: `parseWikiLinks` from `src/shared/wiki.ts` (테스트에서 hops를 직접 넘긴다. `doc-group`은 hops 배열만 받는다)
- Produces: `recomputeGroup(input: GroupInput): { cards: DocCard[]; closed: string[] }`

- [ ] **Step 1: Write the failing test**

```ts
// tests/unit/doc-group.test.ts
import { describe, expect, it } from "vitest";
import { recomputeGroup } from "../../src/shared/doc-group";

const mains = new Map([
  ["src/Home.tsx", "src/Home.md"],
  ["src/useAuth.ts", "src/useAuth.md"]
]);

describe("recomputeGroup", () => {
  it("opens mains for loaded sources then one-hop wiki targets", () => {
    const { cards } = recomputeGroup({
      previous: [],
      loadedSources: ["src/Home.tsx"],
      mains,
      wikiHops: [{ fromRel: "src/Home.md", toRel: "concepts/auth.md" }],
      userOpened: []
    });
    expect(cards.map((c) => c.relPath)).toEqual(["src/Home.md", "concepts/auth.md"]);
  });

  it("closes a main when its source unloads and drops hops only that main owned", () => {
    const prev = recomputeGroup({
      previous: [],
      loadedSources: ["src/Home.tsx", "src/useAuth.ts"],
      mains,
      wikiHops: [{ fromRel: "src/Home.md", toRel: "concepts/auth.md" }],
      userOpened: []
    }).cards;
    const { cards, closed } = recomputeGroup({
      previous: prev,
      loadedSources: ["src/useAuth.ts"],
      mains,
      wikiHops: [],
      userOpened: []
    });
    expect(cards.map((c) => c.relPath)).toEqual(["src/useAuth.md"]);
    expect(closed.sort()).toEqual(["concepts/auth.md", "src/Home.md"]);
  });

  it("keeps user-opened cards until file delete (caller omits them from userOpened)", () => {
    const { cards } = recomputeGroup({
      previous: [],
      loadedSources: ["src/Home.tsx"],
      mains,
      wikiHops: [],
      userOpened: ["notes/scratch.md"]
    });
    expect(cards.map((c) => c.relPath)).toContain("notes/scratch.md");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/doc-group.test.ts`
Expected: FAIL module not found

- [ ] **Step 3: Write minimal implementation**

```ts
// src/shared/types.ts
export type DocReason =
  | { type: "main"; sourceRel: string }
  | { type: "wiki-hop"; fromRel: string; toRel: string }
  | { type: "user" };

export type DocCard = { relPath: string; reasons: DocReason[] };

export type SharedSettings = {
  frontend: {
    githubUrl: string;
    startCommand: string;
    origin: string;
    ignore: string[];
  };
};

export type LocalSettings = {
  frontendPath: string;
  githubToken: string | null;
  rejectedMains: string[];
  ui: Record<string, unknown>;
};
```

```ts
// src/shared/doc-group.ts
import type { DocCard, DocReason } from "./types";

export type GroupInput = {
  previous: DocCard[];
  loadedSources: string[];
  mains: Map<string, string>;
  wikiHops: { fromRel: string; toRel: string }[];
  userOpened: string[];
};

function pushReason(map: Map<string, DocReason[]>, rel: string, reason: DocReason) {
  const list = map.get(rel) ?? [];
  list.push(reason);
  map.set(rel, list);
}

export function recomputeGroup(input: GroupInput): { cards: DocCard[]; closed: string[] } {
  const reasons = new Map<string, DocReason[]>();
  const order: string[] = [];
  const add = (rel: string, reason: DocReason) => {
    if (!reasons.has(rel)) order.push(rel);
    pushReason(reasons, rel, reason);
  };

  for (const src of input.loadedSources) {
    const main = input.mains.get(src);
    if (main) add(main, { type: "main", sourceRel: src });
  }
  for (const hop of input.wikiHops) add(hop.toRel, { type: "wiki-hop", fromRel: hop.fromRel, toRel: hop.toRel });
  for (const rel of input.userOpened) add(rel, { type: "user" });

  const cards: DocCard[] = order.map((relPath) => ({ relPath, reasons: reasons.get(relPath) ?? [] }));
  const next = new Set(order);
  const closed = input.previous.map((c) => c.relPath).filter((p) => !next.has(p));
  return { cards, closed };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/doc-group.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/shared/types.ts src/shared/doc-group.ts tests/unit/doc-group.test.ts
git commit -m "feat: recompute page-tab document card membership"
```

---

### Task 8: config I/O와 New 워크스페이스 스캐폴드

**Files:**
- Create: `src/main/config-io.ts`
- Create: `src/main/workspace.ts`
- Create: `tests/integration/workspace.test.ts`

**Interfaces:**
- Consumes: `SharedSettings`, `LocalSettings` from `src/shared/types.ts`
- Produces: `readShared(root: string): SharedSettings`, `writeShared(root: string, s: SharedSettings): void`, `readLocal(root: string): LocalSettings | null`, `writeLocal(root: string, s: LocalSettings): void`, `createWorkspace(root: string, shared: SharedSettings): void`, `CONFIG_GITIGNORE` 상수

기본 로컬 값: `{ frontendPath: "", githubToken: null, rejectedMains: [], ui: {} }`.

- [ ] **Step 1: Write the failing test**

```ts
// tests/integration/workspace.test.ts
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { createWorkspace, readLocal, readShared } from "../../src/main/workspace";

describe("createWorkspace", () => {
  it("git inits and writes .config files including gitignore", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-ws-"));
    createWorkspace(root, {
      frontend: {
        githubUrl: "https://github.com/org/the-app.git",
        startCommand: "npm run dev",
        origin: "http://localhost:5173",
        ignore: []
      }
    });
    expect(readShared(root).frontend.githubUrl).toContain("the-app");
    expect(readLocal(root)?.rejectedMains).toEqual([]);
    const gi = readFileSync(join(root, ".config", ".gitignore"), "utf8");
    expect(gi).toContain("settings.local.json");
    expect(gi).toContain("*.local.json");
    writeFileSync(join(root, ".config", "probe.local.json"), "x");
    execFileSync("git", ["-C", root, "add", "-A"]);
    const tracked = execFileSync("git", ["-C", root, "status", "--porcelain"], { encoding: "utf8" });
    expect(tracked).not.toMatch(/settings\.local\.json|probe\.local\.json/);
  });

  it("refuses a non-empty directory", () => {
    const root = mkdtempSync(join(tmpdir(), "omn-ws-"));
    mkdirSync(join(root, "already"));
    expect(() =>
      createWorkspace(root, {
        frontend: {
          githubUrl: "https://github.com/org/the-app.git",
          startCommand: "npm run dev",
          origin: "http://localhost:5173",
          ignore: []
        }
      })
    ).toThrow(/empty/i);
  });
});
```

`createWorkspace`는 `src/main/workspace.ts`에서 `config-io`를 호출한다. 테스트는 `workspace.ts`만 import.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/integration/workspace.test.ts`
Expected: FAIL module not found

- [ ] **Step 3: Write minimal implementation**

`src/main/config-io.ts`: `mkdirSync` `.config`, JSON read/write with `ignore` default `[]`.  
`src/main/workspace.ts`: `readdirSync`가 비어 있지 않으면 throw. `execFileSync("git", ["init", root])`. 세 파일 기록.

`CONFIG_GITIGNORE = "settings.local.json\n*.local.json\n"`

Open 시 `settings.json` 없으면 throw `SETTINGS_MISSING` (이 테스트 다음에 단위로 커버하거나 같은 파일에 `it` 추가). 같은 태스크에서 Open 실패 테스트 하나 더 넣는다:

```ts
it("openWorkspace throws SETTINGS_MISSING without settings.json", () => {
  const root = mkdtempSync(join(tmpdir(), "omn-ws-"));
  expect(() => openWorkspace(root)).toThrow(/SETTINGS_MISSING/);
});
```

`openWorkspace(root)`는 shared를 읽고 local이 없으면 기본 local을 만든 뒤 `{ shared, local }`를 반환한다.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/integration/workspace.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/main/config-io.ts src/main/workspace.ts tests/integration/workspace.test.ts
git commit -m "feat: scaffold a docs workspace with shared and local config"
```

---

### Task 9: GitFrontend 검증·clone·pull

**Files:**
- Create: `src/main/git-frontend.ts`
- Create: `tests/integration/git-frontend.test.ts`

**Interfaces:**
- Consumes: `sameGitHubRepo` from `src/shared/github-url.ts`
- Produces: `verifyFrontendPath(frontendPath: string, githubUrl: string): { ok: true } | { ok: false; expected: string; actual: string | null; reason: "not-git" | "mismatch" | "empty" }`, `cloneFrontend(dest: string, githubUrl: string, token: string | null): void`, `pullFrontend(frontendPath: string): void`

- [ ] **Step 1: Write the failing test**

임시 bare repo를 만들고 clone한 뒤 `verifyFrontendPath`가 같은 URL(https vs 경로)을 통과하는지, 다른 URL은 mismatch인지, 빈 폴더는 `reason: "empty"`인지 검증한다.

```ts
it("accepts a clone whose origin matches githubUrl", () => {
  // mkdtemp, git init --bare, clone into dest, then
  // verifyFrontendPath(dest, originUrl).ok === true
});
it("rejects a different origin", () => {
  // verifyFrontendPath(dest, "https://github.com/org/other.git").ok === false
  // reason === "mismatch"
});
it("reports empty directory as empty", () => {
  expect(verifyFrontendPath(emptyDir, url).reason).toBe("empty");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/integration/git-frontend.test.ts`
Expected: FAIL module not found

- [ ] **Step 3: Write minimal implementation**

`existsSync(join(path, ".git"))` 없으면 `not-git` (단, 디렉터리가 없거나 `readdir`이 빈 배열이면 `empty`). `simple-git`으로 `getRemotes(true)`의 origin URL과 `sameGitHubRepo`. clone은 `simple-git().clone(url, dest)`. token이 있으면 https URL에 `https://x-access-token:${token}@github.com/...`로 바꿔 clone/pull. pull은 `git.pull()`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/integration/git-frontend.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/main/git-frontend.ts tests/integration/git-frontend.test.ts package.json package-lock.json
git commit -m "feat: verify, clone, and pull the frontend git repo"
```

---

### Task 10: GitDocs status·commit·pull·push

**Files:**
- Create: `src/main/git-docs.ts`
- Create: `tests/integration/git-docs.test.ts`

**Interfaces:**
- Consumes: 없음
- Produces: `docsStatus(root: string): { porcelain: string }`, `docsCommit(root: string, message: string): void`, `docsPull(root: string): void`, `docsPush(root: string): void`, `docsAddRemote(root: string, url: string): void`

실패 시 throw하고 메시지 문자열을 남긴다. 머지 UI 없음.

- [ ] **Step 1: Write the failing test**

로컬 bare remote에 commit → push → 두 번째 clone에서 pull이 파일을 가져오는지 검증.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/integration/git-docs.test.ts`
Expected: FAIL module not found

- [ ] **Step 3: Write minimal implementation**

`simple-git(root)`. commit은 `add('.')` 후 `commit(message)`. pull/push는 기본 remote. 에러는 `Error`로 재throw (`err.message`).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/integration/git-docs.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/main/git-docs.ts tests/integration/git-docs.test.ts
git commit -m "feat: commit, pull, and push the docs workspace repo"
```

---

### Task 11: 샘플 frontend 픽스처

**Files:**
- Create: `fixtures/sample-frontend/package.json`
- Create: `fixtures/sample-frontend/vite.config.ts`
- Create: `fixtures/sample-frontend/index.html`
- Create: `fixtures/sample-frontend/src/main.tsx`
- Create: `fixtures/sample-frontend/src/App.tsx`
- Create: `fixtures/sample-frontend/src/pages/Home.tsx`
- Create: `fixtures/sample-frontend/src/pages/Settings.tsx`
- Create: `fixtures/sample-frontend/src/pages/LazyPage.tsx`
- Create: `fixtures/sample-frontend/src/shared/Hero.tsx`
- Create: `fixtures/sample-frontend/src/App.css`
- Create: `fixtures/sample-frontend/src/logo.png` (1x1 PNG 바이너리)
- Create: `fixtures/expected-sources.json`

**Interfaces:**
- Consumes: 없음
- Produces: Vite 앱, `npm run dev` → `http://localhost:5173`. 경로 `/`, `/settings`, `/lazy`. expected-sources는 각 경로의 텍스트 소스 상대 경로 배열.

- [ ] **Step 1: Write the failing test**

`tests/integration/sample-frontend.test.ts`: `expected-sources.json`을 읽고 키가 `/`, `/settings`, `/lazy`인지, `/`는 `Home.tsx`와 `Hero.tsx`를 포함하고 `logo.png`는 없는지, `/settings`는 `Home.tsx`를 포함하지 않는지, `/lazy`는 `LazyPage.tsx`를 포함하는지 assert. 파일이 없으면 FAIL.

JSON 예:

```json
{
  "/": ["src/main.tsx", "src/App.tsx", "src/App.css", "src/pages/Home.tsx", "src/shared/Hero.tsx"],
  "/settings": ["src/main.tsx", "src/App.tsx", "src/App.css", "src/pages/Settings.tsx"],
  "/lazy": ["src/main.tsx", "src/App.tsx", "src/App.css", "src/pages/Home.tsx", "src/shared/Hero.tsx", "src/pages/LazyPage.tsx"]
}
```

`/lazy`는 Home에서 버튼을 눌러 `import("./pages/LazyPage")` 한 뒤의 집합이다. 초기 `/lazy` 라우트는 `App.tsx`에서 `/lazy` 경로가 lazy component를 쓰도록 한다.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/integration/sample-frontend.test.ts`
Expected: FAIL file not found

- [ ] **Step 3: Write minimal implementation**

React Router 없이 `window.location.pathname`으로 분기. `/`는 Home+Hero, `/settings`는 Settings만, `/lazy`는 `React.lazy(() => import("./pages/LazyPage"))`. `vite.config.ts`의 `server.port = 5173`. `logo.png`는 Home에서 `<img src={logo} />`로 로드. `fixtures/sample-frontend`에서 `npm install`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/integration/sample-frontend.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add fixtures tests/integration/sample-frontend.test.ts
git commit -m "feat: add Vite React fixture app for page-to-source tests"
```

---

### Task 12: DevServer 매니저

**Files:**
- Create: `src/main/dev-server.ts`
- Create: `tests/integration/dev-server.test.ts`

**Interfaces:**
- Consumes: 없음
- Produces: `class DevServer { start(cwd: string, command: string, origin: string): Promise<void>; stop(): void; onLog(cb: (chunk: string) => void): void; get logs(): string; get running(): boolean }`

`start`는 `command`를 `shell: true`, `cwd`로 spawn. origin에 30초 안에 HTTP 200/404 아무 응답이면 resolve. 실패·타임아웃이면 reject하고 `logs`에 stdout/stderr를 남긴다.

- [ ] **Step 1: Write the failing test**

성공: `cwd=fixtures/sample-frontend`, `command=npm run dev`, `origin=http://localhost:5173` (테스트는 `port` 충돌을 피하기 위해 `startCommand`를 `npx vite --port 5179`로, origin을 `http://127.0.0.1:5179`로 둔다). `fetch(origin)` 성공 후 `stop()`.

실패: `command=node -e "process.exit(1)"`, origin `http://127.0.0.1:1` → reject, `logs` non-empty.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/integration/dev-server.test.ts`
Expected: FAIL module not found

- [ ] **Step 3: Write minimal implementation**

`node:child_process` `spawn`. 500ms 간격으로 `fetch(origin, { signal: AbortSignal.timeout(500) })`. 30s 후 reject `ORIGIN_TIMEOUT`. 프로세스 non-zero exit이면 reject `START_FAILED`. `stop`은 `tree-kill` 또는 `proc.kill("SIGTERM")`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/integration/dev-server.test.ts`
Expected: PASS (fixture `npm install` 되어 있어야 함)

- [ ] **Step 5: Commit**

```bash
git add src/main/dev-server.ts tests/integration/dev-server.test.ts
git commit -m "feat: start and stop the frontend dev server with origin wait"
```

---

### Task 13: 파일 watcher와 외부 수정 정책

**Files:**
- Create: `src/main/file-watcher.ts`
- Create: `tests/integration/file-watcher.test.ts`

**Interfaces:**
- Consumes: 없음
- Produces: `class WorkspaceWatcher { watch(docsRoot: string, frontendRoot: string): void; markSelfWrite(absPath: string): void; close(): void; on(event: "doc-change" | "doc-delete" | "frontend-change" | "frontend-delete", cb: (absPath: string) => void): void }`

`markSelfWrite` 후 1.5초 안의 같은 경로 이벤트는 무시.

- [ ] **Step 1: Write the failing test**

임시 파일 write → `doc-change`. `markSelfWrite` 후 write → 이벤트 없음(1초 wait). unlink → `doc-delete`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/integration/file-watcher.test.ts`
Expected: FAIL module not found

- [ ] **Step 3: Write minimal implementation**

chokidar `ignored: /(^|[\/])node_modules/`. docsRoot는 `**/*.md`. frontendRoot는 소스 확장자.

Renderer가 미저장 버퍼를 가진 경우의 대화상자는 UI 태스크에서 `doc-change`를 받아 dirty면 prompt한다. watcher 자체는 항상 이벤트를 보낸다 (self-write 제외).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/integration/file-watcher.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/main/file-watcher.ts tests/integration/file-watcher.test.ts package.json package-lock.json
git commit -m "feat: watch docs and frontend files and ignore self-writes"
```

---

### Task 14: Electron 셸과 IPC

**Files:**
- Create: `electron.vite.config.ts`
- Create: `src/main/index.ts`
- Create: `src/preload/index.ts`
- Create: `src/renderer/index.html`
- Create: `src/renderer/main.tsx`
- Create: `src/renderer/App.tsx`
- Create: `src/renderer/styles.css`
- Create: `src/renderer/components/TitleBar.tsx`
- Create: `src/renderer/components/PageTabs.tsx`
- Create: `src/renderer/components/BrowserPane.tsx`
- Create: `src/renderer/components/DocCardStack.tsx`
- Create: `src/renderer/components/DocCard.tsx`
- Create: `src/renderer/components/OpenDocTabs.tsx`
- Create: `src/renderer/components/WorkspaceRail.tsx`
- Modify: `package.json` (electron, electron-vite, react, react-dom, scripts `dev`/`build`)

**Interfaces:**
- Consumes: Task 8–13 모듈
- Produces: `window.api` 아래 IPC. 채널 이름 고정:

```
workspace:new, workspace:open, workspace:state
server:start, server:stop, server:logs
page:add, page:close, page:activate, page:setPath
docs:read, docs:write, docs:create, docs:tree
mains:respond   # { accept: boolean }
rejected:list, rejected:remove, rejected:create
gitDocs:status, gitDocs:commit, gitDocs:pull, gitDocs:push
gitFrontend:verify, gitFrontend:clone, gitFrontend:pull
events: sources, missing-mains, doc-change, doc-delete, server-exit, server-log
```

레이아웃: TitleBar(New/Open, 서버 버튼) → PageTabs → row: BrowserPane | DocCardStack | OpenDocTabs | WorkspaceRail(아이콘 파일/git/거절/로그). 데이터-testid:

- `title-new`, `title-open`, `title-server`
- `page-tab`, `page-tab-add`, `path-input`
- `doc-card`, `doc-card-header`, `open-doc-tab`
- `rail-files`, `rail-git`, `rail-rejected`, `rail-logs`
- `dialog-missing-mains`, `dialog-accept`, `dialog-reject`
- `wiki-link`, `wiki-broken`

이 태스크에서는 **레이아웃 골격과 IPC 스텁**만. WebContentsView·CDP·CodeMirror는 다음 태스크. BrowserPane은 path input + `data-testid="browser-placeholder"` 빈 영역. 카드는 파일명만 표시.

- [ ] **Step 1: Write the failing test**

`tests/e2e/smoke.test.ts`는 Playwright Electron을 쓰므로 이 태스크에서는 단위 대신 `tests/integration/ipc-channels.test.ts`에서 preload가 export하는 `API_CHANNELS` 배열이 위 목록과 같은지 assert. 파일이 없으면 FAIL.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/integration/ipc-channels.test.ts`
Expected: FAIL

- [ ] **Step 3: Write minimal implementation**

electron-vite 표준 엔트리. `BrowserWindow` + preload. `contextIsolation: true`. App.tsx는 빈 탭 하나(`path: "/"`)와 4열 레이아웃. New/Open은 `dialog.showOpenDialog`. 아직 마법사 상세는 다음 태스크에서 연결하되, `title-new` 클릭 시 빈 폴더 선택 → `createWorkspace` + prompt로 githubUrl/startCommand/origin/frontendPath를 받는다 (첫 버전: `window.prompt` 네 번 또는 간단한 modal). E2E가 채울 수 있도록 modal에 testid `wizard-github`, `wizard-start`, `wizard-origin`, `wizard-frontend`, `wizard-submit`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/integration/ipc-channels.test.ts`
Expected: PASS. 수동: `npm run dev`로 창이 뜨고 제목이 `my-app-note`.

- [ ] **Step 5: Commit**

```bash
git add electron.vite.config.ts src/main/index.ts src/preload/index.ts src/renderer package.json package-lock.json tests/integration/ipc-channels.test.ts
git commit -m "feat: add Electron shell layout and IPC channel map"
```

---

### Task 15: 문서 카드 편집기 (CodeMirror + 위키 렌더)

**Files:**
- Create: `src/renderer/components/MdEditor.tsx`
- Modify: `src/renderer/components/DocCard.tsx`
- Create: `tests/unit/wiki-render.test.ts` (렌더 HTML에 wiki class)

**Interfaces:**
- Consumes: `parseWikiLinks`, `resolveWikiTarget` from `src/shared/wiki.ts`
- Produces: `MdEditor` props `{ value: string; mode: "source" | "preview" | "split"; files: string[]; onChange(value: string): void; onWikiClick(target: string, broken: boolean): void }`

- [ ] **Step 1: Write the failing test**

```ts
import { wikiToHtml } from "../../src/renderer/lib/wiki-html";
it("marks broken links", () => {
  const html = wikiToHtml("[[Missing]]", []);
  expect(html).toContain("wiki-broken");
});
it("marks resolved links", () => {
  const html = wikiToHtml("[[Home]]", ["src/Home.md"]);
  expect(html).toContain("wiki-link");
  expect(html).not.toContain("wiki-broken");
});
```

`src/renderer/lib/wiki-html.ts`를 만든다.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/wiki-render.test.ts`
Expected: FAIL

- [ ] **Step 3: Write minimal implementation**

markdown-it + 커스텀 plugin이 `[[...]]`를 `<a data-testid="wiki-link" data-target="..." class="wiki-link|wiki-broken">`로 바꾼다. CodeMirror 6 `markdown` language. 카드 헤더 버튼이 `mode`를 순환: source → preview → split. `docs:write`는 debounce 400ms. 저장 전 `ensureSourceFrontmatter` (메인 카드만, `sourceRel` prop이 있을 때).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/wiki-render.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/renderer/components/MdEditor.tsx src/renderer/components/DocCard.tsx src/renderer/lib/wiki-html.ts tests/unit/wiki-render.test.ts package.json package-lock.json
git commit -m "feat: edit and preview markdown cards with wiki links"
```

---

### Task 16: WebContentsView, CDP, 메인 문서 생성 흐름

**Files:**
- Create: `src/main/cdp-source-index.ts`
- Create: `src/main/page-session.ts`
- Modify: `src/main/index.ts`
- Create: `tests/integration/cdp-source-index.test.ts` (소스맵 JSON 픽스처로 경로 추출 함수만 테스트)
- Create: `src/shared/sourcemap-paths.ts`

**Interfaces:**
- Consumes: `isProjectSource`, `missingMainSources`, `resolveMainDocRelPath`, `renderMainDocTemplate`, `recomputeGroup`, `DevServer`
- Produces: `extractSourcesFromSourceMap(map: { sources?: string[] }, frontendRoot: string): string[]`, `PageSession`이 탭마다 WebContentsView를 생성·숨김·loadURL(`origin+path`). `Debugger.scriptParsed`에서 sourceMapURL을 fetch/parse. 1초 idle 후 필터된 상대 경로 배열을 renderer로 `sources` 이벤트.

missing mains가 있으면 renderer가 `dialog-missing-mains`를 띄운다. accept → 템플릿 파일 생성 후 그룹 재계산. reject → `addRejected` 후 local 저장.

한 홉 위키: 각 메인 md를 읽어 `parseWikiLinks` → `resolveWikiTarget`(문서 repo의 모든 `.md` 목록) → `wikiHops`로 `recomputeGroup`.

- [ ] **Step 1: Write the failing test**

```ts
it("maps file:// and webpack sources under frontend root", () => {
  const root = "/app/frontend";
  expect(
    extractSourcesFromSourceMap(
      { sources: ["file:///app/frontend/src/pages/Home.tsx", "webpack://lib/index.js"] },
      root
    )
  ).toEqual(["src/pages/Home.tsx"]);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/integration/cdp-source-index.test.ts`
Expected: FAIL

- [ ] **Step 3: Write minimal implementation**

`extractSourcesFromSourceMap`: `file://`를 path로, frontendRoot prefix를 떼고 `isProjectSource`. webpack/`../`는 root 안으로 들어올 때만.  
`page-session.ts`: Electron `WebContentsView`, bounds는 창 resize와 BrowserPane getBoundingClientRect를 IPC `browser:bounds`로 동기화. 비활성 탭 `view.setVisible(false)`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/integration/cdp-source-index.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/main/cdp-source-index.ts src/main/page-session.ts src/shared/sourcemap-paths.ts src/main/index.ts tests/integration/cdp-source-index.test.ts
git commit -m "feat: collect page sources via CDP and create missing main docs"
```

---

### Task 17: 세로 탭 스크롤 동기화, watcher UI, 거절 목록, git 패널

**Files:**
- Modify: `src/renderer/components/DocCardStack.tsx`
- Modify: `src/renderer/components/OpenDocTabs.tsx`
- Modify: `src/renderer/components/WorkspaceRail.tsx`
- Modify: `src/renderer/App.tsx`

**Interfaces:**
- Consumes: `recomputeGroup`, watcher events, `git-docs`, `rejected-mains`
- Produces: IntersectionObserver로 가장 많이 보이는 카드 id를 `open-doc-tab`에 `data-active="true"`. 탭 클릭 `scrollIntoView`. dirty 카드에 `doc-change`면 modal `dialog-external` (가져오기/유지). `doc-delete`면 카드 제거. 거절 목록 우클릭 메뉴 `rejected-remove`, `rejected-create`.

- [ ] **Step 1: Write the failing test**

이 동작은 E2E에서 검증한다. 이 태스크에서는 `tests/unit/active-card.test.ts`에 순수 함수:

```ts
export function activeCardId(ratios: { id: string; ratio: number }[]): string | null {
  if (ratios.length === 0) return null;
  return [...ratios].sort((a, b) => b.ratio - a.ratio)[0].id;
}
```

`src/shared/active-card.ts`

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/active-card.test.ts`
Expected: FAIL

- [ ] **Step 3: Write minimal implementation**

`activeCardId` + DocCardStack observer. Rail 패널 4개. Git 폼: message input `git-message`, buttons `git-commit`, `git-pull`, `git-push`, remote input `git-remote` + `git-add-remote` (`docsAddRemote`). 에러 텍스트 `git-error`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/active-card.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/shared/active-card.ts src/renderer tests/unit/active-card.test.ts
git commit -m "feat: sync open-doc tabs with card scroll and wire rail panels"
```

---

### Task 18: Playwright Electron E2E와 CI

**Files:**
- Create: `playwright.config.ts`
- Create: `tests/e2e/helpers.ts`
- Create: `tests/e2e/workspace.spec.ts`
- Create: `tests/e2e/pages.spec.ts`
- Create: `tests/e2e/docs.spec.ts`
- Create: `tests/e2e/server-fail.spec.ts`
- Create: `.github/workflows/ci.yml`
- Modify: `package.json` scripts `"test:e2e": "playwright test"`, `"test:e2e:headed": "playwright test --headed"`

**Interfaces:**
- Consumes: 실앱 + `fixtures/sample-frontend` + `fixtures/expected-sources.json`
- Produces: 스펙 §15.4 시나리오 1–9

- [ ] **Step 1: Write the failing tests**

`helpers.ts`:

```ts
export async function launchApp(tmpDocs: string) {
  const { _electron } = await import("playwright");
  const app = await _electron.launch({
    args: [".", `--workspace=${tmpDocs}`],
    env: { ...process.env, MY_APP_NOTE_E2E: "1" }
  });
  const page = await app.firstWindow();
  return { app, page };
}
```

E2E에서 매번 sample-frontend 복사본에 `git init` + `git remote add origin https://github.com/org/the-app.git` (settings.json의 githubUrl과 동일).

시나리오별 spec 파일에서 `data-testid`로 클릭. 서버 실패 시나리오는 wizard startCommand를 `node -e "process.exit(1)"`로.

CI workflow: `npm test` 후 `npx playwright install` + `npm run test:e2e`. `timeout-minutes: 20`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx playwright test tests/e2e/workspace.spec.ts`
Expected: FAIL (앱 미완성 또는 셀렉터 없음) — 구현이 앞 태스크까지 되어 있으면 이 태스크에서 헬퍼·플래그만 맞추면 PASS로 고친다.

Main은 `MY_APP_NOTE_E2E=1`이면 파일 다이얼로그 대신 env `E2E_DOCS`, `E2E_FRONTEND`를 쓰도록 한다. 테스트가 임시 폴더를 env로 넘긴다.

- [ ] **Step 3: Write minimal implementation**

`src/main/index.ts`에서 e2e env 분기. Playwright 설정 `testDir: tests/e2e`. CI yaml:

```yaml
name: ci
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: "20" }
      - run: npm ci
      - run: npm test
      - run: npm --prefix fixtures/sample-frontend ci
      - run: npx playwright install --with-deps chromium
      - run: npm run test:e2e
```

Linux에서 Electron E2E는 `xvfb-run`이 필요할 수 있다. workflow에 `npx playwright test` 대신 `xvfb-run -a npm run test:e2e`를 쓴다.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test && npm run test:e2e`
Expected: 단위·통합·E2E 모두 PASS. E2E 9개 시나리오 커버.

- [ ] **Step 5: Commit**

```bash
git add playwright.config.ts tests/e2e .github/workflows/ci.yml src/main/index.ts package.json package-lock.json
git commit -m "test: run Playwright against the real Electron app in CI"
```

---

## Self-review (spec coverage)

| Spec | Task |
|---|---|
| GitHub URL 검증 | 1, 9 |
| 경로 미러·충돌 | 2, 16 |
| 소스 필터 | 3, 16 |
| 위키 | 4, 15 |
| 메인 템플릿·frontmatter | 5, 15–16 |
| 거절 목록 | 6, 16–17 |
| 그룹 닫기 | 7, 16–17 |
| New/Open config | 8, 14 |
| Git frontend/docs | 9, 10, 17 |
| 샘플 frontend | 11 |
| DevServer 30s | 12, 18 |
| Watcher·외부 수정 | 13, 17, 18 |
| 레이아웃·카드·레일 | 14, 15, 17 |
| CDP·페이지 탭 | 16, 18 |
| E2E 1–9 + CI | 18 |
| 비범위 PR/머지/Computer Use | 만들지 않음 |

Placeholder 없음. 타입 이름: `SharedSettings`, `LocalSettings`, `DocCard`, `recomputeGroup`, `missingMainSources`, `sameGitHubRepo`를 전 태스크에서 동일하게 사용.
