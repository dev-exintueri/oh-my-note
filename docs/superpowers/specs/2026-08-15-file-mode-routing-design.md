# my-app-note 파일 모드 라우팅

날짜: 2026-08-15  
상태: 설계 승인, 스펙 리뷰 대기  
이 문서는 `2026-08-15-my-app-note-design.md`의 **§4.1 필수 필드**, **§8 페이지 → 소스 → 문서**, DevServer가 기본이라는 전제와, `2026-08-15-vscode-ui-settings-design.md`의 Files 레일·통합 안내·Start 활성 조건을 개정한다. 경로 미러, 메인 생성, 위키, 카드, CDP 필터는 그대로다.

파일 모드가 기본이다. 서버 실행은 보조다. 문서는 frontend 파일에서 시작한다.

## 1. 목적

기획자·마크업 기준으로 frontend 파일을 서버 없이 열고, 그 파일에 대응하는 메인 md를 붙인다. SPA를 돌릴 때는 지금처럼 Start → `origin + path` → CDP를 쓴다.

주소창·Frontend 트리·통합 안내는 같은 경로 문자열을 `page:setPath`로 넘긴다. Main이 한 곳에서 파일/HTTP를 가른다.

## 2. 비범위

- Frontend / Docs 멀티루트 탐색기
- 파일 탭과 페이지 탭을 다른 종류로 분리
- 소스 전용 미리보기 패널 (WebContentsView를 그대로 씀)
- 디렉터리 목록 페이지, `index.htm` 자동 선택
- frontend 본문 검색 (통합 안내는 파일 이름/경로만)
- `frontendPath` 밖 `file://`, 임의 http(s) URL
- `githubUrl` / `frontendPath` 필수 해제, frontend git 검증 변경

## 3. 경로 해석

순수 함수 `resolvePageTarget(input)`:

```ts
type PageTarget =
  | { kind: "file"; url: string; sourceRel: string }
  | { kind: "http"; url: string }
  | { kind: "none"; reason: "outside-root" | "no-target" };

type ResolveInput = {
  frontendRoot: string; // 비면 파일 모드 불가
  path: string;         // 주소창 값
  origin: string;       // 비면 HTTP 불가
};
```

규칙 (위에서 아래로, 먼저 맞은 것):

1. `path`가 `file://`이면 로컬 절대 경로로 바꾼다. `frontendRoot` 안이 아니면 `outside-root`.
2. 그 외는 leading `/`를 떼고 POSIX 상대 경로로 본다. `..` 또는 절대 경로로 `frontendRoot` 밖이면 `outside-root`.
3. `frontendRoot`가 있고, 그 아래 경로가 **파일**이면 `file`. `url`은 `pathToFileURL(abs)`. `sourceRel`은 frontend 루트 기준 POSIX 상대 경로.
4. 그 경로가 **디렉터리**이고 `index.html`이 파일이면 그 `index.html`을 3과 같이 본다. `index.htm`은 쓰지 않는다.
5. 파일이 아니고 `origin`이 비어 있지 않으면 `http`: 기존 `joinOriginPath(origin, normalizePagePath(path))`.
6. 아니면 `no-target`.

서버가 켜져 있어도 3·4가 이긴다. 해석은 `page:setPath` / 첫 로드마다 다시 한다.

주소창에 보이는 값은 항상 슬래시로 시작하는 상대 경로다 (`/index.html`, `/src/pages/Home.tsx`, `/home`). `file://` 절대 경로를 넣으면 루트 안일 때 이 형식으로 정규화해 탭·recent에 저장한다.

## 4. 로드와 소스

`PageSessionManager.load`는 `resolvePageTarget` 결과를 쓴다.

- `file`: `webContents.loadURL(url)`. 새 뷰어를 만들지 않는다. HTML/HTM은 브라우저가 렌더하고, 그 외는 원문(또는 브라우저 기본 동작, 이미지 등)이다.
- `http`: 지금과 같다.
- `none` / `outside-root`: 로드하지 않는다. 브라우저를 비우고 `events:page-error`를 보낸다. 셸은 `data-testid="page-error"`에 이유를 보여 준다.

CDP는 `frontendRoot`가 있으면 지금처럼 붙인다. 로드 소스:

1. `kind === "file"`이면 `sourceRel`을 **항상** 맨 앞에 넣는다. `isProjectSource`와 무관하다. 이미지에 메인 md를 만들 수 있다.
2. CDP가 모은 프로젝트 소스를 뒤에 합친다. 중복은 제거한다. CDP 필터(`node_modules`, 바이너리, `ignore`, `.map`)는 기존과 같다.

`.tsx`처럼 CDP가 비어도 연 파일 하나는 남는다. HTML이 상대 스크립트를 불러오면 소스가 늘어날 수 있다.

메인 md, 일괄 생성 확인, `rejectedMains`, 한 홉 위키, 카드 닫기는 기존 §9–§11과 같다. 서버 탭과 파일 탭을 나누지 않는다.

## 5. 설정

공유 `settings.json`:

- `githubUrl` — 필수. 비면 지금처럼 공유 저장 실패.
- `startCommand` — 선택. 빈 문자열 허용. 비우면 그 값으로 저장한다 (이전 값을 유지하지 않음).
- `origin` — 선택. 빈 문자열 허용. 저장 규칙은 `startCommand`와 같다.
- `ignore` — 그대로.

`parseSharedSettings`는 `startCommand`/`origin`이 없거나 빈 문자열이면 `""`로 읽는다. New 기본값도 `""`다.

로컬 `frontendPath`와 clone 검증은 그대로다.

Start 버튼·Start 명령은 `hasWorkspace && startCommand !== "" && origin !== ""`일 때만 활성이다. 서버는 보조다.

## 6. UI

### 6.1 Files 레일

문서 목록 위에 **Frontend** 섹션 (`data-testid="frontend-tree"`). 문서 목록은 `data-testid="docs-tree"`.

Frontend 목록: `frontendPath` 아래 상대 POSIX 경로. 제외는 `node_modules`, `.git`, 바이너리, `.map`, `ignore` glob. 포함은 기존 `isProjectSource` 텍스트 확장자(`.html` 포함).

클릭하면 `/${relPath}`로 `setPath`한다. 문서 항목 클릭은 지금처럼 현재 그룹에 md 카드를 연다.

`frontendPath`가 비면 Frontend 섹션은 비어 있고, 파일 모드는 없다.

### 6.2 통합 안내

`GuideInput`에 `sources: string[]`(frontend 트리와 같은 목록)를 더한다.

| 뱃지 | 출처 | 고르면 |
|---|---|---|
| Source | frontend 파일 이름/경로 | 활성 탭 path를 `/${relPath}`로 바꾸고 설정을 닫는다 |

빈 입력에는 Source를 넣지 않는다 (recent pages에 이미 연 경로가 있을 수 있음).

입력이 있을 때 Source 점수는 문서 File과 같다 (basename 정확 100, 접두 80, 경로 포함 60). 같은 경로가 recent Page와 겹치면 Source 한 줄만 남긴다. 최대 50줄.

문서 File / Text / Command 규칙은 그대로다. frontend 본문은 검색하지 않는다.

### 6.3 주소창 · 상태

주소창은 §3 경로를 받는다. 상태 바 path도 그 값이다. 파일/서버 모드 배지는 두지 않는다.

## 7. IPC

기존 `page:setPath`가 해석·로드를 수행한다. 추가:

| 채널 | 방향 | 내용 |
|---|---|---|
| `frontend:tree` | invoke | frontend 상대 경로 `string[]`. `frontendPath` 없거나 읽기 실패면 `[]` |
| `events:page-error` | main → renderer | `{ pageId, reason: "outside-root" \| "no-target" \| "load-failed" }` |

`events:sources`는 그대로다. 파일 모드 첫 소스는 연 파일이다.

## 8. 에러

기존 스펙 §14에 더한다.

| 상황 | 동작 |
|---|---|
| `outside-root` | 로드 안 함, `events:page-error`, 브라우저 비움 |
| `no-target` (파일 아님 + origin 없음) | 위와 같음 |
| 파일 아님 + origin 있음 | HTTP 로드. 서버 꺼져 있으면 지금처럼 실패 |
| 디렉터리인데 `index.html` 없음 | 파일이 아닌 것으로 봄 |
| `file://` 또는 HTTP 로드 실패 | `load-failed`, 이미 모인 소스가 있으면 문서는 유지 |
| `frontendPath` 없음 | 파일 모드·Frontend 트리 없음 |
| Start인데 command/origin 비어 있음 | 버튼·명령 비활성 |
| 서버가 나중에 죽음 | 지금과 같음. 이미 연 파일 탭은 유지 |
| `frontend:tree` 읽기 실패 | `[]` |

앱은 이 실패로 종료하지 않는다.

## 9. 테스트

단위:

- `resolvePageTarget` — 파일 → `file` + `sourceRel`; 디렉터리+`index.html` → 그 파일; `index.html` 없는 디렉터리 → origin 있으면 `http`, 없으면 `no-target`; `..` / 루트 밖 `file://` → `outside-root`; 파일 아님+origin → `http`; 둘 다 없음 → `no-target`
- `parseSharedSettings` / `mergeSharedSettingsPatch` — 빈 `startCommand`/`origin` 저장, `githubUrl` 빈 값은 거절
- `startEnabled` — command·origin이 하나라도 비면 false
- `rankGuideItems` — 입력 시 Source 점수, Page와 중복 제거, 빈 입력에 Source 없음

통합:

- `page:setPath`가 실제 파일을 `file://`로 열고 그 파일을 소스 앞에 넣는지
- 가짜 경로+origin은 HTTP URL인지
- `frontend:tree`가 `node_modules` / `.git` / 바이너리 / `ignore`를 빼는지

E2E (서버를 켜지 않는 1–4, 기존 Start 시나리오는 5):

1. 픽스처 `index.html`을 주소창 또는 Frontend 트리에서 열면 브라우저에 그 파일이 보이고, 메인 md 생성 확인이 뜬다. 승인 시 미러 md가 생긴다.
2. `.tsx`를 열면 원문이 보이고, 그 파일용 md 확인이 뜬다.
3. 없는 경로(`/home`)는 origin이 비어 있으면 브라우저가 비고 이유가 보인다.
4. 통합 안내에서 frontend 파일 이름(Source)을 고르면 같은 파일 탭이 열린다.
5. 기존 서버 시나리오(Start → `/` → CDP 소스)는 그대로 통과한다. 이 테스트만 서버를 켠다.

## 10. 기존 스펙과의 관계

| 원래 | 이 스펙 |
|---|---|
| 페이지를 열려면 서버가 필요 | 파일이면 `file://`이 기본, 서버는 보조 |
| `startCommand` / `origin` 필수 | 둘 다 선택. Start만 둘을 요구 |
| 주소창 = 페이지 라우트 | 주소창 = frontend 상대 경로. 파일이면 파일, 아니면 origin |
| 로드 소스는 CDP만 | 파일 모드 연 파일을 항상 앞에 넣고 CDP를 합침 |
| Files 레일 = 문서 md | 위에 Frontend 섹션 |
| 통합 안내 File = 문서 md | Source(frontend 파일) 행 추가 |
| Start = 워크스페이스만 있으면 활성 | command와 origin이 있을 때만 |

페이지 탭 = 브라우저+문서 묶음, 카드 스택, 경로 미러, 위키, git/거절/로그는 바꾸지 않는다.
