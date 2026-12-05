# 🧁 Muffin Trade

**실제 시세로 즐기는 가상 무기한 선물거래 게임.** 실제 돈은 오가지 않습니다.

- 🌐 https://muffin.tarte.eat
- Aster 스타일 PerpDEX UI · 데스크톱/모바일 반응형
- 실시간 시세 (Aster 공개 API) · 최대 125배 · 수수료 0% · 정확한 청산가 청산
- 매일 1,000 USDT 출석 보상 · 파산 시 랜덤박스
- 실물자산 가판대 & 숙성형 담보대출 · 부채 시스템

> ⚠️ Muffin Trade는 교육·오락용 모의 거래 게임입니다. 입출금 기능이 없으며, 게임 내 USDT는 어떤 실제 가치도 없습니다.
> 투자 조언이 아닙니다.

## 규칙 요약

자세한 기획은 [`docs/PLAN.md`](docs/PLAN.md)를 보세요.

| | |
| --- | --- |
| 거래 | USDT 무기한 선물만, 격리 증거금, 최소 5 USDT |
| 청산 | 마크가격이 청산가(증거금 0 지점)를 **넘어야만** 청산 |
| 레버리지 한도 | 5배 이하 무제한, 125배는 5만 USDT까지 (구간제) |
| 출석 | 매일 KST 자정 기준 1,000 USDT |
| 랜덤박스 | 파산(≤5 USDT) 시 개봉, 슬롯 5개, 8시간마다 충전 |
| 담보대출 | 자산을 4~48시간 숙성 → 2~24배 대출, 만기 자동 회수 |
| 부채 | 하루 1회 10%(최소 100) 감축, 수익 청산 시 15% 상환 |

## 개발

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # 게임 엔진 테스트
npm run build
```

밸런스는 [`src/engine/config.ts`](src/engine/config.ts) 한 곳에서 조정합니다.

## 배포

`main` 브랜치에 push하면 GitHub Actions가 빌드해 GitHub Pages로 배포합니다 (`.github/workflows/deploy.yml`).
커스텀 도메인은 `public/CNAME`(muffin.tarte.eat)에 설정돼 있습니다.

## 크레딧

- 시세: [Aster](https://www.asterdex.com) 공개 시장 데이터 API
- 차트: [TradingView Lightweight Charts™](https://www.tradingview.com/lightweight-charts/) (Apache-2.0)

## 라이선스

MIT
