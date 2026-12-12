# 요트 다이스 계산기

규칙은 `src/casino/yacht.ts` 와 같다 (12족보 · 위쪽 63 이상 보너스 35 · 풀 하우스/포 카인드는 5개 합 · 요트는 풀 하우스로도 인정).

```bash
gcc -O3 -o score score.c && ./score            # 기대 점수 최대 전략: 기대 191.77점, 최종 점수 분포(dist.txt), 상태표(V.bin)
gcc -O3 -fopenmp -o payout payout.c && ./payout pay.txt   # 배당표(pay.txt)에서 기대 배당을 최대로 하는 완전 최적 전략의 RTP (약 1분)
python3 encode.py V.bin ../../src/casino/yacht-v.dat     # 화면 '추천' 용 상태표
```

`pay.txt` 는 `YACHT_PAY` 와 같아야 한다 (yacht.test.ts 가 확인). 배당표를 바꾸면 `payout` 을 다시 돌려 RTP 를 99% 아래로 맞춘다.
현재 표: 완전 최적(배당 최대) 98.87% · 기대 점수 최대 전략 95.86%.
