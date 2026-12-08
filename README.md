# MuffinX

**가상 머니 소셜 카지노 + 실시세 암호화폐 거래 게임.** 실제 돈은 오가지 않습니다.

- 🌐 https://muffin.tarte.eat
- 카지노: MuffinX Originals 13종 (Muffin Blast 슬롯 · Viper · Balloon · Dice · Mines · Chicken · Limbo · Crash · Flip · HiLo · Plinko · Moles · Keno), RTP 99% (슬롯 약 97%), Provably Fair
- 크립토: 무기한 선물 (최대 125배 · 수수료 0% · 정확한 청산가 청산), 바이너리 (1분~1시간 · 1.95배)
- 매일 1,000 USDT 출석 보상 · 파산 시 랜덤박스
- 사이드바형 카지노 레이아웃 · 데스크톱/모바일 반응형
- 📱 안드로이드 앱(APK): **인앱 브라우저** — 영상만 작은 창으로 띄운 채 게임, 다음 영상 자동 재생, 광고·팝업·링크 납치 차단 ([`docs/BROWSER.md`](docs/BROWSER.md))
- 아이디/비밀번호 계정 · **모든 게임 처리를 서버에서** (Cloudflare Workers + Durable Objects) → 기기를 바꿔도 이어서, 조작 불가

> ⚠️ MuffinX는 교육·오락용 모의 게임입니다. 입출금 기능이 없으며 게임 내 USDT는 어떤 실제 가치도 없습니다.
> 투자 조언이 아닙니다.

## 규칙 요약

자세한 기획은 [`docs/PLAN.md`](docs/PLAN.md), v2 개편 내역은 [`docs/V2-CHECKLIST.md`](docs/V2-CHECKLIST.md), MuffinX 개편(브랜드·연두 테마·모바일 베팅)은 [`docs/V3-CHECKLIST.md`](docs/V3-CHECKLIST.md)를 보세요.

| | |
| --- | --- |
| 카지노 | 하우스 엣지 1%, HMAC-SHA256 시드로 결과 결정, 시드 교체 후 직접 검증 |
| 자동 베팅 | 횟수, 승/패 시 증감 %, 목표 수익·손실 한도 정지 |
| 선물 | USDT 무기한만, 격리 증거금, 최소 5 USDT, 마크가격이 청산가를 **넘어야만** 청산 |
| 레버리지 한도 | 5배 이하 무제한, 125배는 5만 USDT까지 (구간제) |
| 바이너리 | 만기 체결가가 진입가보다 높으면 상승, 낮으면 하락 적중 · 같으면 환불 |
| 출석 | 매일 KST 자정 기준 1,000 USDT |
| 랜덤박스 | 파산(≤5 USDT, 진행 중 포지션·게임 없음) 시 개봉, 처음 2개 · 슬롯 3개 · 20분마다 충전 · 하루 5개까지 |
| 머니박스 | 잔고·베팅은 0.01 USDT 단위, 그 아래 끝전은 머니박스에 적립 → 100 USDT가 차면 보너스 지급 |

## 개발

```bash
npm install
npm run server:dev  # API http://localhost:8787 (로컬 Durable Object)
npm run dev         # http://localhost:5173 — localhost 에서는 자동으로 :8787 에 연결
npm test            # 엔진 · 카지노 · 서버 op 테스트 (RTP 검증 포함)
npm run build
```

서버 구조와 저장하는 정보 전체 목록은 [`docs/SERVER.md`](docs/SERVER.md)를 보세요.

밸런스는 [`src/engine/config.ts`](src/engine/config.ts), 게임 배당은 [`src/casino/games.ts`](src/casino/games.ts)에서 조정합니다.

## 배포

`main` 브랜치에 push하면 GitHub Actions가 테스트 → API(Cloudflare Worker) → 웹(GitHub Pages) 순서로 배포합니다 (`.github/workflows/deploy.yml`).
필요한 secrets/variables 는 [`docs/SERVER.md`](docs/SERVER.md#배포)에 있습니다.
커스텀 도메인은 `public/CNAME`(muffin.tarte.eat)에 설정돼 있습니다.

## 크레딧

- 시세: [Aster](https://www.asterdex.com) 공개 시장 데이터 API
- 차트: [TradingView Lightweight Charts™](https://www.tradingview.com/lightweight-charts/) (Apache-2.0)

## 라이선스

MIT
