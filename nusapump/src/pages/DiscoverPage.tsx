import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { formatTokenAmount, isAddressLike, shortAddress, statusLabel } from "../lib/format";
import { FEATURED_TOKEN } from "../lib/deployment";
import { listLaunches, type LaunchCard } from "../lib/market";

export function DiscoverPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<LaunchCard[]>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "trading" | "ready" | "graduated">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [asOfBlock, setAsOfBlock] = useState<bigint | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    listLaunches()
      .then((result) => {
        if (cancelled) return;
        setItems(result.items);
        setNote(result.note ?? null);
        setAsOfBlock(result.asOfBlock);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load launches.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const visible = useMemo(() => {
    return items.filter((item) => {
      const haystack = `${item.name} ${item.symbol} ${item.token} ${item.curve}`.toLowerCase();
      if (query && !haystack.includes(query.toLowerCase())) return false;
      if (filter === "trading") return item.status === 1;
      if (filter === "ready") return item.status === 2 || item.progressBps >= 8000;
      if (filter === "graduated") return item.status === 3;
      return true;
    });
  }, [items, query, filter]);

  function openLookup() {
    if (isAddressLike(query.trim())) navigate(`/token/${query.trim()}`);
  }

  return (
    <div className="page">
      <section className="hero-panel">
        <div>
          <p className="eyebrow">GIWA Sepolia · chain 91342</p>
          <h1>Launch and trade tokens on a live Ammora curve.</h1>
          <p className="lede">
            Browse the market without a wallet. Connect only when you want to create a token or sign a
            reviewed trade.
          </p>
        </div>
        <div className="hero-actions">
          <Link className="primary" to="/create">
            Create a token
          </Link>
          <Link className="ghost" to="/graduation">
            Graduation board
          </Link>
        </div>
      </section>

      <section className="toolbar">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search name, symbol, token, or curve"
          aria-label="Search launches"
        />
        <button type="button" className="ghost" onClick={openLookup}>
          Open address
        </button>
        <div className="segmented">
          {(["all", "trading", "ready", "graduated"] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={filter === value ? "active" : ""}
              onClick={() => setFilter(value)}
            >
              {value}
            </button>
          ))}
        </div>
      </section>

      {note ? <p className="notice">{note}</p> : null}
      {asOfBlock ? <p className="muted">Snapshot block {asOfBlock.toString()}</p> : null}
      {loading ? <p className="muted">Loading recent GIWA launches…</p> : null}
      {error ? (
        <p className="error">
          {error}{" "}
          <button type="button" className="ghost" onClick={() => window.location.reload()}>
            Retry
          </button>
        </p>
      ) : null}
      {!loading && !error && visible.length === 0 ? (
        <div className="empty">
          <h2>No launches in this view</h2>
          <p>
            Paste a token or curve address, or open the featured GIWA launch{" "}
            <Link to={`/token/${FEATURED_TOKEN}`}>{FEATURED_TOKEN}</Link>.
          </p>
        </div>
      ) : null}

      <div className="card-grid">
        {visible.map((item) => (
          <Link key={item.token} className="token-card" to={`/token/${item.token}`}>
            <div className="token-card-top">
              <div className="token-avatar">{item.symbol.slice(0, 2)}</div>
              <div>
                <h3>{item.name}</h3>
                <p>
                  {item.symbol} · {shortAddress(item.token)}
                </p>
              </div>
              <span className={`pill status-${item.status}`}>{statusLabel(item.status)}</span>
            </div>
            <div className="progress-track">
              <span style={{ width: `${Math.min(100, item.progressBps / 100)}%` }} />
            </div>
            <dl>
              <div>
                <dt>Reserve</dt>
                <dd>{formatTokenAmount(item.quoteReserve, 18)} WETH</dd>
              </div>
              <div>
                <dt>Target</dt>
                <dd>{formatTokenAmount(item.migrationQuoteThreshold, 18)} WETH</dd>
              </div>
              <div>
                <dt>Fee</dt>
                <dd>{(item.currentFeeBps / 100).toFixed(2)}%</dd>
              </div>
            </dl>
          </Link>
        ))}
      </div>
    </div>
  );
}
