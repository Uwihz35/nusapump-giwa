import type { ReactNode } from "react";

type Props = {
  title: string;
  open: boolean;
  busy?: boolean;
  confirmLabel: string;
  onClose: () => void;
  onConfirm: () => void;
  children: ReactNode;
};

export function PreviewDialog({
  title,
  open,
  busy,
  confirmLabel,
  onClose,
  onConfirm,
  children,
}: Props) {
  if (!open) return null;
  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="preview-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header>
          <p className="eyebrow">Preview only</p>
          <h2 id="preview-title">{title}</h2>
        </header>
        <div className="modal-body">{children}</div>
        <footer>
          <button type="button" className="ghost" onClick={onClose} disabled={busy}>
            Back
          </button>
          <button type="button" className="primary" onClick={onConfirm} disabled={busy}>
            {busy ? "Waiting for wallet…" : confirmLabel}
          </button>
        </footer>
      </div>
    </div>
  );
}
