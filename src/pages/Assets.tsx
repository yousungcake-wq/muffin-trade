import { useState } from 'react';
import { act } from '../engine/store';
import { assetHours, buyAsset, nextGrowthAt, repayLoan, shopForDay, takeLoan } from '../engine/game';
import { GRADES, LOAN_MIN_HOURS, multiplierFor } from '../engine/config';
import type { OwnedAsset, ShopItem } from '../engine/types';
import { dayKey, fmtDuration, nextDayStart } from '../lib/time';
import { fmtCompact, fmtUsd } from '../lib/format';
import { useGame, useNow } from '../ui';
import { Empty, Tabs, Term } from '../components/Common';

function Grade({ g }: { g: keyof typeof GRADES }) {
  const d = GRADES[g];
  return (
    <span className="grade" style={{ color: d.color, background: d.color + '1a' }}>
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
  const [tab, setTab] = useState<'shop' | 'mine' | 'rules'>('shop');

  return (
    <div className="page">
      <div className="page-title">
        <h1>자산</h1>
      </div>
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: 'shop', label: '가판대' },
          { value: 'mine', label: `보유 자산 (${assets.length})` },
          { value: 'rules', label: '담보대출 규칙' },
        ]}
        right={
          <span className="muted small">
            사용 가능 <span className="fg">{fmtUsd(balance)} USDT</span>
          </span>
        }
      />

      {tab === 'shop' && (
        <section>
          <div className="section-head">
            <span>오늘의 가판대</span>
            <span className="muted small">갱신까지 {fmtDuration(nextDayStart(now) - now)}</span>
          </div>
          <div className="shop-grid">
            {shop.map((it) => (
              <ShopCard key={it.id} item={it} sold={bought.includes(it.id)} affordable={balance >= it.price} />
            ))}
          </div>
        </section>
      )}

      {tab === 'mine' && (
        <section className="panel">
          {assets.length === 0 ? (
            <Empty>보유 자산 없음</Empty>
          ) : (
            <div className="asset-list">
              {assets.map((a) => (
                <AssetRow key={a.uid} a={a} now={now} />
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'rules' && (
        <section className="panel rules-panel">
          <h2>숙성</h2>
          <p className="muted">
            자산은 보유 시간에 따라 숙성됩니다. 숙성 시간 = 상승 주기마다 상승폭만큼 증가, 등급별 최대치까지. {LOAN_MIN_HOURS}시간 이상부터 대출할 수 있습니다.
          </p>
          <h2>대출</h2>
          <p className="muted">
            배수 = 숙성 시간 ÷ 2 (4h = 2x · 16h = 8x · 48h = 24x), 대출 기간 = 숙성 시간. 대출을 실행하면 자산가 × 배수가 즉시 입금되고, 기간이 끝나면
            원금이 회수됩니다. 조기 상환도 가능하며, 상환·회수 후 자산은 소멸합니다.
          </p>
          <h2>회수</h2>
          <p className="muted">잔고 → 미체결 주문 취소 → 포지션 강제 종료(증거금 큰 순) 순서로 회수하며, 부족분은 부채로 이월됩니다.</p>
          <table className="table compact-table">
            <thead>
              <tr>
                <th>등급</th>
                <th className="right">상승 주기</th>
                <th className="right">주기당 상승</th>
                <th className="right">최대 숙성</th>
                <th className="right">최대 배수</th>
              </tr>
            </thead>
            <tbody>
              {Object.values(GRADES).map((g) => (
                <tr key={g.key}>
                  <td>
                    <Grade g={g.key} />
                  </td>
                  <td className="right">{g.cycleHours}h</td>
                  <td className="right">+{g.gainHours}h</td>
                  <td className="right">{g.maxHours}h</td>
                  <td className="right">{multiplierFor(g.maxHours)}x</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

function ShopCard({ item, sold, affordable }: { item: ShopItem; sold: boolean; affordable: boolean }) {
  const maxMult = multiplierFor(item.maxHours);
  return (
    <div className={'shop-card panel' + (sold ? ' sold' : '')}>
      <div className="sc-head">
        <Grade g={item.grade} />
        {sold && <span className="muted small">구입함</span>}
      </div>
      <div className="sc-art" aria-hidden>
        {item.emoji}
      </div>
      <div className="sc-name">{item.name}</div>
      <div className="sc-price">
        {fmtUsd(item.price, 0)} <span className="muted">USDT</span>
      </div>
      <div className="sc-kv">
        <div className="kv">
          <Term tip="도달 가능한 최대 숙성 시간 = 최대 대출 기간">최대 숙성</Term>
          <span>{item.maxHours}h</span>
        </div>
        <div className="kv">
          <Term tip={`${item.cycleHours}시간마다 +${item.gainHours}시간`}>상승</Term>
          <span>
            {item.cycleHours}h / +{item.gainHours}h
          </span>
        </div>
        <div className="kv">
          <Term tip="최대 숙성 시 받을 수 있는 대출금">최대 대출</Term>
          <span>
            {fmtCompact(item.price * maxMult)} <span className="muted">({maxMult}x)</span>
          </span>
        </div>
      </div>
      <button className="btn-cream sm" disabled={sold || !affordable} onClick={() => act((s, now) => buyAsset(s, item, now))}>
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
      <div className="ar-art" aria-hidden>
        {a.emoji}
      </div>
      <div className="ar-main">
        <div className="ar-title">
          <span>{a.name}</span>
          <Grade g={a.grade} />
          {a.loan && <span className="chip gold">대출 중</span>}
        </div>
        <div className="progress" title={`${hours}h / ${a.maxHours}h`}>
          <i style={{ width: `${(hours / a.maxHours) * 100}%` }} />
        </div>
        <div className="muted small">
          {a.loan
            ? `회수까지 ${fmtDuration(a.loan.dueAt - now)}`
            : next
              ? `다음 상승 ${fmtDuration(next - now)} 후 +${a.gainHours}h`
              : '최대 숙성'}
        </div>
      </div>
      <div className="ar-stats">
        <div className="kv col">
          <span className="muted">매입가</span>
          <span>{fmtCompact(a.price)}</span>
        </div>
        <div className="kv col">
          <span className="muted">숙성</span>
          <span>
            {hours}h <span className="muted">/ {a.maxHours}h</span>
          </span>
        </div>
        <div className="kv col">
          <span className="muted">{a.loan ? '대출금' : '대출 가능'}</span>
          <span className={ready || a.loan ? 'gold' : ''}>
            {a.loan ? fmtCompact(a.loan.principal) : ready ? `${fmtCompact(a.price * mult)} (${mult}x)` : '--'}
          </span>
        </div>
      </div>
      <div className="ar-action">
        {a.loan ? (
          <button
            className="pill"
            disabled={balance < a.loan.principal}
            onClick={() => confirm(`${fmtUsd(a.loan!.principal, 0)} USDT를 상환합니다. 자산은 소멸됩니다.`) && act((s, t) => repayLoan(s, a.uid, t))}
          >
            조기 상환
          </button>
        ) : (
          <button
            className="pill cream"
            disabled={!ready}
            onClick={() =>
              confirm(`${fmtUsd(a.price * mult, 0)} USDT를 ${hours}시간 동안 대출합니다.\n만기 시 전액 회수되며 자산은 소멸됩니다.`) &&
              act((s, t) => takeLoan(s, a.uid, t))
            }
          >
            {ready ? '대출 실행' : `${LOAN_MIN_HOURS}h부터`}
          </button>
        )}
      </div>
    </div>
  );
}
