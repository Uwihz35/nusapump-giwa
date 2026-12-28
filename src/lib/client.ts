import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  type Address,
  type WalletClient,
} from "viem";
import { GIWA_RPC_URL, giwaChain } from "./deployment";
import type { EthereumProvider } from "./ethereum";

let active = 0;
const waiting: Array<() => void> = [];

async function acquireSlot() {
  if (active >= 3) {
    await new Promise<void>((resolve) => waiting.push(resolve));
  }
  active += 1;
}

function releaseSlot() {
  active = Math.max(0, active - 1);
  waiting.shift()?.();
}

async function pacedFetch(input: RequestInfo | URL, init?: RequestInit) {
  await acquireSlot();
  try {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await fetch(input, init);
      if (response.status !== 429) return response;
      await new Promise((resolve) => setTimeout(resolve, 400 * 2 ** attempt));
    }
    return fetch(input, init);
  } finally {
    releaseSlot();
  }
}

export const publicClient = createPublicClient({
  chain: giwaChain,
  batch: { multicall: true },
  transport: http(GIWA_RPC_URL, {
    timeout: 20_000,
    fetchFn: pacedFetch,
    retryCount: 2,
    retryDelay: 500,
    batch: { batchSize: 24, wait: 12 },
  }),
});

export function walletClientFrom(provider: EthereumProvider, account: Address): WalletClient {
  return createWalletClient({
    account,
    chain: giwaChain,
    transport: custom(provider),
  });
}
