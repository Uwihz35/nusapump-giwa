import { formatUnits, parseUnits, type Address, type Hex } from "viem";

export function shortAddress(value: string, size = 4): string {
  if (value.length < 10) return value;
  return `${value.slice(0, 2 + size)}…${value.slice(-size)}`;
}

export function formatTokenAmount(
  value: bigint,
  decimals: number,
  maxFraction = 6,
): string {
  const raw = formatUnits(value, decimals);
  const [whole, fraction = ""] = raw.split(".");
  if (!fraction) return whole ?? "0";
  const trimmed = fraction.slice(0, maxFraction).replace(/0+$/, "");
  return trimmed ? `${whole}.${trimmed}` : (whole ?? "0");
}

export function parseTokenAmount(value: string, decimals: number): bigint {
  const trimmed = value.trim();
  if (!trimmed) return 0n;
  return parseUnits(trimmed, decimals);
}

export function formatBps(bps: number): string {
  return `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`;
}

export function formatPercentFromBps(bps: number): string {
  return `${(bps / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}%`;
}

export function explorerTx(hash: Hex | string): string {
  return `https://sepolia-explorer.giwa.io/tx/${hash}`;
}

export function explorerAddress(address: Address | string): string {
  return `https://sepolia-explorer.giwa.io/address/${address}`;
}

export function statusLabel(status: number): string {
  switch (status) {
    case 0:
      return "Uninitialized";
    case 1:
      return "Trading";
    case 2:
      return "Ready to migrate";
    case 3:
      return "Graduated";
    default:
      return `Status ${status}`;
  }
}

export function errorMessage(error: unknown): string {
  if (!error) return "Unknown error";
  if (typeof error === "string") return error;
  if (typeof error === "object") {
    const record = error as {
      shortMessage?: string;
      message?: string;
      details?: string;
      code?: number;
    };
    if (record.code === 4001) return "The wallet request was rejected.";
    if (record.code === -32002) return "A wallet request is already pending. Open the wallet and finish it.";
    if (record.code === 4900) return "The wallet is disconnected.";
    if (record.code === 4901) return "GIWA Sepolia is not available in this wallet yet.";
    const text = record.shortMessage || record.details || record.message || "Request failed";
    if (/429|rate limit|too many requests/i.test(text)) {
      return "GIWA Sepolia RPC is busy. Wait a moment and retry.";
    }
    return text;
  }
  return "Request failed";
}

export function isAddressLike(value: string): value is Address {
  return /^0x[a-fA-F0-9]{40}$/.test(value);
}
