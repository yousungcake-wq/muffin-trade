import { act } from '../engine/store';
import { assetHours, buyAsset, nextGrowthAt, repayLoan, shopForDay, takeLoan } from '../engine/game';
import { GRADES, LOAN_MIN_HOURS, multiplierFor } from '../engine/config';
import type { OwnedAsset, ShopItem } from '../engine/types';
import { dayKey, fmtDuration, nextDayStart } from '../lib/time';
import { fmtCompact, fmtUsd } from '../lib/format';
import { useGame, useNow } from '../ui';
import { Empty } from '../components/Common';

function GradeTag({ g }: { g: keyof typeof GRADES }) {
  const d = GRADES[g];
  return (
    <span className="grade" style={{ color: d.color, borderColor: d.color }}>
      {d.label}
    </span>
  );
}

export function AssetsPage() {
  const now = useNow(1000);
  const day = dayKey(now);
  const shop = shopForDay(day);
  const bought = useGame((g) => (g.shopBought.day === day ? g.shopBought.ids : []));
  const assets = useGame((g) => g.assets);
  const balance = useGame((g) => g.balance);

  return (
    <div className="page">
      <section className="page-head">
        <h1>🏦 실물자산 · 담보대출</h1>
        <p className="muted">
          자산을 오래 묵힐수록 <b>대출 배수</b>와 <b>대출 기간</b>이 올라갑니다. 대출을 실행하면 자산가 × 배수 만큼을 즉시 받고,
          기간이 끝나면 원금이 회수되며 자산은 소멸돼요.
        </p>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>🛒 오늘의 가판대</h2>
          <span className="muted small">새 상품까지 {fmtDuration(nextDayStart(now) - now)}</span>
        </div>
        <div className="shop-grid">
          {shop.map((it) => (
            <ShopCard key={it.id} item={it} sold={bought.includes(it.id)} affordable={balance >= it.price} />
          ))}
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>📦 내 자산 ({assets.length})</h2>
        </div>
        {assets.length === 0 ? (
          <Empty>보유한 자산이 없어요. 가판대에서 구입해 보세요.</Empty>
        ) : (
          <div className="asset-list">
            {assets.map((a) => (
              <AssetRow key={a.uid} a={a} now={now} />
            ))}
          </div>
        )}
      </section>

      <section className="card rules">
        <h2>📜 담보대출 규칙</h2>
        <ul>
          <li>숙성 시간은 최소 {LOAN_MIN_HOURS}시간부터 대출 가능하며, 최대 48시간까지 오릅니다.</li>
          <li>
            대출 배수 = 숙성 시간 ÷ 2 → <b>4h = 2배</b>, 16h = 8배, <b>48h = 24배</b>. 대출 기간도 숙성 시간과 같아요.
          </li>
          <li>등급마다 상승 주기·상승폭·최대치가 다릅니다.</li>
          <li>대출금은 기간이 끝나면 자동 회수됩니다. 잔고가 모자라면 대기 주문 취소 → 포지션 강제 정리 순으로 회수하고, 그래도 부족하면 부채로 넘어가요.</li>
          <li>조기 상환도 가능하며, 상환·회수가 끝나면 자산은 사라집니다.</li>
        </ul>
        <table className="bracket-table">
          <thead>
            <tr>
              <th>등급</th>
              <th>상승 주기</th>
              <th>주기당 상승</th>
              <th>최대 (배수)</th>
            </tr>
          </thead>
          <tbody>
            {Object.values(GRADES).map((g) => (
              <tr key={g.key}>
                <td>
                  <GradeTag g={g.key} />
                </td>
                <td>{g.cycleHours}시간</td>
                <td>+{g.gainHours}시간</td>
                <td>
                  {g.maxHours}h ({multiplierFor(g.maxHours)}x)
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function ShopCard({ item, sold, affordable }: { item: ShopItem; sold: boolean; affordable: boolean }) {
  const g = GRADES[item.grade];
  return (
    <div className={'shop-card' + (sold ? ' sold' : '')} style={{ ['--grade' as string]: g.color }}>
      <div className="sc-top">
        <GradeTag g={item.grade} />
      </div>
      <div className="sc-emoji">{item.emoji}</div>
      <div className="sc-name">{item.name}</div>
      <div className="sc-price">
        {fmtCompact(item.price)} <small>USDT</small>
      </div>
      <div className="sc-meta muted small">
        최대 {item.maxHours}h · {multiplierFor(item.maxHours)}x · 최대 대출 {fmtCompact(item.price * multiplierFor(item.maxHours))}
      </div>
      <button className="btn-primary full" disabled={sold || !affordable} onClick={() => act((s, now) => buyAsset(s, item, now))}>
        {sold ? '구입 완료' : affordable ? '구입' : '잔고 부족'}
      </button>
    </div>
  );
}

function AssetRow({ a, now }: { a: OwnedAsset; now: number }) {
  const hours = assetHours(a, now);
  const mult = multiplierFor(hours);
  const next = nextGrowthAt(a, now);
  const ready = hours >= LOAN_MIN_HOURS;
  const balance = useGame((g) => g.balance);
  return (
    <div className={'asset-row' + (a.loan ? ' on-loan' : '')}>
      <div className="ar-emoji">{a.emoji}</div>
      <div className="ar-info">
        <div>
          <b>{a.name}</b> <GradeTag g={a.grade} />
        </div>
        <div className="muted small">
          매입가 {fmtUsd(a.price, 0)} USDT · {a.cycleHours}h마다 +{a.gainHours}h · 최대 {a.maxHours}h
        </div>
        <div className="progress">
          <i style={{ width: `${(hours / a.maxHours) * 100}%` }} />
        </div>
        {a.loan ? (
          <div className="small">
            <span className="gold">대출 중</span> · {fmtUsd(a.loan.principal, 0)} USDT ({a.loan.multiplier}x) · 회수까지{' '}
            <b>{fmtDuration(a.loan.dueAt - now)}</b>
          </div>
        ) : (
          <div className="small">
            현재 <b>{hours}h</b> · <b>{mult}x</b>
            {next ? <span className="muted"> · 다음 상승까지 {fmtDuration(next - now)}</span> : <span className="gold"> · 최대치 도달</span>}
          </div>
        )}
      </div>
      <div className="ar-action">
        {a.loan ? (
          <button
            className="btn-ghost"
            disabled={balance < a.loan.principal}
            onClick={() => confirm(`${fmtUsd(a.loan!.principal, 0)} USDT를 상환할까요? 자산은 소멸됩니다.`) && act((s, t) => repayLoan(s, a.uid, t))}
          >
            조기 상환
          </button>
        ) : (
          <button
            className="btn-gold"
            disabled={!ready}
            onClick={() =>
              confirm(
                `${fmtUsd(a.price * mult, 0)} USDT를 ${hours}시간 동안 대출할까요?\n${hours}시간 뒤 전액 회수되고 자산은 소멸됩니다.`,
              ) && act((s, t) => takeLoan(s, a.uid, t))
            }
          >
            {ready ? `${fmtCompact(a.price * mult)} 대출` : `${LOAN_MIN_HOURS}h부터 대출`}
          </button>
        )}
      </div>
    </div>
  );
}
