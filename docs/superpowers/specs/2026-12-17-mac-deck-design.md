# Mac Deck — 대시보드에서 Mac 을 조작하는 스트림덱형 탭

작성일: 2026-12-17

## 의도

대시보드(가로 고정 Android 태블릿, React Native 앱)를 개발·업무 중 Mac 의 보조 컨트롤 패널로 쓴다.
NOTION::SYNC 영역에 `DECK` 탭을 추가하고, 버튼 8개를 누르면 같은 Wi-Fi 의 Mac 에서
앱 실행(이미 실행 중이면 그 창을 앞으로), 단축키 전송, 사이트 열기가 일어난다.
버튼 구성은 Mac 쪽 에이전트의 설정 화면에서 정하고, 대시보드는 그 구성을 받아 그리기만 한다.

## 목표

- 버튼 하나를 누르면 1초 안에 Mac 에서 해당 동작이 일어난다.
- 버튼 종류 세 가지:
  - **앱**: 꺼져 있으면 실행, 켜져 있으면 앞으로 가져오기.
  - **단축키**: 키 조합을 보낸다. 대상 앱을 지정하면 그 앱을 먼저 앞으로 가져온 뒤 보내고,
    지정하지 않으면 그 순간 앞에 있는 앱에 보낸다.
  - **사이트**: 기본 브라우저로 URL 을 연다.
- 앱 버튼에는 실행 중 여부(LIVE 표시)와 실제 앱 아이콘이 보인다.
- 구성은 Mac 의 브라우저 설정 페이지에서 편집하고, 저장하면 대시보드에 자동 반영된다(앱 재빌드 없음).
- Mac 에 로그인하면 에이전트가 자동으로 뜬다.

## 비목표

- 같은 Wi-Fi 밖(외부망)에서의 동작. 같은 Wi-Fi 에서만 동작하는 것이 사용자 요구다.
- Windows/Linux 에이전트, 여러 대의 Mac.
- 8개를 넘는 버튼, 페이지 전환, 매크로(여러 동작 연쇄).
- 대시보드에서 버튼 구성을 편집하는 기능.
- Bonjour 자동 검색, HTTPS.

## 반(反)목표 — 동작하더라도 실패로 보는 것

- 네트워크에서 받은 문자열을 셸 명령으로 실행하는 것. 에이전트는 **설정에 저장된 버튼을 id 로만** 실행한다.
  요청 본문에 명령/경로/URL 을 받지 않는다.
- 사설망 밖에서 에이전트에 접근할 수 있는 것, 혹은 LAN 의 다른 기기가 설정을 바꿀 수 있는 것.
- 버튼을 눌렀는데 실패해도 대시보드에 아무 표시가 없는 것.

## 제약

- Mac: macOS, Node 22 (현재 nvm 으로 설치: `/Users/ohs/.nvm/versions/node/v22.22.2/bin/node`).
- 단축키 전송은 macOS 손쉬운 사용(Accessibility) 권한과, System Events 에 대한 자동화(Automation) 권한이 필요하다.
  권한은 실행 주체인 `node` 바이너리에 부여되므로, nvm 으로 Node 버전을 바꾸면 권한을 다시 줘야 한다 → 설정 페이지에 권한 상태를 보여준다.
- 대시보드: Android 릴리스 빌드는 현재 cleartext HTTP 가 막혀 있다
  (`AndroidManifest.xml` 의 `usesCleartextTraffic="${usesCleartextTraffic}"`, RN 기본값은 release=false).
  LAN HTTP 를 쓰려면 릴리스에서도 허용해야 한다. iOS 는 `NSAllowsLocalNetworking` 과
  `NSLocalNetworkUsageDescription` 이 필요하다(주 대상은 Android, iOS 는 빌드가 깨지지 않을 정도로만).
- NOTION 보드는 카드 롱프레스 드래그와 세로 스크롤을 쓴다 → NOTION 탭은
  `capturesHorizontalGestures: true` 로 두고 탭 바로만 전환한다(보드 드래그와 페이저 스와이프 충돌 방지).

## 접근 방식

| 방식 | 장단점 | 결정 |
|---|---|---|
| **A. Node 에이전트 + 브라우저 설정 페이지** | 이 프로젝트와 같은 언어, 가장 빠름, 의존성 거의 없음. 권한이 `node` 에 묶이고 메뉴 막대 아이콘 없음 | **채택** (사용자 선택) |
| B. Swift 메뉴 막대 앱 | 권한·자동 실행이 깔끔. Xcode 프로젝트 별도 관리, 작업량 2~3배 | 제외 |
| C. Electron 앱 | JS 로 앱 형태. 150MB+ 로 과함 | 제외 |

공통 결정(사용자 확인): 대시보드에 Mac IP 를 한 번 입력, 처음 연결 시 4자리 코드로 짝맺기.

## 설계

### 1. Mac 에이전트 (`mac-agent/`, 저장소 루트)

- 독립 Node 패키지(`mac-agent/package.json`), 외부 의존성 없이 Node 내장 `http` 만 사용. 빌드 단계 없는 JS(ESM).
- 루트 앱의 tsconfig / eslint / jest / metro 가 이 폴더를 건드리지 않게 제외한다.
- 저장 위치: `~/Library/Application Support/OhsDeck/config.json`
  — 버튼 8칸, 짝맺은 기기 목록(토큰은 해시로 저장), 포트.
- 포트 기본값 `7337`, `0.0.0.0` 에 바인딩.

**접근 규칙**
- 모든 요청: 원격 주소가 loopback 또는 사설 대역(10/8, 172.16/12, 192.168/16, 169.254/16)이 아니면 거부.
- 설정 페이지와 설정 API(`/settings/*`): **loopback 에서만** 허용. 즉 Mac 본인만 설정 가능.
- 덱 API(`/api/*`): `Authorization: Bearer <token>` 필수, `/api/pair` 만 예외.

**짝맺기**
- 설정 페이지에 `IP:포트` 와 4자리 코드를 표시. 코드는 5분마다, 그리고 사용될 때마다 새로 만든다.
- `POST /api/pair { code, deviceName }` → 성공 시 `{ token }`(랜덤 32바이트).
- 틀린 코드 5회 → 코드를 즉시 교체하고 1분간 짝맺기 거부.
- 설정 페이지에서 짝맺은 기기 목록을 보고 해제할 수 있다.

**덱 API**
- `GET /api/deck` → `{ version, buttons: [{ slot, id, type, label, keysLabel?, hasIcon }] }`
  (8칸 고정, 빈 칸은 `type: "empty"`). `version` 은 저장할 때마다 바뀐다.
- `GET /api/status` → `{ version, running: [버튼 id...], accessibility: boolean }`
  — 대시보드가 주기적으로 부르며, `version` 이 바뀌었으면 `/api/deck` 을 다시 받는다.
- `POST /api/buttons/:id/run` → `{ ok: true }` 또는 `{ ok: false, error: "사람이 읽을 메시지" }`.
- `GET /api/icons/:id.png` → 앱 아이콘 PNG(128px).

**동작 실행**
- 앱: `open -b <bundleId>` (실행과 앞으로 가져오기를 한 번에).
- 사이트: `open <url>`. 저장 시 `http://`, `https://` 만 허용.
- 단축키: 대상 앱이 있으면 `open -b` 후 그 앱이 앞에 올 때까지 최대 1.5초 대기, 그다음
  `osascript` 로 System Events 키 입력(`keystroke`/`key code` + 수정자). 권한이 없으면 `ok:false` 와 안내 메시지.
- 프로세스 실행은 항상 `execFile` 인자 배열로 한다(셸 문자열 조합 금지).
- 실행 중 판정: JXA(`osascript -l JavaScript`)로 `NSWorkspace.runningApplications` 의 bundleId 목록을 얻는다
  (추가 권한 불필요). 2초 캐시.
- 앱 아이콘: JXA 로 `NSWorkspace.iconForFile` 을 불러 128px PNG 로 저장, 캐시 폴더에 둔다
  (최근 앱은 `.icns` 없이 Assets.car / `.icon` 만 있는 경우가 있어 `sips` 변환은 쓰지 않는다). *(빌더 검토 후 결정)*

**설정 페이지** (`http://localhost:7337/`, 정적 HTML + 바닐라 JS 한 장)
- 상단: 접속 주소(`IP:포트`), 짝맺기 코드, 짝맺은 기기 목록(해제 버튼), 손쉬운 사용·자동화 권한 상태
  (없으면 시스템 설정을 여는 안내).
- 8칸 그리드(대시보드와 같은 2행×4열 배치). 칸마다:
  - 종류 선택(비움 / 앱 / 단축키 / 사이트), 라벨.
  - 앱: `/Applications`, `/System/Applications`, `~/Applications` 의 `.app` 목록에서 검색해 선택(아이콘 표시).
  - 단축키: "녹화" 버튼을 누르고 키를 누르면 기록. 브라우저가 가로채는 조합(⌘W, ⌘Q, ⌘Tab 등)을 위해
    수정자 체크박스 + 키 선택으로 직접 입력하는 방법도 둔다. 대상 앱(선택) 지정.
  - 사이트: URL 입력.
  - "지금 실행" 테스트 버튼.
- 저장 버튼 → config 저장, `version` 갱신.

**자동 실행**
- `mac-agent` 에 `npm run install-agent` / `uninstall-agent` 스크립트:
  `~/Library/LaunchAgents/com.ohs.deck-agent.plist` 생성·`launchctl` 로드. `node` 는 절대 경로로 기록.
  로그는 `~/Library/Logs/OhsDeck/`.
- 설치 후 설정 페이지를 브라우저로 연다.
- 설치 안내에 macOS 방화벽이 켜져 있으면 `node` 의 수신 연결을 허용해야 한다는 점을 적는다.

### 2. 대시보드 앱

**배치** — `DashboardScreen.tsx` 의 `notionArea` 를 `SwipeTabsPanel` 로 바꾼다:
- `NOTION`: 기존 `<NotionWidget />`, `capturesHorizontalGestures: true`.
- `DECK`: `<DeckWidget />`, `lazy: true`, Badge 로 연결 상태 점(연결됨 초록 / 오프라인 빨강 / 미설정 없음).

**`src/api/deckApi.ts`** — `createApiClient(\`http://${host}\`)` 기반, 타임아웃 3초, 위 API 함수.

**`src/store/useDeckStore.ts`** (Zustand)
- 상태: `host`, `token`(AsyncStorage 저장), `deck`, `running`, `accessibility`,
  `conn: 'unpaired' | 'connecting' | 'online' | 'offline'`.
- `pair(host, code)`, `refresh()`, `run(id)`, `unpair()`.
- 폴링: **스토어가** 짝맺은 상태이고 앱이 포그라운드일 때 3초마다 `/api/status`(탭이 열렸는지와 무관 —
  탭 Badge 가 처음부터 연결 상태를 보여줄 수 있도록). 앱 시작 시 저장된 host/token 을 읽어 시작. *(빌더 검토 후 결정)*
  401 이면 토큰 삭제 → `unpaired`.

**`src/components/DeckWidget.tsx`** — `GlowBox` 제목 `◈ DECK::CTRL`, 기존 HUD 톤(초록 모노, D2Coding).
```
┌◈ DECK::CTRL ─────────────── 192.168.0.12 ● ┐
│ [▣ CODE ●] [▣ SLACK  ] [⌘⇧T TERM ] [↗ GH   ] │
│ [▣ CHROME●] [▣ NOTION ] [  — —   ] [↗ JIRA ] │
└──────────────────────────────────────────────┘
```
- 미설정: IP:포트 입력 + 4자리 코드 입력(숫자 키패드) + "CONNECT".
- 연결됨: 2×4 그리드. 앱=아이콘+라벨+LIVE 점, 단축키=키 조합 텍스트+라벨, 사이트=↗+라벨, 빈 칸=흐린 테두리.
  누르면 즉시 눌림 효과 → 성공 시 짧게 초록 반짝, 실패 시 빨강 + 오류 메시지 한 줄(2~3초).
- 오프라인: 버튼 흐리게 + `OFFLINE · RETRY`. 토큰은 유지(Mac IP 가 바뀌면 주소만 다시 입력).
- 제목 줄의 주소를 길게 누르면 연결 해제/주소 변경 메뉴.
- 단축키 버튼이 있고 `accessibility=false` 면 그 버튼들에 경고 표시.

**플랫폼 설정**
- Android: 릴리스에서도 cleartext 허용(`usesCleartextTraffic` 플레이스홀더를 true 로).
- iOS: Info.plist 에 `NSAllowsLocalNetworking` 은 이미 있음 → `NSLocalNetworkUsageDescription` 만 추가.

## 빌더 재량

- 에이전트 내부 모듈 구조, 테스트 러너(Node 내장 `node:test` 권장), 설정 페이지의 세부 스타일.
- 아이콘 캐시 무효화 방식, 키 코드 매핑 표, 폴링 간격 미세 조정.
- 대시보드 버튼의 정확한 애니메이션(기존 컴포넌트 재사용 권장).
