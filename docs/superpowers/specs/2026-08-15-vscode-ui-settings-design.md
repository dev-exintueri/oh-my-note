# my-app-note VS Code 셸 · 설정 · 통합 안내

날짜: 2026-08-15  
상태: 설계 승인, 스펙 리뷰 대기  
이 문서는 `2026-08-15-my-app-note-design.md`의 **§6 UI와 탭 모델**과 타이틀바 New 마법사를 개정한다. 워크스페이스·git·CDP·문서 카드 규칙은 그대로다.

## 1. 목적

작업 화면을 VS Code Dark Modern 크롬으로 맞추고, 설정은 가운데 워크벤치를 교체하는 전용 화면으로 분리한다. New 마법사는 타이틀바에서 빼고 설정 화면으로 옮긴다. 타이틀바 검색과 `Cmd+P` / `Cmd+Shift+P`는 같은 **통합 안내**를 연다.

## 2. 비범위

- 커맨드 팔레트 prefix (`>`, `#`)
- 검색 인덱스, frontend 소스 본문 검색, 설정 키 검색
- 커맨드 팔레트에서 문서 카드 안 줄 위치로 스크롤·하이라이트
- 커맨드 기여점 API, 확장, 키바인딩 편집기
- 창 분할 비율을 넘는 레이아웃 엔진
- Windows/Linux 창 장식 픽셀 일치 (메뉴 위치만 OS 관례를 따른다)

## 3. 접근

기존 React 패널(브라우저, 문서 카드, 세로 탭, 레일 내용)을 유지하고 셸만 감싼다. 워크벤치 재작성은 하지 않는다.

| 단위 | 하는 일 | 의존 |
|---|---|---|
| WorkbenchShell | 커스텀 타이틀바, 액티비티 바, 사이드바, 상태 바, 테마 클래스 | Theme, Menu 이벤트 |
| SettingsView | 웰컴/생성/편집 폼, 테마 | config I/O, workspace:new/open, app prefs |
| QuickGuide | 통합 안내 오버레이, 랭킹, 실행 | docs tree/search, recents, commands |
| Theme | `dark` / `light` 적용, system 해석 | userData, `settings.local.json` |
| AppMenu | 네이티브 메뉴와 단축키 | Main process |
| Recents | 최근 문서·페이지 path 20개 | `settings.local.json` `ui.recents` |

## 4. 셸

macOS 네이티브 메뉴바는 유지한다. 창은 `titleBarStyle: hiddenInset`로 신호등 버튼을 남긴다.

```text
[ ● ● ● ]  [ ▶ Start ]  [ 통합 안내 검색 상자........ ]  [ ⚙ ]
+--+---------------------------+--+--+
|F | 브라우저 | 문서 카드      |H |
|G |          |                |A |
|R |          |                |L |
|L |          |                |  |
+--+---------------------------+--+--+
| main  | docs  | server: on | /home |
```

- **타이틀바:** Start/Stop, 가운데 검색 상자(누르면 통합 안내), 오른쪽 톱니바퀴. New/Open 버튼 없음.
- **액티비티 바(왼쪽):** Files, Git, Rejected, Logs. 아이콘+툴팁. 같은 아이콘을 다시 누르면 사이드바를 접는다. 기존 `data-testid` (`rail-files` 등)를 유지한다.
- **사이드바:** 지금 `WorkspaceRail` 패널과 같다. 액티비티 바 오른쪽에 붙는다.
- **가운데:** 페이지 탭 아래, 브라우저 + 문서 카드 + 세로 문서 탭. 설정 모드면 이 세 칸만 `SettingsView`로 바뀐다.
- **페이지 탭:** 설정이 열려 있어도 보인다. 탭을 누르면 설정을 닫고 그 페이지를 활성화한다. 워크스페이스가 없으면 페이지 탭은 없다.
- **상태 바:** 문서 repo 폴더 이름, 문서 git 브랜치(없으면 `no git`), 서버 `on`/`off`, 활성 페이지 path.

워크스페이스가 없으면 가운데는 설정/웰컴이다. Start는 비활성이다.

## 5. 메뉴와 단축키

macOS 앱 메뉴:

| 메뉴 | 항목 | 단축키 |
|---|---|---|
| my-app-note | Settings… | `Cmd+,` |
| File | New Workspace | |
| File | Open Workspace | `Cmd+O` |
| View | Command Palette | `Cmd+Shift+P` |
| View | Go to File | `Cmd+P` |
| View | Appearance → Dark Modern / Light+ / System | |

`Cmd+P`와 `Cmd+Shift+P`는 같은 통합 안내를 연다. Windows/Linux는 Settings를 File 아래로 둔다. 표준 Edit(Undo/Redo/Cut/Copy/Paste)와 Window(Minimize/Zoom)는 Electron 기본을 쓴다.

## 6. 설정 화면

가운데만 교체한다. 타이틀바·액티비티 바·상태 바는 유지한다.

**연다:** 톱니바퀴, 앱 메뉴 Settings, `Cmd+,`, 통합 안내 “Settings”, 워크스페이스 없는 첫 화면.  
**닫는다:** Back, Escape, 페이지 탭 클릭, 통합 안내 “Back to Workbench”. 워크스페이스가 없으면 닫지 않는다.

### 6.1 모드

| 모드 | 언제 | 제출 |
|---|---|---|
| welcome | 워크스페이스 없음, 폴더 아직 안 고름 | New Workspace / Open Workspace 버튼(`welcome-new`, `welcome-open`). File 메뉴와 동일 |
| create | New로 **문서 repo가 될 빈 폴더**를 고른 뒤 | Create. 지금 `workspace:new`와 같다 |
| edit | 워크스페이스가 열려 있음 | 필드 blur 시 저장. Create 버튼 없음 |

이미 워크스페이스가 열린 채 New/Open을 하면 기존 스펙대로 **현재 창을 교체**한다. New는 빈 폴더를 고른 다음 create 모드 설정 화면으로 간다.

타이틀바 인라인 마법사는 제거한다. E2E는 설정 폼의 같은 필드 `data-testid`를 쓴다: `wizard-github`, `wizard-start`, `wizard-origin`, `wizard-frontend`, `wizard-submit`. 설정 루트는 `data-testid="settings-view"`. 톱니바퀴는 `data-testid="title-settings"`.

### 6.2 필드

**공유** (`settings.json`):

- `githubUrl`
- `startCommand`
- `origin`
- `ignore` — 한 줄에 glob 하나. 빈 줄은 버린다.

**이 기기** (`settings.local.json`):

- `frontendPath` — 텍스트 + 폴더 고르기
- `githubToken` — `type="password"`. 로그에 쓰지 않는다.

**테마** (아래 §8): Dark Modern / Light+ / System.

`githubUrl` / `frontendPath` 검증과 clone 확인은 기존 스펙 §4.3과 같다. 검증 실패면 그 두 값은 쓰지 않고 필드 아래에 이유를 보여 준다. 다른 필드는 저장한다.

## 7. 통합 안내

타이틀바 검색 상자, `Cmd+P`, `Cmd+Shift+P`가 같은 오버레이를 연다. prefix 없이 한 목록이다. 루트는 `data-testid="quick-guide"`.

### 7.1 행 종류

| 뱃지 | 출처 | 고르면 |
|---|---|---|
| Page | 최근 페이지 path | 활성 탭 path를 그 값으로 바꾸고 설정을 닫는다 |
| Recent | 최근 문서 relPath | 현재 페이지 그룹에 카드로 연다 |
| File | 문서 repo `.md` 이름/경로 | 현재 페이지 그룹에 카드로 연다 |
| Text | 그 `.md` 본문 부분 문자열 | 그 문서를 카드로 연다. 줄 점프는 하지 않는다 |
| Command | §7.4 | 그 명령을 실행한다 |

워크스페이스가 없으면 File / Text / Recent / Page는 비어 있고 Command만 보인다.

### 7.2 본문 검색

문서 repo의 `.md`만 본다. `.git/**`, `.config/**`는 제외한다. 대소문자를 무시하는 부분 문자열이다. 인덱스는 없다. 읽기 실패한 파일은 건너뛴다. 파일당 첫 일치 줄 하나만 쓰고, snippet은 그 줄을 80자로 자른다.

### 7.3 랭킹

빈 입력: `ui.recents.pages` (최신 위) → `ui.recents.docs` → 명령(Settings, Start 또는 Stop, Show Files/Git/Rejected/Logs).

입력이 있을 때 점수(높을수록 위):

| 조건 | 점수 |
|---|---|
| 파일 basename 정확 일치 | 100 |
| 파일 basename 접두 | 80 |
| 파일 경로에 포함 | 60 |
| 페이지 path에 포함 | 70 |
| 명령 이름 접두 | 55 |
| 명령 이름에 포함 | 40 |
| 본문 일치 | 30 |

같은 문서가 File과 Recent로 겹치면 File 한 줄만 남긴다. Text 줄은 File과 같이 둘 수 있다. 최대 50줄.

### 7.4 명령

- New Workspace
- Open Workspace
- Settings
- Back to Workbench — 워크스페이스가 있고 설정이 열려 있을 때만
- Start Server / Stop Server — 워크스페이스가 있을 때만. 상태에 맞는 하나만
- Show Files / Show Git / Show Rejected / Show Logs
- Toggle Sidebar
- Theme: Dark Modern / Theme: Light+ / Theme: System

### 7.5 최근 항목

`settings.local.json`:

```json
{
  "ui": {
    "theme": "dark",
    "recents": {
      "docs": ["src/pages/Home.md"],
      "pages": ["/home"]
    }
  }
}
```

문서를 카드로 열면 `docs` 앞에 넣고, 주소창이 path를 확정하면 `pages` 앞에 넣는다. 각 배열은 중복 없이 최대 20개. 워크스페이스가 없으면 최근 목록은 없다.

## 8. 테마

값: `dark` | `light` | `system`. 기본은 `dark` (Dark Modern).

저장: 앱 `userData/preferences.json`의 `theme`. 워크스페이스가 있으면 `settings.local.json`의 `ui.theme`에도 같은 값을 쓴다. 둘 다 있으면 userData가 이긴다. 설정 화면과 View → Appearance와 통합 안내 테마 명령은 같은 값을 바꾼다.

적용: `document.documentElement.dataset.theme`를 `dark` 또는 `light`로 둔다. `system`은 `prefers-color-scheme`을 따른다.

토큰은 VS Code Dark Modern / Light+를 그대로 쓴다.

| 토큰 | dark | light |
|---|---|---|
| `--bg` | `#1f1f1f` | `#ffffff` |
| `--sidebar` | `#181818` | `#f3f3f3` |
| `--activity` | `#181818` | `#2c2c2c` |
| `--titlebar` | `#181818` | `#dddddd` |
| `--statusbar` | `#007acc` | `#007acc` |
| `--fg` | `#cccccc` | `#3b3b3b` |
| `--fg-dim` | `#9d9d9d` | `#616161` |
| `--border` | `#2b2b2b` | `#e5e5e5` |
| `--input` | `#313131` | `#ffffff` |
| `--accent` | `#0078d4` | `#005fb8` |
| `--list-active` | `#04395e` | `#e8e8e8` |
| `--error` | `#f14c4c` | `#e51400` |
| `--link` | `#3794ff` | `#0b57d0` |

라이트 모드 액티비티 바 아이콘은 밝은 전경색을 쓴다. 폰트는 `-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`. 에디터(CodeMirror)는 셸 토큰을 따른다.

## 9. 데이터와 IPC

기존 `workspace:new` / `workspace:open` / `workspace:state`는 유지한다. New는 폴더를 고른 뒤 렌더러가 설정 폼 값을 넘겨 호출한다.

추가:

| 채널 | 방향 | 내용 |
|---|---|---|
| `settings:get` | invoke | 공유+로컬+테마. 워크스페이스 없으면 테마만 |
| `settings:save` | invoke | 공유/로컬 부분 저장. 검증 실패는 `{ ok: false, error }` |
| `prefs:get` / `prefs:set` | invoke | userData 테마 |
| `docs:search` | invoke | `{ query }` → `{ relPath, line, snippet }[]` |
| `recents:list` / `recents:add` | invoke | `{ kind: "doc" \| "page", value }` |
| `menu:command` | main → renderer | `new` / `open` / `settings` / `guide` / `theme` |

`LocalSettings.ui`는 `{ theme?: "dark" \| "light" \| "system", recents?: { docs: string[], pages: string[] } }`로 읽는다. 모르는 키는 유지한다.

## 10. 에러

기존 스펙 §14에 더한다.

| 상황 | 동작 |
|---|---|
| 설정 필드 검증 실패 | 인라인 에러, 해당 값 미저장 |
| 테마 파일 쓰기 실패 | 이전 테마 유지, 상태 바에 이유 |
| md 검색 읽기 실패 | 그 파일만 건너뜀 |
| New/Open 대화상자 취소 | 아무 것도 안 함 |
| 워크스페이스 없이 Start | 버튼 비활성, 명령 숨김 |
| 워크스페이스 없이 안내에서 파일 선택 | 그런 행이 없음 |

앱은 이 실패로 종료하지 않는다.

## 11. 테스트

단위:

- `rankGuideItems` — 빈 입력은 최근→명령, 입력 시 §7.3 점수, File/Recent 중복 제거, 50개 제한
- `ui.recents` — 앞에 삽입, 중복 제거, 20개 제한
- `resolveTheme` — `system` + light/dark OS
- `parseLocalSettings`가 `ui.theme` / `ui.recents`를 읽고 모르는 키를 유지

통합:

- 설정 edit blur가 `settings.json` / `settings.local.json`을 갱신
- create 모드가 기존 New와 같이 `.config/` 세 파일을 만듦
- `docs:search`가 `.git` / `.config`를 빼고 md만 반환

E2E (기존 시나리오 1–9는 유지, 마법사만 설정 화면으로 이동):

1. 웰컴에서 New → 폴더 → 설정 폼 → Create → `.config/` 세 파일
2. 톱니바퀴 또는 `Cmd+,`로 `settings-view`가 가운데에 열림
3. 테마를 Light+로 바꾸면 `html[data-theme="light"]`
4. `Cmd+P`로 안내가 열리고, 문서 이름을 고르면 카드가 추가됨
5. 본문 일부로 검색하면 Text 행이 보임

## 12. 기존 스펙과의 관계

| 원래 | 이 스펙 |
|---|---|
| 타이틀바 New/Open + 인라인 마법사 | File 메뉴 + 설정 화면 |
| 오른쪽 아이콘 레일 | 왼쪽 액티비티 바 + 사이드바 |
| 시스템 기본 스타일 | Dark Modern 기본, 설정에서 변경 |
| 설정 UI 없음 | 가운데 설정 뷰 |
| (없음) | 통합 안내 |

페이지 탭 = 브라우저+문서 묶음, 카드 스택, 세로 탭 동기화, git/거절/로그 패널 내용은 바꾸지 않는다.
