# 서버 (계정 · 서버 처리)

게임 상태의 **원본은 서버**에 있습니다. 앱은 받은 사본을 그리기만 하고, 모든 상태 변경은 서버에 요청(op)으로 보냅니다.
가격 · 난수 · 시각을 전부 서버가 정하므로, 앱을 고치거나 저장소를 조작해도 결과를 바꿀 수 없습니다.

## 구조

```
앱 (Vite/React, GitHub Pages · APK)
  ├─ HTTP  /api/signup · login · logout · password · delete · session
  └─ WebSocket /api/ws  ── 요청(op) → 응답(결과 + 상태 변경분), 서버가 스스로 처리한 일 알림
        │
Cloudflare Worker (server/src/index.ts)
  └─ 유저 1명 = Durable Object 1개 (UserDO, 아이디로 찾아감)
        · 요청을 한 줄로 처리 → nonce 경합 · 이중 지급 없음
        · 알람으로 접속하지 않아도 처리: 크래시 자동 캐시아웃/폭발, 바이너리 만기 정산,
          선물 지정가 체결 · TP/SL · 청산(접속 중 2초, 미접속 30초 간격, 체결 기록/1분봉 재생),
          상자 충전
  └─ LimiterDO: IP 단위 가입(시간당 5회) · 로그인(10분당 30회) 제한
```

게임 규칙은 기존 순수 엔진(`src/engine`, `src/casino/engine.ts`, `src/farm/farm.ts`)을 서버가 그대로 실행합니다.
`server/src/ops.ts` 가 요청별로 인자를 검사한 뒤 엔진 함수를 부릅니다.

## 서버에 저장하는 정보 (UserDO)

| 키 | 내용 |
| --- | --- |
| `auth` | 아이디, 비밀번호 해시(PBKDF2-SHA256 100,000회 + 솔트), 가입 시각, 로그인 실패 횟수/잠금 |
| `sessions` | 로그인 세션(토큰 비밀값의 SHA-256만), 생성/사용 시각, 기기(UA). 최대 20개 |
| `prefs` | 화면 설정 — localStorage 의 `muffin-trade:*` 키 전부 (최대 64KB) |
| `core` | 잔고, 선물 포지션(TP/SL 포함) · 지정가 주문 · 심볼별 레버리지, 출석일, 랜덤박스(개수 · 다음 충전 · 오늘 연 수), 머니박스, 공정성 시드(서버 시드 · 해시 · 클라이언트 시드 · nonce · 이전 시드), 진행 중 라운드(마인 · 하이로 · 크래시 · 치킨 · 플립), 바이너리 포지션, 마지막 가격 확인 시각, 통계 |
| `bets` | 카지노 · 바이너리 베팅 기록 최근 500개 (공정성 검증 정보 포함) |
| `trades` | 선물 체결 기록 최근 300개 |
| `ledger` | 보상 기록(출석 · 상자 · 머니박스 · 농장) 최근 300개 |
| `farm` | 농장 전체: 골드 · 오늘/누적 USDT · 누적 골드 · 수확 수, 정원별 밭(종류 · 작물 · 성장 단계 · 물 준 시각 · 방치 시각) · 가방 · 괭이 구매 수 · 비옥도 |

설정으로 동기화되는 대표 키: 선택 심볼/차트 간격(`ui`), 사이드바 · 메뉴 접힘(`sb`, `nav`), 즐겨찾기(`favs`), 차트 높이(`chart`, `binary:chart`), 사운드 · 진동 · 라이트 모드(`fx`), 농장 물주기 표시(`farm:thirst`), 바이너리 만기(`binary:dur`), 게임별 베팅 금액(`bet:<게임>`) · 자동 베팅(`auto:<게임>`), 각 게임 옵션(다이스 목표/방향, 림보 목표, 플링코 줄/위험도, 케노 위험도/번호, 두더지, 마인 수, 플립 면/목표, 치킨 난이도/목표, 크래시 자동 캐시아웃). 새로 생기는 `muffin-trade:*` 키도 자동으로 포함됩니다.

## 앱이 볼 수 없는 값

진행 중인 라운드의 결과는 끝날 때까지 서버만 압니다: 현재 서버 시드, 마인 배치, 치킨 사고 차선, 플립의 남은 동전, 크래시 폭발 배당.
라운드가 끝나면 응답에 함께 공개되고, 시드를 교체하면 이전 서버 시드가 공개되어 지난 결과를 검증할 수 있습니다.

## 로컬 개발

```bash
npm run server:dev   # http://localhost:8787 (로컬 Durable Object)
npm run dev          # 앱은 localhost 에서 열면 자동으로 :8787 에 연결
```

## 배포

1. Cloudflare 계정 → **My Profile → API Tokens → Create Token → "Edit Cloudflare Workers" 템플릿**으로 토큰 생성
2. GitHub 저장소 **Settings → Secrets and variables → Actions**
   - Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`
   - Variables: `API_URL` = `https://muffin-api.<내 workers.dev 서브도메인>.workers.dev`
3. `main` 에 푸시하면 API → 웹 순서로 배포됩니다.

### 비용 메모
Workers 무료 플랜으로 시작할 수 있지만 하루 요청 10만 회 · Durable Object 저장 쓰기 한도가 있습니다.
베팅 1회가 요청 1회 + 저장 쓰기 몇 회이므로, 사용자가 늘면 Workers Paid($5/월)를 권장합니다.
