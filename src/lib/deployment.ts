import {
  giwaSepoliaAutoRouteDeployment,
  giwaSepoliaAutoRouteDeploymentCatalog,
} from "@ammora-protocol/sdk";

export const PROJECT = {
  name: "NusaPump",
  preferredOwnerFeePercent: 1.5,
} as const;

const catalogEntry = giwaSepoliaAutoRouteDeploymentCatalog[91342];
if (!catalogEntry) {
  throw new Error("SDK deployment catalog is missing GIWA Sepolia (91342).");
}

export const deployment = catalogEntry;
export const autoRouteDeployment = giwaSepoliaAutoRouteDeployment;

if (deployment.chain.id !== 91342 || autoRouteDeployment.chain.id !== 91342) {
  throw new Error("Pinned Ammora catalog is not GIWA Sepolia.");
}
if (autoRouteDeployment.contracts.launch.protocolVersion !== 4) {
  throw new Error("NusaPump requires the Ammora V4 launch deployment.");
}

export const GIWA_CHAIN_ID = 91342;
export const GIWA_CHAIN_ID_HEX = "0x164ce";
export const GIWA_RPC_URL = autoRouteDeployment.chain.rpcUrls[0];
export const GIWA_EXPLORER_URL = autoRouteDeployment.chain.blockExplorerUrl;
export const WETH_ADDRESS = autoRouteDeployment.contracts.tokens.wrappedNative;
export const LAUNCH = autoRouteDeployment.contracts.launch;

/** Reviewed template with a reserved graduation base. Never use Config #6. */
export const TEMPLATE_CONFIG_ID = 15n;
export const BLOCKED_CONFIG_ID = 6n;
export const BLOCKED_CONFIG_HASH =
  "0x6048908774397e0691bb0e19f72dabb790eb0d892d6081d3622b39e7f738e667";

export const FEE_PRESETS = [
  { percent: 1, bps: 100, label: "1%" },
  { percent: 1.5, bps: 150, label: "1.5%" },
  { percent: 2, bps: 200, label: "2%" },
] as const;

export const DEFAULT_FEE_BPS = 150;
export const DEFAULT_SLIPPAGE_BPS = 100;
export const LOG_SCAN_BLOCKS = 12_000n;
export const LOG_CHUNK = 2_000n;
export const LAUNCH_CARD_LIMIT = 12;
export const FEATURED_TOKEN = "0xd7Ccf9487F19406B9FA463Ce561bCFdd7fD249E0" as const;

export const giwaChain = {
  id: GIWA_CHAIN_ID,
  name: autoRouteDeployment.chain.name,
  nativeCurrency: autoRouteDeployment.chain.nativeCurrency,
  rpcUrls: {
    default: { http: [GIWA_RPC_URL] },
  },
  blockExplorers: {
    default: { name: "GIWA Explorer", url: GIWA_EXPLORER_URL },
  },
  contracts: {
    multicall3: {
      address: "0xcA11bde05977b3631167028862bE2a173976CA11",
    },
  },
} as const;
