import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { formatTokenAmount, shortAddress, statusLabel } from "../lib/format";
import { listLaunches, type LaunchCard } from "../lib/market";

export function GraduationPage() {
  const [items, setItems] = useState<LaunchCard[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    listLaunches()
      .then((result) => {
        if (!cancelled) {
          setItems(result.items);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load graduation state.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const ready = items.filter((item) => item.status === 2);
  const trading = items.filter((item) => item.status === 1).sort((a, b) => b.progressBps - a.progressBps);
  const graduated = items.filter((item) => item.status === 3);

  return (
    <div className="page">
      <p className="eyebrow">Graduation</p>
      <h1>Curve progress, migration, and pools</h1>
      <p className="lede">
        Progress uses the curve quote reserve against its migration target. Ready to migrate is not
        graduated until the separate migrate transaction confirms a canonical pool.
      </p>
      {loading ? <p className="muted">Loading graduation snapshot…</p> : null}
      {error ? <p className="error">{error}</p> : null}
      {!loading && !error ? (
        <>
          <GraduationColumn title="Near graduation" items={trading.slice(0, 8)} />
          <GraduationColumn title="Ready to migrate" items={ready} />
          <GraduationColumn title="Graduated" items={graduated} />
        </>
      ) : null}
    </div>
  );
}

function GraduationColumn({ title, items }: { title: string; items: LaunchCard[] }) {
  return (
    <section className="grad-section">
      <h2>{title}</h2>
      {items.length === 0 ? <p className="muted">None in the current snapshot.</p> : null}
      <div className="card-grid">
        {items.map((item) => (
          <Link key={item.token} className="token-card" to={`/token/${item.token}`}>
            <div className="token-card-top">
              <div>
                <h3>{item.name}</h3>
                <p>{shortAddress(item.token)}</p>
              </div>
              <span className={`pill status-${item.status}`}>{statusLabel(item.status)}</span>
            </div>
            <div className="progress-track">
              <span style={{ width: `${Math.min(100, item.progressBps / 100)}%` }} />
            </div>
            <p>
              {formatTokenAmount(item.quoteReserve, 18)} / {formatTokenAmount(item.migrationQuoteThreshold, 18)} WETH
            </p>
            {item.status === 3 ? <p>Pool {shortAddress(item.canonicalPool)}</p> : null}
          </Link>
        ))}
      </div>
    </section>
  );
}
