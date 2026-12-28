import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CurveVisual } from "../components/CurveVisual";
import { PreviewDialog } from "../components/PreviewDialog";
import { DEFAULT_SLIPPAGE_BPS } from "../lib/deployment";
import {
  errorMessage,
  explorerAddress,
  formatTokenAmount,
  parseTokenAmount,
  shortAddress,
  statusLabel,
} from "../lib/format";
import { loadLaunch, type LaunchDetail } from "../lib/market";
import {
  parseMigratedReceipt,
  parseSwapReceipt,
  previewMigrate,
  previewTrade,
  previewWrap,
  readBalances,
  type TradePreview,
  type TradeSide,
} from "../lib/trade";
import { sendApproval, sendReviewedTransaction, waitForSuccess } from "../lib/tx";
import { useWallet } from "../wallet";

export function TokenPage() {
  const { address = "" } = useParams();
  const wallet = useWallet();
  const [launch, setLaunch] = useState<LaunchDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [side, setSide] = useState<TradeSide>("buy");
  const [amount, setAmount] = useState("0.001");
  const [wrapAmount, setWrapAmount] = useState("0.01");
  const [preview, setPreview] = useState<TradePreview | null>(null);
  const [migratePreview, setMigratePreview] = useState<{ to: string; data: string } | null>(null);
  const [wrapPreview, setWrapPreview] = useState<{ to: string; data: string; value: bigint } | null>(null);
  const [open, setOpen] = useState<"trade" | "migrate" | "wrap" | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [tokenBalance, setTokenBalance] = useState<bigint>(0n);

  async function refresh() {
    const detail = await loadLaunch(address as `0x${string}`);
    setLaunch(detail);
    if (wallet.address) {
      const balances = await readBalances(wallet.address, detail.token);
      setTokenBalance(balances.tokenBalance);
    }
  }

  useEffect(() => {
    let cancelled = false;
    setLaunch(null);
    setError(null);
    setStatus(null);
    loadLaunch(address as `0x${string}`)
      .then((detail) => {
        if (!cancelled) setLaunch(detail);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [address]);

  async function buildTradePreview() {
    if (!launch) return;
    setError(null);
    if (!wallet.address) {
      setError("Connect a wallet to preview a trade. Curve state stays visible while disconnected.");
      return;
    }
    if (!wallet.isGiwa) {
      setError("Switch to GIWA Sepolia before previewing a trade.");
      return;
    }
    setBusy(true);
    try {
      const decimals = side === "buy" ? 18 : launch.decimals;
      const next = await previewTrade({
        token: launch.token,
        side,
        amountIn: parseTokenAmount(amount, decimals),
        slippageBps: DEFAULT_SLIPPAGE_BPS,
        account: wallet.address,
      });
      setPreview(next);
      setOpen("trade");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function confirmTrade() {
    if (!preview || !wallet.wallet || !wallet.address) return;
    setBusy(true);
    try {
      if (preview.approval) {
        setStatus("Approve the exact input amount in your wallet.");
        const approvalHash = await sendApproval(
          wallet.wallet,
          wallet.address,
          preview.approval.token,
          preview.approval.spender,
          preview.approval.amount,
        );
        await waitForSuccess(approvalHash);
        const refreshed = await previewTrade({
          token: preview.launch.token,
          side: preview.side,
          amountIn: preview.amountIn,
          slippageBps: DEFAULT_SLIPPAGE_BPS,
          account: wallet.address,
        });
        setPreview(refreshed);
        setStatus("Approval confirmed. Review the trade again, then Confirm.");
        return;
      }
      setStatus("Confirm the curve trade in your wallet.");
      const hash = await sendReviewedTransaction(wallet.wallet, wallet.address, preview.transaction);
      const receipt = await waitForSuccess(hash);
      parseSwapReceipt(receipt, preview.launch.curve);
      setOpen(null);
      setStatus(`Trade confirmed: ${hash}`);
      await refresh();
      await wallet.refreshBalances();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function buildWrapPreview() {
    setError(null);
    try {
      const tx = await previewWrap(parseTokenAmount(wrapAmount, 18));
      setWrapPreview({ to: tx.to, data: tx.data, value: tx.value ?? 0n });
      setOpen("wrap");
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function confirmWrap() {
    if (!wrapPreview || !wallet.wallet || !wallet.address) return;
    setBusy(true);
    try {
      const hash = await sendReviewedTransaction(wallet.wallet, wallet.address, {
        to: wrapPreview.to as `0x${string}`,
        data: wrapPreview.data as `0x${string}`,
        value: wrapPreview.value,
      });
      await waitForSuccess(hash);
      setOpen(null);
      setStatus("WETH wrap confirmed.");
      await wallet.refreshBalances();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function buildMigratePreview() {
    if (!launch) return;
    setBusy(true);
    try {
      const plan = await previewMigrate(launch.curve);
      setMigratePreview({ to: plan.transaction.to, data: plan.transaction.data });
      setOpen("migrate");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function confirmMigrate() {
    if (!migratePreview || !wallet.wallet || !wallet.address || !launch) return;
    setBusy(true);
    try {
      const hash = await sendReviewedTransaction(wallet.wallet, wallet.address, {
        to: migratePreview.to as `0x${string}`,
        data: migratePreview.data as `0x${string}`,
      });
      const receipt = await waitForSuccess(hash);
      parseMigratedReceipt(receipt, launch.curve);
      setOpen(null);
      setStatus("Graduation confirmed.");
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (error && !launch) {
    return (
      <div className="page">
        <p className="error">{error}</p>
        <button type="button" className="ghost" onClick={() => window.location.reload()}>
          Retry
        </button>
        <Link to="/">Back to discover</Link>
      </div>
    );
  }
  if (!launch) return <div className="page muted">Loading curve…</div>;

  return (
    <div className="page token-layout">
      <section className="token-main">
        <p className="eyebrow">{statusLabel(launch.status)}</p>
        <h1>
          {launch.name} <span>{launch.symbol}</span>
        </h1>
        <p className="muted">
          Token{" "}
          <a href={explorerAddress(launch.token)} target="_blank" rel="noreferrer">
            {shortAddress(launch.token, 6)}
          </a>{" "}
          · Curve {shortAddress(launch.curve, 6)} · Config #{launch.configId.toString()}
        </p>
        {launch.metadata.description ? <p className="lede">{launch.metadata.description}</p> : null}
        <CurveVisual
          progressBps={launch.progressBps}
          quoteReserve={launch.quoteReserve}
          threshold={launch.migrationQuoteThreshold}
          status={launch.status}
          symbol={launch.symbol}
        />
        <dl className="detail-grid">
          <div>
            <dt>Creator</dt>
            <dd>{shortAddress(launch.creator, 6)}</dd>
          </div>
          <div>
            <dt>Current fee</dt>
            <dd>{(launch.currentFeeBps / 100).toFixed(2)}%</dd>
          </div>
          <div>
            <dt>Base reserve</dt>
            <dd>
              {formatTokenAmount(launch.state.baseReserve, launch.decimals)} {launch.symbol}
            </dd>
          </div>
          <div>
            <dt>Canonical pool</dt>
            <dd>{launch.canonicalPool === "0x0000000000000000000000000000000000000000" ? "Not migrated" : shortAddress(launch.canonicalPool, 6)}</dd>
          </div>
        </dl>
        {launch.status === 2 ? (
          <button type="button" className="primary" onClick={() => void buildMigratePreview()}>
            Preview graduation
          </button>
        ) : null}
      </section>

      <aside className="trade-panel">
        <div className="segmented">
          <button type="button" className={side === "buy" ? "active" : ""} onClick={() => setSide("buy")}>
            Buy
          </button>
          <button type="button" className={side === "sell" ? "active" : ""} onClick={() => setSide("sell")}>
            Sell
          </button>
        </div>
        <label>
          {side === "buy" ? "WETH in" : `${launch.symbol} in`}
          <input value={amount} onChange={(event) => setAmount(event.target.value)} />
        </label>
        <p className="muted">
          Wallet {side === "buy" ? `${formatTokenAmount(wallet.wethBalance ?? 0n, 18)} WETH` : `${formatTokenAmount(tokenBalance, launch.decimals)} ${launch.symbol}`}
        </p>
        <button type="button" className="primary" onClick={() => void buildTradePreview()} disabled={busy || launch.status !== 1}>
          Preview {side}
        </button>
        <div className="wrap-box">
          <label>
            Wrap ETH to WETH
            <input value={wrapAmount} onChange={(event) => setWrapAmount(event.target.value)} />
          </label>
          <button type="button" className="ghost" onClick={() => void buildWrapPreview()}>
            Preview wrap
          </button>
        </div>
        {error ? <p className="error">{error}</p> : null}
        {status ? <p className="notice">{status}</p> : null}
      </aside>

      <PreviewDialog
        open={open === "trade"}
        title={`Preview ${preview?.side ?? "trade"}`}
        confirmLabel={preview?.approval ? "Confirm approval" : "Confirm"}
        busy={busy}
        onClose={() => setOpen(null)}
        onConfirm={() => void confirmTrade()}
      >
        {preview ? (
          <div className="preview-grid">
            <p>Amount in {formatTokenAmount(preview.amountIn, preview.side === "buy" ? 18 : preview.launch.decimals)}</p>
            <p>Expected out {formatTokenAmount(preview.amountOut, preview.side === "buy" ? preview.launch.decimals : 18)}</p>
            <p>Minimum received {formatTokenAmount(preview.minimumAmountOut, preview.side === "buy" ? preview.launch.decimals : 18)}</p>
            <p>Fee {formatTokenAmount(preview.fee, preview.side === "buy" ? 18 : preview.launch.decimals)}</p>
            <p>
              Split: protocol {preview.feeBreakdown.protocolFee.toString()} · creator{" "}
              {preview.feeBreakdown.creatorFee.toString()} · partner {preview.feeBreakdown.partnerFee.toString()}
            </p>
            <p>Price impact {preview.priceImpactBps === null ? "unavailable" : `${(preview.priceImpactBps / 100).toFixed(2)}%`}</p>
            <p>Fill {preview.fillKind}</p>
            {preview.warning ? <p className="notice">{preview.warning}</p> : null}
            {preview.approval ? <p>Approval required for {shortAddress(preview.approval.spender)}</p> : null}
            <p className="muted">The wallet prompt appears only after Confirm.</p>
          </div>
        ) : null}
      </PreviewDialog>

      <PreviewDialog
        open={open === "wrap"}
        title="Preview WETH wrap"
        confirmLabel="Confirm"
        busy={busy}
        onClose={() => setOpen(null)}
        onConfirm={() => void confirmWrap()}
      >
        <p>Wrap {wrapAmount} ETH into WETH for curve buys.</p>
      </PreviewDialog>

      <PreviewDialog
        open={open === "migrate"}
        title="Preview graduation"
        confirmLabel="Confirm"
        busy={busy}
        onClose={() => setOpen(null)}
        onConfirm={() => void confirmMigrate()}
      >
        <p>This submits the separate migrate transaction after the curve reaches its target.</p>
      </PreviewDialog>
    </div>
  );
}
