export function AmmoraBadge({ compact = false }: { compact?: boolean }) {
  return (
    <a
      className={compact ? "ammora-badge compact" : "ammora-badge"}
      href="https://ammora.org"
      target="_blank"
      rel="noreferrer"
    >
      <span className="ammora-mark" aria-hidden="true" />
      Powered by Ammora
    </a>
  );
}
