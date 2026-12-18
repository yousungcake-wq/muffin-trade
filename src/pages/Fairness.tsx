import { useState } from 'react';
import { useGame } from '../ui';
import { rotateSeed } from '../casino/play';
import { verify, type VerifyGame } from '../casino/verify';
import { SelectField, NumField } from '../casino/ui/BetPanel';
import { PLINKO_ROWS, type PlinkoRisk } from '../casino/games';
import { I } from '../components/Icons';

const GAMES: { value: VerifyGame; label: string }[] = [
  { value: 'dice', label: 'Dice' },
  { value: 'limbo', label: 'Limbo' },
  { value: 'crash', label: 'Crash' },
  { value: 'mines', label: 'Mines' },
  { value: 'plinko', label: 'Plinko' },
  { value: 'keno', label: 'Keno' },
  { value: 'hilo', label: 'HiLo' },
  { value: 'chicken', label: 'Chicken' },
  { value: 'moles', label: 'Moles' },
  { value: 'flip', label: 'Flip' },
  { value: 'viper', label: 'Viper' },
  { value: 'balloon', label: 'Balloon' },
  { value: 'slot', label: 'Slot' },
  { value: 'deadlock', label: 'DEADLOCK' },
  { value: 'blackjack', label: 'Blackjack' },
  { value: 'yacht', label: 'Yacht' },
  { value: 'booster', label: 'Booster' },
  { value: 'gems', label: 'Gems' },
  { value: 'dig', label: 'Dig' },
];

function Copy({ text }: { text: string }) {
  return (
    <button className="field-btn" onClick={() => navigator.clipboard?.writeText(text)} aria-label="복사">
      <I.Receipt size={14} />
    </button>
  );
}

export function FairnessPage() {
  const fair = useGame((g) => g.fair);
  const active = useGame((g) => Object.values(g.active).some(Boolean));
  const [client, setClient] = useState('');
  const [v, setV] = useState({ game: 'dice' as VerifyGame, server: '', client: '', nonce: '0', mines: 3, rows: 16, risk: 'medium' as PlinkoRisk });
  const [out, setOut] = useState<{ hash: string; result: string; floats: number[] } | null>(null);
  const up = (p: Partial<typeof v>) => {
    setV((x) => ({ ...x, ...p }));
    setOut(null);
  };

  const run = async () => setOut(await verify(v.game, v.server.trim(), v.client.trim(), Number(v.nonce) || 0, v));

  const bets = useGame((g) => g.bets);
  const fillPrev = () => {
    const p = fair.previous;
    if (!p) return;
    const last = bets.find((b) => b.serverSeedHash === p.serverSeedHash && b.game !== 'binary');
    const game = last && GAMES.some((x) => x.value === last.game) ? (last.game as VerifyGame) : v.game;
    up({ server: p.serverSeed, client: p.clientSeed, nonce: String(last?.nonce ?? Math.max(0, p.nonce - 1)), game });
  };

  return (
    <div className="page-narrow fairness">
      <section className="card">
        <div className="card-head">
          <h2>
            <I.Shield size={18} /> 공정성 (Provably Fair)
          </h2>
        </div>
        <p className="muted">
          모든 카지노 결과는 <b>HMAC-SHA256(서버 시드, "클라이언트 시드:논스:라운드")</b>로 정해져요. 서버 시드는 해시만 먼저 보여주고, 시드를 교체하면 원문이
          공개돼서 지난 결과를 직접 다시 계산해 볼 수 있어요. 이 앱은 서버 없이 브라우저에서 돌아가니, 시드 원문은 기기에 저장돼요.
        </p>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>현재 시드</h2>
        </div>
        <NumField label="서버 시드 (해시)" value={fair.serverSeedHash || '계산 중…'} right={<Copy text={fair.serverSeedHash} />} />
        <NumField label="클라이언트 시드" value={fair.clientSeed} right={<Copy text={fair.clientSeed} />} />
        <NumField label="다음 논스" value={String(fair.nonce)} />
        <div className="field-row">
          <div className="input-wrap">
            <input placeholder="새 클라이언트 시드 (비우면 그대로)" value={client} onChange={(e) => setClient(e.target.value)} maxLength={64} />
          </div>
          <button className="btn-accent" disabled={active} onClick={() => rotateSeed(client).then(() => setClient(''))}>
            <I.Refresh size={16} /> 시드 교체
          </button>
        </div>
        {active && <p className="muted small">진행 중인 게임을 끝내야 시드를 바꿀 수 있어요.</p>}
      </section>

      {fair.previous && (
        <section className="card">
          <div className="card-head">
            <h2>이전 시드 (공개됨)</h2>
            <button className="link-btn" onClick={fillPrev}>
              검증기에 넣기 <I.ArrowRight size={12} />
            </button>
          </div>
          <NumField label="서버 시드" value={fair.previous.serverSeed} right={<Copy text={fair.previous.serverSeed} />} />
          <NumField label="서버 시드 해시" value={fair.previous.serverSeedHash} />
          <NumField label="클라이언트 시드" value={fair.previous.clientSeed} />
          <NumField label="사용한 논스 수" value={String(fair.previous.nonce)} />
        </section>
      )}

      <section className="card">
        <div className="card-head">
          <h2>결과 검증</h2>
        </div>
        <div className="verify-grid">
          <SelectField label="게임" value={v.game} options={GAMES} onChange={(g) => up({ game: g })} />
          <NumField label="논스" value={v.nonce} onChange={(x) => up({ nonce: x })} />
        </div>
        <label className="field">
          <span className="field-label">서버 시드 (원문)</span>
          <div className="input-wrap">
            <input value={v.server} onChange={(e) => up({ server: e.target.value })} />
          </div>
        </label>
        <label className="field">
          <span className="field-label">클라이언트 시드</span>
          <div className="input-wrap">
            <input value={v.client} onChange={(e) => up({ client: e.target.value })} />
          </div>
        </label>
        {v.game === 'mines' && (
          <SelectField label="지뢰 수" value={v.mines} options={Array.from({ length: 24 }, (_, i) => ({ value: i + 1, label: String(i + 1) }))} onChange={(m) => up({ mines: m })} />
        )}
        {v.game === 'moles' && (
          <SelectField label="두더지 수" value={Math.min(8, v.mines)} options={Array.from({ length: 8 }, (_, i) => ({ value: i + 1, label: String(i + 1) }))} onChange={(m) => up({ mines: m })} />
        )}
        {v.game === 'plinko' && (
          <div className="verify-grid">
            <SelectField label="줄 수" value={v.rows} options={PLINKO_ROWS.map((r) => ({ value: r, label: String(r) }))} onChange={(r) => up({ rows: r })} />
            <SelectField
              label="위험도"
              value={v.risk}
              options={[
                { value: 'low', label: '낮음' },
                { value: 'medium', label: '보통' },
                { value: 'high', label: '높음' },
              ]}
              onChange={(r) => up({ risk: r })}
            />
          </div>
        )}
        <button className="btn-bet" disabled={!v.server || !v.client} onClick={run}>
          검증
        </button>
        {out && (
          <div className="verify-out">
            <div className="kv col">
              <span className="muted">서버 시드 해시 (SHA-256)</span>
              <span className="mono break">{out.hash}</span>
            </div>
            <div className="verify-result">{out.result}</div>
            <div className="muted small mono">floats: {out.floats.map((f) => f.toFixed(8)).join(', ')}</div>
          </div>
        )}
      </section>
    </div>
  );
}
