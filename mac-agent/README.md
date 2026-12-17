# Mac Deck 에이전트

같은 Wi-Fi 의 대시보드 태블릿(DECK 탭)에서 이 Mac 의 프로그램 실행, 단축키, 사이트 열기를 조작하는 에이전트입니다. 외부 의존성 없이 Node 22 이상만 필요합니다.

## 설치 (로그인 시 자동 실행)

```bash
cd mac-agent
npm run install-agent
```

LaunchAgent(`com.ohs.deck-agent`)가 등록되고 설정 페이지(`http://localhost:7337`)가 열립니다. 로그는 `~/Library/Logs/OhsDeck/agent.log`, `agent.err.log` 에 쌓입니다.

- 제거: `npm run uninstall-agent`
- 설정 파일: `~/Library/Application Support/OhsDeck/config.json`
- nvm 으로 Node 버전을 바꾸면 `npm run install-agent` 를 다시 실행하세요(plist 에 node 절대 경로가 기록됩니다).

## 권한 허용

설정 페이지의 권한 상태에서 확인할 수 있습니다. 두 권한 모두 에이전트를 실행하는 `node` 바이너리에 부여됩니다.

1. 손쉬운 사용(Accessibility): 시스템 설정 > 개인정보 보호 및 보안 > 손쉬운 사용 에서 `node` 를 추가하고 켭니다.
2. 자동화(Automation): 시스템 설정 > 개인정보 보호 및 보안 > 자동화 에서 `node` 아래 `System Events` 를 켭니다. 처음 권한을 확인할 때 System Events 허용을 묻는 macOS 대화상자가 나타날 수 있으니 허용하세요.

nvm 으로 Node 버전을 바꾸면 `node` 경로가 달라지므로 두 권한을 다시 허용해야 합니다.

## 방화벽

macOS 방화벽이 켜져 있으면 `node` 의 수신 연결 허용을 묻는 창에서 허용하거나, 시스템 설정 > 네트워크 > 방화벽 옵션에서 `node` 를 허용으로 설정합니다.

## 대시보드 연결

1. 대시보드 앱에서 DECK 탭을 엽니다.
2. 설정 페이지에 표시된 `IP:7337` 주소를 입력합니다.
3. 설정 페이지의 4자리 코드를 입력합니다.

연결된 뒤에는 DECK 탭 제목 줄의 주소 옆 `⚙ SET` 버튼을 누르면 Mac 에서 이 설정 페이지가 바로 열립니다.

Mac 과 태블릿은 항상 같은 Wi-Fi 에 있어야 합니다. 공유기에서 Mac 의 IP 를 고정(DHCP 예약)해 두면 주소가 바뀌지 않아 편합니다.

## 개발

```bash
npm start   # 직접 실행
npm test    # 테스트
```
