# MuffinX

**가상 머니 소셜 카지노 + 실시세 암호화폐 거래 + 농장 게임.** 실제 돈은 오가지 않습니다.

- 🌐 https://muffin.tarte.eat · 📱 안드로이드 앱(APK, [Releases](https://github.com/yousungcake-wq/muffin-trade/releases))
- **카지노** — MuffinX Originals 19종: DEADLOCK (새벽 1–4시 한정) · Yacht · Booster · Gems · Dig · Slot · Viper · Balloon · Dice · Mines · Chicken · Limbo · Crash · Flip · HiLo · Plinko · Moles · Keno · Blackjack.
  RTP 98–99% (테스트로 검증 · 예외: 블랙잭 기본 전략 약 99.4%, 요트는 완전 최적 전략 98.87%), Provably Fair · 홈 즐겨찾기
- **크립토** — USDT 무기한 선물 (최대 125배 · 종료 시 마진 피 0.01%/1배 · 정확한 청산가 · 수익 카드 이미지 저장), 바이너리 (BTC·ETH·SOL·XRP·HYPE·DOGE·ZEC·BNB·ASTER · 15초~2분 · 배당 1.95배)
- **농장** — 시간으로만 자라는 작물, 이론상 최대 하루 약 70 USDT
- **보상** — 출석 100 USDT (매일 22:00 KST 갱신), 새벽 접속 10 USDT, 영상 시청 하루 최대 30 USDT + 1시간 랜덤박스, 파산 시 랜덤박스
- **레벨** — 베팅 1 USDT = 1 XP, 선물 마진 피 1 USDT = 100 XP, 레벨 상한 없음. 레벨마다 레벨 박스(기댓값 = 필요 XP 의 2.5%, 랜덤 등급)를 상단 레벨 배지(레벨 패스)에서 직접 열기 · 초대한 친구가 출석 3번을 채우면 750 USDT + 보상 상자
- **Relic** — 하루 20개 한정 유물 뽑기(400 USDT, 1인 4개) · 고정가 거래소(수수료 25%) · 갈아버리기(5개 → 무료 뽑기) · 도감 · 진열장 6칸 · 대표 유물 · 유물마다 게임 하나의 XP 특성 (진열 시, 게임별 최대 +50%)
- **계정** — 초대키로만 가입. 모든 게임 처리는 서버에서 (Cloudflare Workers + Durable Objects) → 기기를 바꿔도 이어서, 조작 불가
- **피드** — 하단 메뉴 '피드'. Bluesky 계정(OAuth)으로 보는 전체 화면 클라이언트: 맞춤 알고리즘(팔로우 · Discover · 원하는 피드 · 검색어를 비율대로 섞기, 성인 콘텐츠 가중치), 검색 · 개인 메시지 · 스레드 · 프로필 · 해시태그 · 답글 · 영상 저장
- **안드로이드 앱** — 인앱 브라우저: 영상만 작은 창으로 띄운 채 게임, 다음 영상 자동 재생, 광고·팝업·링크 납치 차단

> ⚠️ MuffinX는 오락용 모의 게임입니다. 입출금 기능이 없으며 게임 내 USDT는 어떤 실제 가치도 없습니다. 투자 조언이 아닙니다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [`docs/RULES.md`](docs/RULES.md) | 지갑 · 보상 · 선물 · 바이너리 규칙과 수치 |
| [`docs/GAMES.md`](docs/GAMES.md) | 카지노 14종 규칙 · 배당 · 공정성 |
| [`docs/FARM.md`](docs/FARM.md) | 농장 규칙 · 경제 |
| [`docs/RELIC.md`](docs/RELIC.md) | 유물 뽑기 · 거래소 · 계정 · 도감 |
| [`docs/SERVER.md`](docs/SERVER.md) | 서버 구조 · 저장 정보 · 무료 한도 · 초대키 · 배포 |
| [`docs/BROWSER.md`](docs/BROWSER.md) | 안드로이드 인앱 브라우저 |
| [`docs/FEED.md`](docs/FEED.md) | 피드 (Bluesky): 로그인 · 라벨 설정 · 맞춤 알고리즘 |
| [`docs/RECORDS.md`](docs/RECORDS.md) | 기록 탭 (암호화 내보내기 · 출석 시 자동 업로드 · 삭제) |
| [`docs/history/`](docs/history/) | 지난 체크리스트 · 첫 기획서 (지금 값과 다름) |

수치를 바꿀 때: 지갑·선물·보상은 [`src/engine/config.ts`](src/engine/config.ts), 게임 배당은 [`src/casino/games.ts`](src/casino/games.ts),
슬롯은 [`src/casino/slot.ts`](src/casino/slot.ts), 농장은 [`src/farm/farm.ts`](src/farm/farm.ts). 바꾼 뒤 이 문서들도 같이 고쳐 주세요.

## 개발

```bash
npm install
npm run server:dev  # API http://localhost:8787 (로컬 Durable Object)
npm run dev         # http://localhost:5173 — localhost 에서는 자동으로 :8787 에 연결
npm test            # 엔진 · 카지노(RTP 검증) · 서버 op · 초대키 테스트
npm run build
```

로컬에서 처음 가입할 때는 관리자 아이디(`server/wrangler.toml` 의 `ADMIN_USERS`)로 초대키 없이 가입한 뒤, **초대키** 화면에서 키를 만드세요.

```
src/
  engine/     config.ts(규칙 상수) · game.ts(지갑·선물·보상) · store.ts(서버 사본) · ticker.ts(서버 깨우기)
  casino/     fair.ts · games.ts(규칙·배당) · slot.ts · engine.ts(상태 전이) · play.ts · verify.ts · ui/(게임 화면)
  farm/       farm.ts(규칙) · art.tsx(그림)
  market/     api.ts(Aster REST) · feed.ts(WebSocket)
  net/        auth.ts(HTTP) · client.ts(웹소켓 게임 요청) · protocol.ts · prefs.ts(설정 동기화)
  browser/    panel.ts(인앱 브라우저 제어) · watch.ts(시청 보너스)
  records/    activity · collect · seal(암호화) · share
  components/ Shell(사이드바·헤더·하단 탭) · Chart · OrderPanel · Positions · Bets …
  pages/      Lobby · Games · Casino · Markets · Trade · Binary · Farm · Wallet · Fairness · Browser · Records · Invite · Auth
server/src/   index.ts(라우팅) · user.ts(UserDO) · invite.ts(InviteDO) · ops.ts(요청 검사) · tick.ts(따라잡기) · market.ts(시세) · view.ts(앱에 보낼 사본)
android/      Capacitor 앱 + WebPanel(인앱 브라우저) 네이티브 플러그인
```

## 배포

`main` 에 push 하면 GitHub Actions 가 테스트 → API(Cloudflare Worker) → 웹(GitHub Pages) 순서로 배포합니다 (`.github/workflows/deploy.yml`).
APK 는 Actions 의 **Android APK** 워크플로를 버전을 넣어 실행하면 Releases 에 올라갑니다 (`apk.yml`).
필요한 secrets/variables 는 [`docs/SERVER.md`](docs/SERVER.md#배포)에, 커스텀 도메인은 `public/CNAME` 에 있습니다.

## 크레딧

- 시세: [Aster](https://www.asterdex.com) 공개 시장 데이터 API
- 차트: [TradingView Lightweight Charts™](https://www.tradingview.com/lightweight-charts/) (Apache-2.0)

## 라이선스

MIT
