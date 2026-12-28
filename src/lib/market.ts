import {
  AmmoraV4LaunchCurveClient,
  ammoraLaunchFactoryV4Abi,
  getAmmoraV4ConfigAtBlock,
  verifyAmmoraV4CoreAtBlock,
  type AmmoraV4ConfigSnapshot,
  type AmmoraV4LaunchCurveState,
} from "@ammora-protocol/sdk";
import { erc20Abi, parseAbiItem, zeroAddress, type Address, type Hex } from "viem";
import { publicClient } from "./client";
import {
  BLOCKED_CONFIG_HASH,
  BLOCKED_CONFIG_ID,
  FEATURED_TOKEN,
  LAUNCH,
  LAUNCH_CARD_LIMIT,
  LOG_CHUNK,
  LOG_SCAN_BLOCKS,
} from "./deployment";
import { resolveMetadata, type TokenMetadata } from "./metadata";

export type LaunchCard = {
  token: Address;
  curve: Address;
  creator: Address;
  configId: bigint;
  configHash: Hex;
  metadataUri: string;
  name: string;
  symbol: string;
  image?: string;
  status: number;
  quoteReserve: bigint;
  migrationQuoteThreshold: bigint;
  progressBps: number;
  currentFeeBps: number;
  canonicalPool: Address;
  createdBlock?: bigint;
  source: "data-api" | "chain";
};

export type LaunchDetail = LaunchCard & {
  state: AmmoraV4LaunchCurveState;
  config: AmmoraV4ConfigSnapshot;
  decimals: number;
  metadata: TokenMetadata;
  asOfBlock: bigint;
  blockedConfig: boolean;
};

type LaunchLog = {
  token: Address;
  curve: Address;
  creator: Address;
  configId: bigint;
  configHash: Hex;
  metadataUri: string;
  createdBlock: bigint;
};

const erc20NameAbi = erc20Abi;
const launchCreatedEvent = parseAbiItem(
  "event LaunchCreated(address indexed token, address indexed curve, address indexed creator, uint256 configId, bytes32 configHash, uint16 protocolVersion, string metadataURI)",
);

let verifiedBlock: bigint | null = null;
let launchCache: { at: number; result: Awaited<ReturnType<typeof readLaunchList>> } | null = null;
let listInFlight: Promise<Awaited<ReturnType<typeof readLaunchList>>> | null = null;
const launchIndex = new Map<string, LaunchLog>();
const detailInFlight = new Map<string, Promise<LaunchDetail>>();

function curveClient(curve: Address) {
  return new AmmoraV4LaunchCurveClient(publicClient, curve, {
    launchFactory: LAUNCH.factory,
    feePolicy: LAUNCH.feePolicy,
  });
}

export async function confirmedBlock(): Promise<bigint> {
  const latest = await publicClient.getBlockNumber();
  return latest > 12n ? latest - 12n : latest;
}

export async function verifyDeployment(blockNumber?: bigint) {
  const asOfBlock = blockNumber ?? (await confirmedBlock());
  if (verifiedBlock === asOfBlock) return asOfBlock;
  await verifyAmmoraV4CoreAtBlock(
    publicClient,
    {
      configRegistry: LAUNCH.configRegistry,
      launchFactory: LAUNCH.factory,
      graduationAdapter: LAUNCH.graduationAdapter,
      feePolicy: LAUNCH.feePolicy,
    },
    asOfBlock,
  );
  verifiedBlock = asOfBlock;
  return asOfBlock;
}

async function readTokenIdentity(token: Address) {
  const [name, symbol, decimals] = await Promise.all([
    publicClient.readContract({ address: token, abi: erc20NameAbi, functionName: "name" }),
    publicClient.readContract({ address: token, abi: erc20NameAbi, functionName: "symbol" }),
    publicClient.readContract({ address: token, abi: erc20NameAbi, functionName: "decimals" }),
  ]);
  return { name, symbol, decimals };
}

function progressFromState(state: AmmoraV4LaunchCurveState) {
  if (state.status >= 2) return 10_000;
  if (state.migrationQuoteThreshold <= 0n) return 0;
  return Math.min(10_000, Number((state.quoteReserve * 10_000n) / state.migrationQuoteThreshold));
}

async function cardFromCurve(
  token: Address,
  curve: Address,
  extras: Partial<LaunchCard>,
  blockNumber: bigint,
): Promise<LaunchCard> {
  const state = await curveClient(curve).getStateAtBlock(blockNumber);
  const identity = await readTokenIdentity(token);
  const metadata = extras.metadataUri ? await resolveMetadata(extras.metadataUri) : {};
  return {
    token,
    curve,
    creator: extras.creator ?? state.creator,
    configId: extras.configId ?? state.configId,
    configHash: extras.configHash ?? ("0x" as Hex),
    metadataUri: extras.metadataUri ?? "",
    name: metadata.name || identity.name,
    symbol: metadata.symbol || identity.symbol,
    image: metadata.image,
    status: state.status,
    quoteReserve: state.quoteReserve,
    migrationQuoteThreshold: state.migrationQuoteThreshold,
    progressBps: progressFromState(state),
    currentFeeBps: state.currentFeeBps,
    canonicalPool: state.canonicalPool,
    createdBlock: extras.createdBlock,
    source: extras.source ?? "chain",
  };
}

function rememberLaunch(item: LaunchLog) {
  launchIndex.set(item.token.toLowerCase(), item);
  launchIndex.set(item.curve.toLowerCase(), item);
}

async function scanFactoryLaunches(blockNumber: bigint, limit: number): Promise<LaunchLog[]> {
  const start = blockNumber > LOG_SCAN_BLOCKS ? blockNumber - LOG_SCAN_BLOCKS : 0n;
  const found: LaunchLog[] = [];
  const seen = new Set<string>();

  for (let to = blockNumber; to >= start && seen.size < limit; ) {
    const rawFrom = to + 1n > LOG_CHUNK ? to - LOG_CHUNK + 1n : 0n;
    const from = rawFrom < start ? start : rawFrom;
    const logs = await publicClient.getLogs({
      address: LAUNCH.factory,
      event: launchCreatedEvent,
      fromBlock: from,
      toBlock: to,
    });
    for (const log of [...logs].reverse()) {
      if (!log.args.token || !log.args.curve || !log.args.creator) continue;
      const key = log.args.token.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const item: LaunchLog = {
        token: log.args.token,
        curve: log.args.curve,
        creator: log.args.creator,
        configId: log.args.configId ?? 0n,
        configHash: log.args.configHash ?? ("0x" as Hex),
        metadataUri: log.args.metadataURI ?? "",
        createdBlock: log.blockNumber ?? 0n,
      };
      rememberLaunch(item);
      found.push(item);
      if (seen.size >= limit) break;
    }
    if (from === 0n || from <= start) break;
    to = from - 1n;
  }

  return found;
}

async function ensureFeaturedLaunch(blockNumber: bigint, items: LaunchLog[]) {
  if (items.some((item) => item.token.toLowerCase() === FEATURED_TOKEN.toLowerCase())) return items;
  try {
    const resolved = await resolveLaunchAddress(FEATURED_TOKEN);
    const featured: LaunchLog = {
      token: resolved.token,
      curve: resolved.curve,
      creator: zeroAddress,
      configId: 0n,
      configHash: "0x",
      metadataUri: "",
      createdBlock: blockNumber,
    };
    rememberLaunch(featured);
    return [featured, ...items];
  } catch {
    return items;
  }
}

async function readLaunchList() {
  const asOfBlock = await verifyDeployment();
  const scanned = await scanFactoryLaunches(asOfBlock, LAUNCH_CARD_LIMIT);
  const logs = await ensureFeaturedLaunch(asOfBlock, scanned);
  const items: LaunchCard[] = [];
  for (const item of logs.slice(0, LAUNCH_CARD_LIMIT)) {
    try {
      items.push(await cardFromCurve(item.token, item.curve, { ...item, source: "chain" }, asOfBlock));
    } catch {
      // Skip curves that cannot be authenticated at this snapshot.
    }
  }
  return {
    items,
    source: "chain" as const,
    asOfBlock,
    note: "Launches are read from the GIWA Sepolia factory. Paste a token or curve address to open any launch.",
  };
}

export async function listLaunches(): Promise<{
  items: LaunchCard[];
  source: "data-api" | "chain";
  asOfBlock: bigint;
  note?: string;
}> {
  if (launchCache && Date.now() - launchCache.at < 30_000) return launchCache.result;
  if (listInFlight) return listInFlight;
  listInFlight = readLaunchList()
    .then((result) => {
      launchCache = { at: Date.now(), result };
      return result;
    })
    .finally(() => {
      listInFlight = null;
    });
  return listInFlight;
}

export async function resolveLaunchAddress(input: Address): Promise<{ token: Address; curve: Address }> {
  const asToken = await publicClient
    .readContract({
      address: LAUNCH.factory,
      abi: ammoraLaunchFactoryV4Abi,
      functionName: "curveForToken",
      args: [input],
    })
    .catch(() => zeroAddress);
  if (asToken && asToken !== zeroAddress) return { token: input, curve: asToken };

  const asCurve = await publicClient
    .readContract({
      address: LAUNCH.factory,
      abi: ammoraLaunchFactoryV4Abi,
      functionName: "tokenForCurve",
      args: [input],
    })
    .catch(() => zeroAddress);
  if (asCurve && asCurve !== zeroAddress) return { token: asCurve, curve: input };

  throw new Error("That address is not a launch on the reviewed GIWA factory.");
}

async function findLaunchLog(token: Address, curve: Address, blockNumber: bigint) {
  const cached = launchIndex.get(token.toLowerCase()) ?? launchIndex.get(curve.toLowerCase());
  if (cached) return cached;
  const scanned = await scanFactoryLaunches(blockNumber, 48);
  return (
    scanned.find((item) => item.token.toLowerCase() === token.toLowerCase()) ??
    launchIndex.get(token.toLowerCase()) ??
    null
  );
}

async function readLaunch(address: Address): Promise<LaunchDetail> {
  const asOfBlock = await verifyDeployment();
  const { token, curve } = await resolveLaunchAddress(address);
  const client = curveClient(curve);
  const [state, progress, identity] = await Promise.all([
    client.getStateAtBlock(asOfBlock),
    client.getMigrationProgressAtBlock(asOfBlock),
    readTokenIdentity(token),
  ]);

  const factoryToken = await publicClient.readContract({
    address: LAUNCH.factory,
    abi: ammoraLaunchFactoryV4Abi,
    functionName: "tokenForCurve",
    args: [curve],
    blockNumber: asOfBlock,
  });
  if (factoryToken.toLowerCase() !== token.toLowerCase()) {
    throw new Error("Curve is not bound to the reviewed V4 factory.");
  }

  const config = await getAmmoraV4ConfigAtBlock(
    publicClient,
    LAUNCH.configRegistry,
    state.configId,
    asOfBlock,
  );

  const launchLog = await findLaunchLog(token, curve, asOfBlock);
  const metadataUri = launchLog?.metadataUri ?? "";
  const metadata = await resolveMetadata(metadataUri);
  const blockedConfig =
    state.configId === BLOCKED_CONFIG_ID &&
    config.configHash.toLowerCase() === BLOCKED_CONFIG_HASH;

  return {
    token,
    curve,
    creator: state.creator,
    configId: state.configId,
    configHash: config.configHash,
    metadataUri,
    name: metadata.name || identity.name,
    symbol: metadata.symbol || identity.symbol,
    image: metadata.image,
    status: state.status,
    quoteReserve: state.quoteReserve,
    migrationQuoteThreshold: state.migrationQuoteThreshold,
    progressBps: progress.progressBps,
    currentFeeBps: state.currentFeeBps,
    canonicalPool: progress.canonicalPool,
    createdBlock: launchLog?.createdBlock,
    source: "chain",
    state,
    config,
    decimals: identity.decimals,
    metadata,
    asOfBlock,
    blockedConfig,
  };
}

export async function loadLaunch(address: Address): Promise<LaunchDetail> {
  const key = address.toLowerCase();
  const pending = detailInFlight.get(key);
  if (pending) return pending;
  const request = readLaunch(address).finally(() => {
    detailInFlight.delete(key);
  });
  detailInFlight.set(key, request);
  return request;
}

export function getCurveClient(curve: Address) {
  return curveClient(curve);
}
