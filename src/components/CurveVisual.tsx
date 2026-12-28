import { formatTokenAmount } from "../lib/format";

type Props = {
  progressBps: number;
  quoteReserve: bigint;
  threshold: bigint;
  status: number;
  symbol: string;
};

export function CurveVisual({ progressBps, quoteReserve, threshold, status, symbol }: Props) {
  const pct = Math.max(0, Math.min(100, progressBps / 100));
  const points = Array.from({ length: 28 }, (_, index) => {
    const x = (index / 27) * 100;
    const t = index / 27;
    const y = 86 - Math.pow(t, 1.35) * 68;
    return `${x},${y}`;
  }).join(" ");
  const markerX = pct;
  const markerY = 86 - Math.pow(pct / 100, 1.35) * 68;

  return (
    <section className="curve-card">
      <div className="curve-head">
        <div>
          <p className="eyebrow">Bonding curve</p>
          <h3>{symbol} graduation progress</h3>
        </div>
        <strong>{pct.toFixed(2)}%</strong>
      </div>
      <svg viewBox="0 0 100 100" className="curve-svg" role="img" aria-label="Bonding curve progress">
        <defs>
          <linearGradient id="curveFill" x1="0" x2="1">
            <stop offset="0%" stopColor="#3ee0c5" />
            <stop offset="100%" stopColor="#f0b429" />
          </linearGradient>
        </defs>
        <polyline points={points} fill="none" stroke="url(#curveFill)" strokeWidth="2.4" />
        <circle cx={markerX} cy={markerY} r="2.6" fill="#f4f7fb" />
      </svg>
      <div className="progress-track" aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </div>
      <dl className="curve-stats">
        <div>
          <dt>Curve reserve</dt>
          <dd>{formatTokenAmount(quoteReserve, 18)} WETH</dd>
        </div>
        <div>
          <dt>Graduation target</dt>
          <dd>{formatTokenAmount(threshold, 18)} WETH</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>{status === 3 ? "Graduated" : status === 2 ? "Ready to migrate" : "Trading"}</dd>
        </div>
      </dl>
    </section>
  );
}
