import {
  AMMORA_PROTOCOL_TRADING_FEE_SHARE_BPS,
  previewAmmoraLaunchFeeDistribution,
  type AmmoraV4Config,
} from "@ammora-protocol/sdk";
import { FEE_PRESETS } from "./deployment";

export type FeeBreakdownView = {
  tradeFeeBps: number;
  protocolShareBps: number;
  creatorShareOfNonProtocolBps: number;
  partnerShareOfNonProtocolBps: number;
  protocolFee: bigint;
  creatorFee: bigint;
  partnerFee: bigint;
  totalFee: bigint;
};

export function feePercentToBps(percent: number): number {
  return Math.round(percent * 100);
}

export function isSupportedFeeBps(bps: number): boolean {
  return Number.isInteger(bps) && bps > 0 && bps <= 1000;
}

export function supportedFeePresets() {
  return FEE_PRESETS.filter((preset) => isSupportedFeeBps(preset.bps));
}

export function describeFeeSplit(config: Pick<AmmoraV4Config, "cliffFeeBps" | "creatorShareOfNonProtocolBps">, sampleFee = 10_000n): FeeBreakdownView {
  const split = previewAmmoraLaunchFeeDistribution(
    sampleFee,
    config.creatorShareOfNonProtocolBps,
    false,
  );
  return {
    tradeFeeBps: config.cliffFeeBps,
    protocolShareBps: AMMORA_PROTOCOL_TRADING_FEE_SHARE_BPS,
    creatorShareOfNonProtocolBps: config.creatorShareOfNonProtocolBps,
    partnerShareOfNonProtocolBps: 10_000 - config.creatorShareOfNonProtocolBps,
    protocolFee: split.protocolFeeGross,
    creatorFee: split.creatorFee,
    partnerFee: split.partnerFee,
    totalFee: split.totalFee,
  };
}

export function quoteFeeBreakdown(
  feeAmount: bigint,
  creatorShareOfNonProtocolBps: number,
): FeeBreakdownView {
  const split = previewAmmoraLaunchFeeDistribution(feeAmount, creatorShareOfNonProtocolBps, false);
  return {
    tradeFeeBps: 0,
    protocolShareBps: AMMORA_PROTOCOL_TRADING_FEE_SHARE_BPS,
    creatorShareOfNonProtocolBps,
    partnerShareOfNonProtocolBps: 10_000 - creatorShareOfNonProtocolBps,
    protocolFee: split.protocolFeeGross,
    creatorFee: split.creatorFee,
    partnerFee: split.partnerFee,
    totalFee: split.totalFee,
  };
}
