import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { type Address, type WalletClient } from "viem";
import { publicClient, walletClientFrom } from "./lib/client";
import {
  GIWA_CHAIN_ID,
  GIWA_CHAIN_ID_HEX,
  GIWA_EXPLORER_URL,
  GIWA_RPC_URL,
} from "./lib/deployment";
import { errorMessage } from "./lib/format";
import { readBalances } from "./lib/trade";
import type { EthereumProvider, Eip6963ProviderDetail } from "./lib/ethereum";

type WalletOption = {
  id: string;
  name: string;
  icon?: string;
  provider: EthereumProvider;
};

type WalletState = {
  wallets: WalletOption[];
  address: Address | null;
  chainId: number | null;
  ethBalance: bigint | null;
  wethBalance: bigint | null;
  connecting: boolean;
  error: string | null;
  wallet: WalletClient | null;
  provider: EthereumProvider | null;
  connect: (walletId?: string) => Promise<void>;
  disconnect: () => void;
  switchToGiwa: () => Promise<void>;
  refreshBalances: () => Promise<void>;
  isGiwa: boolean;
};

const WalletContext = createContext<WalletState | null>(null);
const SESSION_KEY = "nusapump.wallet";

function fallbackWallets(): WalletOption[] {
  if (typeof window === "undefined" || !window.ethereum) return [];
  const name = window.ethereum.isRabby ? "Rabby" : window.ethereum.isMetaMask ? "MetaMask" : "Browser wallet";
  return [{ id: "injected", name, provider: window.ethereum }];
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [wallets, setWallets] = useState<WalletOption[]>([]);
  const [provider, setProvider] = useState<EthereumProvider | null>(null);
  const [address, setAddress] = useState<Address | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [ethBalance, setEthBalance] = useState<bigint | null>(null);
  const [wethBalance, setWethBalance] = useState<bigint | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const discovered = new Map<string, WalletOption>();
    const onAnnounce = (event: CustomEvent<Eip6963ProviderDetail>) => {
      const detail = event.detail;
      discovered.set(detail.info.uuid, {
        id: detail.info.uuid,
        name: detail.info.name,
        icon: detail.info.icon,
        provider: detail.provider,
      });
      setWallets([...discovered.values()]);
    };
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    const timer = window.setTimeout(() => {
      setWallets((current) => (current.length ? current : fallbackWallets()));
    }, 250);
    return () => {
      window.removeEventListener("eip6963:announceProvider", onAnnounce);
      window.clearTimeout(timer);
    };
  }, []);

  const refreshBalances = useCallback(async () => {
    if (!address) {
      setEthBalance(null);
      setWethBalance(null);
      return;
    }
    const balances = await readBalances(address);
    setEthBalance(balances.eth);
    setWethBalance(balances.weth);
  }, [address]);

  const attach = useCallback(async (nextProvider: EthereumProvider, requestAccounts: boolean) => {
    const method = requestAccounts ? "eth_requestAccounts" : "eth_accounts";
    const accounts = (await nextProvider.request({ method })) as string[];
    const nextAddress = (accounts[0] ?? null) as Address | null;
    const nextChain = Number(await nextProvider.request({ method: "eth_chainId" }));
    setProvider(nextProvider);
    setAddress(nextAddress);
    setChainId(Number.isFinite(nextChain) ? nextChain : null);
    if (nextAddress) localStorage.setItem(SESSION_KEY, "1");
  }, []);

  useEffect(() => {
    if (!wallets.length || localStorage.getItem(SESSION_KEY) !== "1") return;
    const preferred = wallets[0];
    if (!preferred) return;
    void attach(preferred.provider, false).catch(() => {
      localStorage.removeItem(SESSION_KEY);
    });
  }, [attach, wallets]);

  useEffect(() => {
    if (!provider) return;
    const onAccounts = (accounts: unknown) => {
      const list = Array.isArray(accounts) ? (accounts as string[]) : [];
      setAddress((list[0] as Address | undefined) ?? null);
    };
    const onChain = (next: unknown) => {
      setChainId(typeof next === "string" ? Number(next) : Number(next));
    };
    const onDisconnect = () => {
      setAddress(null);
      setProvider(null);
      localStorage.removeItem(SESSION_KEY);
    };
    provider.on?.("accountsChanged", onAccounts);
    provider.on?.("chainChanged", onChain);
    provider.on?.("disconnect", onDisconnect);
    return () => {
      provider.removeListener?.("accountsChanged", onAccounts);
      provider.removeListener?.("chainChanged", onChain);
      provider.removeListener?.("disconnect", onDisconnect);
    };
  }, [provider]);

  useEffect(() => {
    void refreshBalances().catch(() => undefined);
  }, [refreshBalances, chainId]);

  const connect = useCallback(
    async (walletId?: string) => {
      setConnecting(true);
      setError(null);
      try {
        const selected =
          wallets.find((item) => item.id === walletId) ?? wallets[0] ?? fallbackWallets()[0];
        if (!selected) {
          throw new Error("No browser wallet found. Install MetaMask or Rabby, then try again.");
        }
        await attach(selected.provider, true);
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setConnecting(false);
      }
    },
    [attach, wallets],
  );

  const disconnect = useCallback(() => {
    setAddress(null);
    setProvider(null);
    setEthBalance(null);
    setWethBalance(null);
    localStorage.removeItem(SESSION_KEY);
  }, []);

  const switchToGiwa = useCallback(async () => {
    if (!provider) {
      setError("Connect a wallet before switching networks.");
      return;
    }
    setError(null);
    try {
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: GIWA_CHAIN_ID_HEX }],
      });
    } catch (err) {
      const code = typeof err === "object" && err && "code" in err ? Number((err as { code: number }).code) : 0;
      if (code === 4902 || code === -32603) {
        await provider.request({
          method: "wallet_addEthereumChain",
          params: [
            {
              chainId: GIWA_CHAIN_ID_HEX,
              chainName: "GIWA Sepolia",
              nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
              rpcUrls: [GIWA_RPC_URL],
              blockExplorerUrls: [GIWA_EXPLORER_URL],
            },
          ],
        });
      } else {
        setError(errorMessage(err));
        return;
      }
    }
    const nextChain = Number(await provider.request({ method: "eth_chainId" }));
    setChainId(nextChain);
    if (nextChain !== GIWA_CHAIN_ID) {
      setError("Wallet is still not on GIWA Sepolia (chain ID 91342).");
    }
  }, [provider]);

  const wallet = useMemo(() => {
    if (!provider || !address) return null;
    return walletClientFrom(provider, address);
  }, [provider, address]);

  const value: WalletState = {
    wallets,
    address,
    chainId,
    ethBalance,
    wethBalance,
    connecting,
    error,
    wallet,
    provider,
    connect,
    disconnect,
    switchToGiwa,
    refreshBalances,
    isGiwa: chainId === GIWA_CHAIN_ID,
  };

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet() {
  const value = useContext(WalletContext);
  if (!value) throw new Error("WalletProvider missing");
  return value;
}

export async function readGiwaBlock() {
  return publicClient.getBlockNumber();
}
