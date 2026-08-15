# my-app-note 설계

날짜: 2026-08-15  
상태: 승인됨 (구현 전 스펙 리뷰 대기)  
제품 이름: **my-app-note**  
저장소 폴더는 당분간 `oh-my-note`여도 되고, 앱 표시 이름·윈도우 타이틀은 `my-app-note`를 쓴다. 설정 파일 이름은 앱 이름에 묶지 않는다.

UI 크롬·설정 화면·통합 안내는 `2026-08-15-vscode-ui-settings-design.md`가 §6과 타이틀바 마법사를 개정한다.  
파일 모드 라우팅(`file://` 우선, 서버는 보조)은 `2026-08-15-file-mode-routing-design.md`가 §4.1 필수 필드와 §8을 개정한다.

## 1. 목적

문서 git 저장소를 워크스페이스로 열고, 연결된 frontend를 개발 모드로 실행한 뒤, 내장 브라우저에서 연 **페이지가 실제로 로드한 소스 파일**에 대응하는 마크다운을 옆에 붙여 읽고 고친다.

이 앱의 역할은 **실행, 브라우징, 문서 view, 수동 편집, 문서 git 동기화**다. 메인 md 스텁을 만드는 것(§9)은 이 앱이 한다. 본문을 AI가 채우거나 문서를 자동 관리하는 기능은 없다. frontend 커밋도 하지 않는다. 외부에서 바뀐 파일은 감시해서 반영한다.

## 2. 비범위 (첫 스펙)

- GitHub PR, 이슈, 리뷰 UI (이후 단계)
- frontend repo에 대한 commit/push
- 문서 자동 작성·관리 에이전트
- 스택별 라우터 파싱, repo 전체 메인 문서 일괄 생성
- 임의 URL 브라우징 (frontend origin 밖)
- 문서 git 충돌 머지 UI
- Tauri 또는 VS Code/Cursor 확장

## 3. 아키텍처

Electron 데스크톱 앱. 프로세스는 셋이다.

| 프로세스 | 책임 |
|---|---|
| Main | git, 개발 서버 spawn/kill, 파일 감시, config I/O, CDP 연결, 창 |
| Renderer (쉘) | 페이지 탭, 주소창, 서버 버튼, 문서 카드 스택, 워크스페이스 레이어 |
| WebContentsView | 실행 중인 frontend 페이지. 쉘과 분리 |

상단 탭마다 WebContentsView를 하나씩 둔다. 비활성 탭은 숨기고 로드 상태는 유지한다. 소스 목록은 탭마다 저장한다. 해당 뷰가 로드를 끝내고 1초 idle이 되거나, 소스 집합이 바뀌면 그 뷰에 CDP를 붙여 다시 수집한다.

기술 선택:

- Electron + TypeScript
- 쉘 UI: React
- md 소스 편집: CodeMirror 6
- md 렌더: 위키링크를 지원하는 markdown 렌더러
- git: 시스템 `git` (simple-git 등). 머신에 git이 있어야 한다
- 파일 감시: chokidar
- 소스 추적: `webContents.debugger` (CDP) + 소스맵

## 4. 워크스페이스와 config

워크스페이스는 **문서 git repo 루트**다. frontend git repo는 로컬 clone 경로로만 연결한다.

```text
<docs-repo>/
  .config/
    settings.json          # 공유, 커밋함
    settings.local.json    # 로컬, 커밋 안 함
    .gitignore
  src/pages/Home.md        # 메인 문서 (경로 미러)
  concepts/auth.md         # 자유 문서
```

`.config/.gitignore` 내용:

```
settings.local.json
*.local.json
```

### 4.1 공유 `settings.json`

```json
{
  "frontend": {
    "githubUrl": "https://github.com/org/the-app.git",
    "startCommand": "npm run dev",
    "origin": "http://localhost:5173",
    "ignore": []
  }
}
```

- `githubUrl`: frontend 원격 저장소. clone 검증과 최초 clone에 사용한다.
- `startCommand`: frontend clone 루트를 cwd로 실행한다.
- `origin`: 내장 브라우저 베이스 URL. 주소창에는 이 origin 아래 **path**만 입력한다.
- `ignore`: 소스 후보에서 추가로 뺄 glob. `node_modules`와 바이너리는 기본 제외라 여기 안 적어도 된다.

필수는 `githubUrl`, `startCommand`, `origin`이다.

### 4.2 로컬 `settings.local.json`

```json
{
  "frontendPath": "/absolute/path/to/frontend-clone",
  "githubToken": null,
  "rejectedMains": ["src/app.css"],
  "ui": {}
}
```

- `frontendPath`: frontend clone 절대 경로
- `githubToken`: clone/pull/push용. 없으면 git 원격 작업만 막고 로컬 열기·서버·편집은 된다. 파일은 gitignore된다
- `rejectedMains`: 메인 문서 생성을 거절한 소스 경로. frontend repo 루트 기준 상대 경로, POSIX 구분자(`/`)
- `ui`: 창 분할 비율 등. 없어도 된다

GitHub 인증은 첫 버전에서 이 필드만 쓴다. OS 키체인은 이후.

### 4.3 clone 검증

`frontendPath`의 `git remote get-url origin`(또는 설정된 remote URL)을 정규화한 값이 `githubUrl`과 **같은 저장소**여야 한다.

같은 저장소 판정: host + owner + repo 이름이 같다. `.git` 접미사, `https` vs `ssh` vs `git@` 차이는 무시한다. 다른 저장소면 경로를 저장하지 않고, 설정 URL과 실제 remote를 보여 준다.

git 저장소가 아니면 (`.git` 디렉터리 없음) 실패다. 빈 디렉터리면 `githubUrl`로 clone할지 묻고, 승인 시 clone 후 다시 검증한다.

## 5. New / Open

**Open** — 기존 문서 git 폴더를 연다. `.config/settings.json`이 없으면 거절하고 New를 안내한다. `settings.local.json`이 없으면 만들고 `frontendPath`를 받은 뒤 검증한다.

**New** — 빈 폴더를 고른다. 경로가 없으면 만들고, 파일이 이미 있으면 거절한다.

1. `git init`
2. `.config/settings.json`, `.config/.gitignore`, `.config/settings.local.json` 생성
3. 마법사: `githubUrl`, `startCommand`, `origin` → `frontendPath` → 검증, 없으면 clone

문서 repo의 GitHub remote는 New 때 만들지 않는다. 이후 GitDocs에서 `remote add` / push로 연결한다.

한 창은 워크스페이스 하나다. 첫 버전에서 다른 문서 repo를 열면 **현재 창을 교체**한다.

## 6. UI와 탭 모델

창 상단(전역): New/Open, 서버 시작/중지.

본문은 왼쪽에서 오른쪽으로:

1. **브라우저** — 활성 페이지 탭의 WebContentsView와 path 주소창
2. **문서 뷰** — 그 페이지 탭의 문서 카드 스택
3. **열린 문서 탭** — 카드 순서와 같은 얇은 세로 탭 (스크롤 동기화)
4. **워크스페이스 레이어** — 파일 트리, git, 거절 목록, 서버 로그. 아이콘으로 역할을 바꾸고 접을 수 있다. **페이지 탭과 무관** (전역)

```text
[ New/Open ] [ ▶ 서버 ]
[ /home ] [ /settings ] [ /lazy ] [+]          ← 페이지 세션 탭 (브라우저+문서를 묶음)
+------------------+------------------+--+--+
| path 주소창       | Home.md 카드      |H |파일|
| WebContentsView  | useAuth.md 카드   |A |트리|
| (이 탭의 페이지)   | 로그인흐름.md 카드 |L | ⋮ |
+------------------+------------------+--+--+
                              열린문서탭  아이콘
```

**상단 페이지 탭** = 페이지 세션 하나. 각 탭은 WebContentsView + 문서 카드 그룹을 가진다. 탭을 바꾸면 브라우저와 문서 뷰가 같이 바뀐다. `+`는 새 탭(기본 path `/`). 주소창 path를 바꾸면 그 탭의 경로가 바뀌고 소스·문서를 다시 모은다.

**문서 뷰**는 파일을 이어 붙이지 않는다. 파일마다 **카드**다.

- 카드 헤더: 파일 이름, 소스/미리보기 전환 (카드 단위)
- 카드 본문: 그 파일의 에디터 또는 렌더
- 카드를 세로로 쌓아 스크롤한다
- 뷰포트에 가장 많이 보이는 카드가 활성 세로 탭이 된다
- 세로 탭을 누르면 그 카드로 점프한다

위키 링크 클릭은 **새 페이지 탭이 아니라** 현재 그룹에 카드를 추가한다. 이미 있으면 그 카드로 스크롤한다.

**워크스페이스 레이어** 아이콘 역할 (첫 스펙):

| 아이콘 | 패널 |
|---|---|
| 파일 | 문서 repo 트리. 클릭하면 현재 페이지 그룹에 카드로 연다 |
| git | 문서 repo status, commit, pull, push |
| 거절 | `rejectedMains` 목록 (제거 / 메인 생성) |
| 로그 | 개발 서버 stdout/stderr |

## 7. 컴포넌트

| 컴포넌트 | 책임 |
|---|---|
| Workspace | New/Open, `.config/` 생성·로드, 창당 워크스페이스 하나 |
| DevServer | `startCommand` 실행/중지, stdout/stderr 로그, origin이 30초 안에 응답할 때까지 대기 |
| EmbeddedBrowser | path 입력, origin 결합, 탭↔WebContentsView |
| CdpSourceIndex | 로드된 스크립트 + 소스맵 → frontend 루트 아래 프로젝트 파일 |
| DocLinker | 소스 ↔ 메인 md 미러, 생성 확인, 거절 목록 |
| WikiEngine | `[[링크]]` 파싱·해석, 클릭 시 그룹에 열기 |
| SideDocGroup | 페이지 탭별 문서 카드 스택, 스크롤↔세로 탭, 추가/닫기 |
| MdEditor | 카드 안 소스 편집 + 렌더 전환 또는 좌우 분할 |
| WorkspaceRail | 전역 오른쪽 레이어: 파일 트리, git, 거절 목록, 서버 로그 |
| FileWatcher | 문서·frontend 파일 변경, 탭 닫기, 충돌 확인 |
| GitDocs | 문서 repo status, commit, pull, push |
| GitFrontend | clone, remote 검증, pull만 |
| RejectedMains | 거절 목록 UI (제거 / 지금 생성) |

## 8. 페이지 → 소스 → 문서 흐름

1. 서버가 떠 있고 origin이 30초 안에 응답하면 활성 탭이 `origin + path`를 로드한다.
2. 로드 완료 후 1초 idle이 지나면 CDP로 스크립트를 모은다. 소스맵으로 원본을 풀고 frontend 루트 안으로 들어올 때만 남긴다.
3. 제외: `node_modules`, 바이너리(이미지, 폰트, wasm 등), `settings.json`의 `ignore`, `.map` 파일. 포함: `js/jsx/ts/tsx/mjs/cjs/vue/svelte/css/scss/sass/less/json/html` 등 텍스트 소스.
4. 서버 전용 파일(API route, Server Component 등 브라우저에 안 나온 것)은 추적하지 않는다.
5. 각 소스에 대해 메인 md를 찾거나 생성 흐름을 탄다 (§9).
6. 그룹에 메인 md를 **카드**로 소스 발견 순으로 넣고, 각 메인에서 **한 홉** `[[위키링크]]` 대상을 링크 등장 순으로 카드로 붙인다.
7. 사용자는 카드에서 읽고 쓰고, 새 md를 추가할 수 있다. 저장은 문서 repo에 바로 쓴다. commit은 워크스페이스 레이어의 git 패널에서 한다.

동적 import로 소스 집합이 늘어나면 4–6을 다시 한다. 이미 열린 문서는 유지하고, 새로 필요한 메인만 생성 흐름을 탄다.

## 9. 메인 문서 생성

메인 문서 위치는 **경로 미러**다. frontend 루트 상대 경로의 마지막 확장자만 `.md`로 바꾼다.

- `src/pages/Home.tsx` → 문서 repo의 `src/pages/Home.md`

같은 `.md` 경로를 다른 소스가 이미 쓰고 있으면 (`source` frontmatter가 다른 파일) `Home.tsx.md`처럼 **원래 확장자를 넣은 이름**을 쓴다.

내용은 자유다. 지켜야 할 것은 소스 연결뿐이다. 생성 템플릿:

```md
---
source: src/pages/Home.tsx
---
# Home.tsx
```

`source`는 frontend 루트 기준 상대 경로다. 사용자가 지워도 미러 경로로 다시 짝을 찾고, 저장 시 frontmatter가 없으면 앱이 `source`를 다시 넣는다. 본문과 다른 frontmatter는 건드리지 않는다.

### 9.1 시점

워크스페이스 오픈이나 repo 전체 스캔이 아니다. **현재 상단 탭에서 CDP가 텍스트 소스를 모은 직후**다. 최초 로드, path 변경, 동적 import로 빠진 메인이 생겼을 때.

### 9.2 일괄 확인

빠진 메인이 N개여도 대화상자는 **한 번**이다. 목록을 보여주고 일괄 승인 또는 일괄 거절한다.

- **승인**: 목록 전부를 템플릿으로 생성하고 그룹에 연다.
- **거절**: 전부 `rejectedMains`에 넣는다. 이후 그 파일이 로드되어도 묻지 않고 메인 탭도 만들지 않는다.

이미 `rejectedMains`에 있는 파일은 대화상자 후보에서 뺀다.

### 9.3 거절 목록

쉘에서 거절 목록을 볼 수 있다. 항목 우클릭:

- **목록에서 제거**: `rejectedMains`에서 삭제. 다음에 그 소스가 로드되면 다시 생성 여부를 묻는다.
- **메인 문서 생성**: 미러 경로에 만들고 목록에서 뺀다. 현재 탭이 그 소스를 쓰고 있으면 사이드 그룹에도 바로 넣는다.

메인 파일을 디스크에서 지웠는데 거절 목록에도 없으면, 그 페이지를 다시 모을 때 생성 대화상자에 다시 나타난다.

## 10. 위키 링크

Obsidian 스타일:

- `[[Note]]`
- `[[path/to/Note]]`
- `[[Note|표시 이름]]`

대상은 `.md` 있거나 없이 문서 repo 안에서 찾는다.

해석 순서:

1. 문서 루트 기준 상대 경로가 정확히 맞으면 그것
2. 아니면 `.md` 파일 basename(확장자 제외)이 유일한 것
3. 0개 또는 2개 이상이면 깨진 링크

깨진 링크는 렌더에서 구분하고, 클릭 시 **지금 md를 만들지** 한 번 묻는다. 승인 시 위치는 `[[path/to/Note]]`면 문서 루트의 `path/to/Note.md`, `[[Note]]`면 문서 루트의 `Note.md`다. 이 문서는 메인이 아니다 (`source` frontmatter 없음).

메인 문서가 아닌 노트는 문서 repo **아무 경로**에 둘 수 있다.

## 11. 그룹 멤버십과 탭 닫기

현재 상단 탭 그룹에 들어가는 문서:

- 로드된 각 소스의 메인 md (거절·부재 제외)
- 그 메인들에서 한 홉 위키 대상
- 사용자가 이 그룹에서 연 추가 문서 (위키 클릭, 신규 추가, 거절 목록에서 생성)

닫기:

- 소스 파일이 삭제되었거나, 이 페이지가 더 이상 그 소스를 로드하지 않으면 메인 탭을 닫는다
- 메인이 닫히면, 그 메인에서만 연결되어 그룹에 있던 한 홉 문서도 닫는다. 다른 남은 메인이나 사용자 추가 이유가 있으면 유지한다
- 열린 문서들에서 해당 `[[링크]]`가 모두 사라지면 그 연결 문서 탭을 닫는다
- 문서 파일이 삭제되면 그 탭을 닫는다
- 사용자가 그룹에 만든 신규 문서(아직 아무도 링크하지 않음)는 파일 삭제나 수동 닫기 전까지 유지한다

## 12. 외부 수정

문서 repo와 frontend clone을 모두 감시한다.

문서:

- 열린 파일, 미저장 없음 → 디스크 내용으로 reload
- 미저장 있음 → **외부 변경 가져오기 / 로컬 유지**를 한 번 묻는다. 가져오기는 디스크를 쓰고 로컬 버퍼를 버린다. 유지는 버퍼를 지키고, 이후 저장 시 디스크를 덮어쓴다
- 같은 파일을 이 앱이 방금 저장해서 온 이벤트는 무시한다

frontend:

- 로드 중인 소스 변경은 Vite HMR에 맡긴다. HMR 후에도 소스 집합이 바뀌면 CDP를 다시 본다
- 소스 삭제 시 §11

이 앱은 문서를 독점하지 않는다. 외부 에디터·AI가 같은 md를 고쳐도 위 규칙만 적용한다.

## 13. Git

**문서 repo (GitDocs)**  
status, commit(메시지 입력), pull, push. 인증 실패·충돌·upstream 에러는 패널에 이유를 보여 주고 끝낸다. 머지 에디터는 없다. 사용자가 외부에서 해결한 다음 다시 pull/push 한다.

**frontend (GitFrontend)**  
최초 clone, remote 검증, pull만. commit/push 없음.

## 14. 에러 처리

| 상황 | 동작 |
|---|---|
| Open인데 `settings.json` 없음 | 거절, New 안내 |
| clone 경로 ≠ `githubUrl` 저장소 | 저장 안 함, 두 URL 표시 |
| clone/네트워크/권한 실패 | 메시지, 경로 다시 입력 |
| `startCommand` 실패, origin 30초 타임아웃, 포트 충돌 | 로그 표시, 브라우저는 비움 |
| 서버가 나중에 죽음 | 브라우저에 끊김 표시, 문서 그룹은 유지 |
| 페이지는 열렸는데 프로젝트 소스 0개 | 사이드에 안내, 빈 그룹 |
| 일부만 소스맵 없음 | 그 파일만 건너뜀 |
| 메인 생성 거절 | `rejectedMains`에 기록 |
| 위키 대상 없음 | 깨진 링크, 클릭 시 생성 여부 |
| md 저장 실패 | 에디터에 에러, 탭은 유지 |
| GitHub 인증 없음 | 원격 git만 막고 나머지는 동작 |
| git 충돌 | 메시지, 머지 UI 없음 |

앱 프로세스 자체는 이 실패들로 종료하지 않는다.

## 15. 테스트

### 15.1 샘플 frontend

저장소 안 `fixtures/sample-frontend`에 Vite + React 앱을 둔다. 단위·통합·E2E의 기준이다.

| 경로 | 목적 |
|---|---|
| `/` | 페이지 + 공유 컴포넌트 |
| `/settings` | `/`와 다른 소스 집합 |
| `/lazy` | 동적 import로 소스 목록이 늘어남 |

텍스트 소스(tsx/css)와 바이너리(이미지)를 함께 두어, 메인은 텍스트에만 생기는지 본다. git 검증이 필요하면 테스트가 임시 remote를 붙인다. 워크스페이스는 테스트가 New로 임시 문서 repo를 만들고 `frontendPath`만 이 fixture를 가리키게 한다.

첫 스펙의 자동화는 이 fixture 한 스택만 대상으로 한다. 다른 프레임워크는 이 스펙 밖이다.

### 15.2 단위 테스트

- 경로 미러, 이름 충돌 시 `Home.tsx.md`
- CDP/소스맵 후보 필터 (`node_modules`, 바이너리, ignore)
- 위키 해석, 링크 삭제로 닫을 탭 계산
- `rejectedMains` add/remove와 생성 후보 제외
- `githubUrl` vs remote 정규화 비교
- `.config/.gitignore`가 로컬 파일을 무시하는지

### 15.3 통합 테스트

- New 스캐폴드 (`git init`, `.config/` 세 파일)
- 메인 일괄 생성/거절, 목록에서 생성·해제
- watcher: 외부 수정 reload, 미저장 확인, 삭제 시 탭 닫기
- 문서 git: 로컬 remote로 commit/pull/push
- 개발 서버 실패 시 로그와 빈 브라우저

창을 띄우지 않고 끝나는 로직은 여기 둔다. 실앱으로 페이지를 열고 사이드를 확인하는 것은 §15.4다.

### 15.4 E2E (Playwright + 실앱)

Playwright가 Electron으로 **my-app-note를 실제로 실행**한다. Computer Use(스크린샷만 보고 마우스 클릭)는 쓰지 않는다.

- `@playwright/test`의 Electron 런처로 앱 프로세스를 띄운다
- 테스트마다 임시 문서 워크스페이스를 쓴다
- `frontendPath`는 `fixtures/sample-frontend`의 복사본이다. git remote는 공유 `githubUrl`과 같게 맞춰 검증을 통과시킨다
- 서버는 테스트가 미리 켜 두지 않는다. 앱의 시작 버튼 → `startCommand` → origin 대기 흐름을 탄다
- CI는 headless, 로컬은 headed로 볼 수 있게 한다

반드시 통과해야 하는 시나리오:

1. New 워크스페이스 마법사 완료 후 `.config/` 세 파일이 생긴다
2. 서버 시작 후 `/`를 열면 메인 md 생성 확인이 뜨고, 승인 시 픽스처가 기대하는 텍스트 소스만큼 사이드 그룹이 채워진다. 이미지는 메인이 없다
3. 상단 탭에서 `/settings`로 가면 사이드 소스 집합이 `/`와 다르다
4. `/lazy`는 동적 import 이후 소스 목록이 늘어나고, 새 메인만 다시 묻는다
5. 위키 링크 클릭은 같은 사이드 그룹에 문서를 연다. 새 상단 탭을 만들지 않는다
6. 사이드 세로 탭 클릭은 해당 **카드**로 스크롤하고, 본문을 스크롤하면 활성 세로 탭이 따라간다
7. 메인 생성을 거절하면 `rejectedMains`에 들어가고, 목록에서 생성하면 파일이 생기며 그룹에 붙는다
8. 열린 md를 외부에서 고치면(미저장 없음) 패널이 그 내용으로 바뀐다. 파일을 지우면 탭이 닫힌다
9. 서버 시작이 실패하면 로그가 보이고 브라우저는 비어 있다

픽스처 경로별 기대 소스 목록은 테스트 픽스처 데이터로 고정한다. 다른 프레임워크 앱 E2E는 이 스펙 밖이다.

### 15.5 CI

CI: 단위 + 통합 + Playwright E2E.  
실 GitHub 네트워크 clone, 다른 OS 창 장식만 로컬에서 보면 된다.

## 16. 이후 단계 (이 스펙 밖)

- GitHub PR / 이슈 UI
- 문서 repo 생성 시 GitHub에 원격 저장소 만들기
- 인증을 OS 키체인으로 이동
- 다른 번들러/프레임워크 픽스처
- Computer Use 기반 UI 테스트
