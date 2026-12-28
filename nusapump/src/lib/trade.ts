import {
  classifyAmmoraV4ExactInputFill,
  parseAmmoraV4MigratedReceipt,
  parseAmmoraV4SwapReceipt,
  type AmmoraTransaction,
} from "@ammora-protocol/sdk";
import { erc20Abi, type Address, type Hex } from "viem";
import { publicClient } from "./client";
import { WETH_ADDRESS } from "./deployment";
import { quoteFeeBreakdown } from "./fees";
import { confirmedBlock, getCurveClient, loadLaunch, type LaunchDetail } from "./market";

export type TradeSide = "buy" | "sell";

export type TradePreview = {
  side: TradeSide;
  launch: LaunchDetail;
  amountIn: bigint;
  amountOut: bigint;
  minimumAmountOut: bigint;
  fee: bigint;
  feeBreakdown: ReturnType<typeof quoteFeeBreakdown>;
  priceImpactBps: number | null;
  fillKind: string;
  allowPartialFill: boolean;
  refundableAmountIn: bigint;
  approval?: { token: Address; spender: Address; amount: bigint };
  transaction: AmmoraTransaction;
  deadline: bigint;
  asOfBlock: bigint;
  warning?: string;
};

function priceImpactBps(spotOut: bigint, spotIn: bigint, amountOut: bigint, amountIn: bigint): number | null {
  if (spotOut <= 0n || spotIn <= 0n || amountIn <= 0n) return null;
  const spot = (spotOut * 10n ** 18n) / spotIn;
  const executed = (amountOut * 10n ** 18n) / amountIn;
  if (spot === 0n) return null;
  const delta = spot > executed ? spot - executed : 0n;
  return Number((delta * 10_000n) / spot);
}

export async function previewTrade(input: {
  token: Address;
  side: TradeSide;
  amountIn: bigint;
  slippageBps: number;
  account: Address;
}): Promise<TradePreview> {
  if (input.amountIn <= 0n) throw new Error("Enter an amount greater than zero.");
  const launch = await loadLaunch(input.token);
  if (launch.blockedConfig) {
    throw new Error("This launch uses blocked Config #6 and cannot be traded safely.");
  }
  if (launch.status === 2) {
    throw new Error("The curve is ready to migrate. Complete graduation before trading again.");
  }
  if (launch.status === 3) {
    throw new Error("This token has graduated. Curve trading is closed; use the canonical pool.");
  }
  if (launch.status !== 1) {
    throw new Error("This curve is not active.");
  }

  const asOfBlock = await confirmedBlock();
  const client = getCurveClient(launch.curve);
  const baseForQuote = input.side === "sell";
  const quote = await client.quoteExactInputAtBlock(input.amountIn, baseForQuote, asOfBlock);
  const fill = classifyAmmoraV4ExactInputFill(quote, baseForQuote);
  if (fill.kind === "terminal-dust" || quote.amountOut === 0n) {
    throw new Error("This amount would return zero at the end of the curve. Choose a smaller trade.");
  }
  if (fill.kind === "partial" && input.side === "sell") {
    throw new Error("Partial sells are disabled. Enter a smaller amount.");
  }

  const spotIn = input.side === "buy" ? 10n ** 15n : 10n ** BigInt(Math.max(launch.decimals - 3, 0));
  let impact: number | null = null;
  try {
    const spot = await client.quoteExactInputAtBlock(spotIn, baseForQuote, asOfBlock);
    impact = priceImpactBps(spot.amountOut, spot.amountIn, quote.amountOut, quote.amountIn);
  } catch {
    impact = null;
  }

  const deadline = BigInt(Math.floor(Date.now() / 1000) + 20 * 60);
  const plan = await client.planSwapExactInput({
    includedAmountIn: input.amountIn,
    baseForQuote,
    allowPartialFill: fill.allowPartialFill,
    slippageBps: input.slippageBps,
    recipient: input.account,
    deadline,
  });

  const tokenIn = input.side === "buy" ? launch.state.quoteToken : launch.token;
  const allowance = await publicClient.readContract({
    address: tokenIn,
    abi: erc20Abi,
    functionName: "allowance",
    args: [input.account, plan.approvalRequirement.spender],
  });

  let warning: string | undefined;
  if (fill.kind === "graduation-boundary") {
    warning = "This buy reaches the graduation boundary. Unused input stays in the wallet, then migration is a separate transaction.";
  }

  return {
    side: input.side,
    launch,
    amountIn: input.amountIn,
    amountOut: plan.quote.amountOut,
    minimumAmountOut: plan.quote.minimumAmountOut,
    fee: plan.quote.fee,
    feeBreakdown: quoteFeeBreakdown(plan.quote.fee, launch.config.config.creatorShareOfNonProtocolBps),
    priceImpactBps: impact,
    fillKind: fill.kind,
    allowPartialFill: fill.allowPartialFill,
    refundableAmountIn: fill.refundableAmountIn,
    approval:
      allowance < plan.approvalRequirement.amount
        ? {
            token: plan.approvalRequirement.token,
            spender: plan.approvalRequirement.spender,
            amount: plan.approvalRequirement.amount,
          }
        : undefined,
    transaction: plan.transaction,
    deadline,
    asOfBlock,
    warning,
  };
}

export async function previewWrap(amount: bigint): Promise<AmmoraTransaction> {
  if (amount <= 0n) throw new Error("Enter a WETH wrap amount.");
  return {
    to: WETH_ADDRESS,
    data: "0xd0e30db0",
    value: amount,
  };
}

export async function previewMigrate(curve: Address): Promise<{
  transaction: AmmoraTransaction;
  asOfBlock: bigint;
}> {
  const asOfBlock = await confirmedBlock();
  const client = getCurveClient(curve);
  const progress = await client.getMigrationProgressAtBlock(asOfBlock);
  if (progress.migrated) throw new Error("This curve is already migrated.");
  if (!progress.ready) throw new Error("The curve has not reached its graduation target.");
  return client.planMigrateAtBlock(asOfBlock);
}

export async function readBalances(account: Address, token?: Address) {
  const [eth, weth, tokenBalance] = await Promise.all([
    publicClient.getBalance({ address: account }),
    publicClient.readContract({
      address: WETH_ADDRESS,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [account],
    }),
    token
      ? publicClient.readContract({
          address: token,
          abi: erc20Abi,
          functionName: "balanceOf",
          args: [account],
        })
      : Promise.resolve(0n),
  ]);
  return { eth, weth, tokenBalance };
}

export function parseSwapReceipt(receipt: Parameters<typeof parseAmmoraV4SwapReceipt>[0], curve: Address) {
  return parseAmmoraV4SwapReceipt(receipt, curve);
}

export function parseMigratedReceipt(receipt: Parameters<typeof parseAmmoraV4MigratedReceipt>[0], curve: Address) {
  return parseAmmoraV4MigratedReceipt(receipt, curve);
}

export type { Hex };
