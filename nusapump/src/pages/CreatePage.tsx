import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PreviewDialog } from "../components/PreviewDialog";
import { DEFAULT_FEE_BPS, PROJECT } from "../lib/deployment";
import { supportedFeePresets } from "../lib/fees";
import { formatBps, formatTokenAmount, isAddressLike, shortAddress } from "../lib/format";
import { previewLaunch, rebuildLaunchStep, type LaunchPreview } from "../lib/launchPlan";
import { parseAmmoraV4ConfigCreatedReceipt, parseAmmoraV4LaunchCreatedReceipt } from "@ammora-protocol/sdk";
import { LAUNCH } from "../lib/deployment";
import { sendReviewedTransaction, waitForSuccess } from "../lib/tx";
import { useWallet } from "../wallet";
import type { Address } from "viem";

export function CreatePage() {
  const wallet = useWallet();
  const navigate = useNavigate();
  const presets = supportedFeePresets();
  const preferredSupported = presets.some((preset) => preset.bps === DEFAULT_FEE_BPS);
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [image, setImage] = useState("");
  const [feeBps, setFeeBps] = useState(preferredSupported ? DEFAULT_FEE_BPS : (presets[0]?.bps ?? 100));
  const [partner, setPartner] = useState("");
  const [existingConfigId, setExistingConfigId] = useState("");
  const [preview, setPreview] = useState<LaunchPreview | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const partnerAddress = useMemo(() => {
    const value = partner.trim() || wallet.address || "";
    return isAddressLike(value) ? value : null;
  }, [partner, wallet.address]);

  async function buildPreview() {
    setError(null);
    if (!wallet.address) {
      setError("Connect a wallet to preview a launch. Browsing stays available while disconnected.");
      return;
    }
    if (!wallet.isGiwa) {
      setError("Switch to GIWA Sepolia before previewing a launch.");
      return;
    }
    if (!partnerAddress) {
      setError("Enter a valid partner fee wallet.");
      return;
    }
    setBusy(true);
    try {
      const next = await previewLaunch(
        {
          name,
          symbol,
          description,
          image,
          feeBps,
          partnerRecipient: partnerAddress,
          leftoverReceiver: partnerAddress,
          existingConfigId: existingConfigId.trim() ? BigInt(existingConfigId.trim()) : undefined,
        },
        wallet.address,
      );
      setPreview(next);
      setOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not build the launch preview.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmPreview() {
    if (!preview || !wallet.wallet || !wallet.address) return;
    setBusy(true);
    setError(null);
    try {
      let current = preview;
      if (current.steps[0]?.id === "register-config") {
        setStatus("Confirm the policy registration in your wallet.");
        const hash = await sendReviewedTransaction(wallet.wallet, wallet.address, current.steps[0].transaction);
        const receipt = await waitForSuccess(hash);
        const created = parseAmmoraV4ConfigCreatedReceipt(receipt, LAUNCH.configRegistry);
        current = await rebuildLaunchStep(current, wallet.address, created.configId);
        setPreview(current);
        setStatus(`Config #${created.configId} confirmed. Review the token creation transaction.`);
        return;
      }
      const step = current.steps[0];
      if (!step) throw new Error("No launch transaction is ready.");
      setStatus("Confirm token creation in your wallet.");
      const hash = await sendReviewedTransaction(wallet.wallet, wallet.address, step.transaction);
      const receipt = await waitForSuccess(hash);
      const created = parseAmmoraV4LaunchCreatedReceipt(receipt, LAUNCH.factory);
      setOpen(false);
      navigate(`/token/${created.token}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Launch confirmation failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page narrow">
      <p className="eyebrow">Create</p>
      <h1>Launch a {PROJECT.name} token</h1>
      <p className="lede">
        NusaPump copies a reviewed GIWA Config template, applies your fee and partner wallet, then
        shows the full transaction plan before any signature.
      </p>

      {!preferredSupported ? (
        <p className="notice">
          The preferred 1.5% fee is not in the supported preset list. Choose one of the SDK-checked
          presets below.
        </p>
      ) : (
        <p className="notice">Default trading fee is {PROJECT.preferredOwnerFeePercent}% and is supported by the reviewed launch configuration.</p>
      )}

      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          void buildPreview();
        }}
      >
        <label>
          Token name
          <input value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label>
          Symbol
          <input value={symbol} onChange={(event) => setSymbol(event.target.value)} />
        </label>
        <label>
          Description
          <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} />
        </label>
        <label>
          Image URL
          <input value={image} onChange={(event) => setImage(event.target.value)} placeholder="https://" />
        </label>
        <fieldset>
          <legend>Trading fee</legend>
          <div className="segmented">
            {presets.map((preset) => (
              <button
                key={preset.bps}
                type="button"
                className={feeBps === preset.bps ? "active" : ""}
                onClick={() => setFeeBps(preset.bps)}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </fieldset>
        <label>
          Partner / owner fee wallet
          <input
            value={partner}
            onChange={(event) => setPartner(event.target.value)}
            placeholder={wallet.address ?? "0x…"}
          />
        </label>
        <label>
          Existing Config ID (optional)
          <input
            value={existingConfigId}
            onChange={(event) => setExistingConfigId(event.target.value)}
            placeholder="Leave blank to register a new NusaPump policy"
          />
        </label>
        {error ? <p className="error">{error}</p> : null}
        {status ? <p className="notice">{status}</p> : null}
        <button className="primary" type="submit" disabled={busy}>
          {busy ? "Preparing preview…" : "Preview launch plan"}
        </button>
      </form>

      <PreviewDialog
        open={open}
        title={preview?.steps[0]?.title ?? "Launch preview"}
        confirmLabel="Confirm"
        busy={busy}
        onClose={() => setOpen(false)}
        onConfirm={() => void confirmPreview()}
      >
        {preview ? (
          <div className="preview-grid">
            <p>
              Token <strong>{preview.name}</strong> ({preview.symbol})
            </p>
            <p>
              Config #{preview.configId.toString()} · fee {formatBps(preview.config.cliffFeeBps)}
            </p>
            <p>Partner wallet {shortAddress(preview.config.partnerRecipient as Address)}</p>
            <p>Creation fee {formatTokenAmount(preview.config.poolCreationFee, 18)} ETH</p>
            <p>
              Fee split of 10,000 units: protocol {preview.fee.protocolFee.toString()}, creator{" "}
              {preview.fee.creatorFee.toString()}, partner {preview.fee.partnerFee.toString()}
            </p>
            {preview.predicted ? (
              <p>
                Predicted token {shortAddress(preview.predicted.token)} · curve{" "}
                {shortAddress(preview.predicted.curve)}
              </p>
            ) : null}
            <ol>
              {preview.steps.map((step) => (
                <li key={step.id}>
                  {step.title} → {shortAddress(step.transaction.to)} · value{" "}
                  {formatTokenAmount(step.value, 18)} ETH
                </li>
              ))}
            </ol>
            <p className="muted">Nothing is signed until you click Confirm.</p>
          </div>
        ) : null}
      </PreviewDialog>
    </div>
  );
}
