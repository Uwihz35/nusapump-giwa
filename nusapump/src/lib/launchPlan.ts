import {
  assertAmmoraV4Config,
  buildCreateAmmoraV4Launch,
  getAmmoraV4ConfigAtBlock,
  getAmmoraV4PredictedLaunchAtBlock,
  planCreateAmmoraV4Config,
  type AmmoraTransaction,
  type AmmoraV4Config,
  type AmmoraV4Segment,
} from "@ammora-protocol/sdk";
import { type Address, type Hex } from "viem";
import { publicClient } from "./client";
import {
  BLOCKED_CONFIG_HASH,
  BLOCKED_CONFIG_ID,
  LAUNCH,
  TEMPLATE_CONFIG_ID,
} from "./deployment";
import { confirmedBlock, verifyDeployment } from "./market";
import { encodeMetadataUri } from "./metadata";
import { describeFeeSplit, isSupportedFeeBps } from "./fees";

export type LaunchDraft = {
  name: string;
  symbol: string;
  description: string;
  image: string;
  feeBps: number;
  partnerRecipient: Address;
  leftoverReceiver: Address;
  existingConfigId?: bigint;
};

export type LaunchPreview = {
  mode: "new-config" | "existing-config";
  asOfBlock: bigint;
  templateConfigId: bigint;
  configId: bigint;
  configHash?: Hex;
  name: string;
  symbol: string;
  config: AmmoraV4Config;
  segments: readonly AmmoraV4Segment[];
  metadataUri: string;
  fee: ReturnType<typeof describeFeeSplit>;
  predicted?: { token: Address; curve: Address };
  steps: Array<{
    id: "register-config" | "create-launch";
    title: string;
    transaction: AmmoraTransaction;
    value: bigint;
  }>;
};

function assertLaunchableConfig(configId: bigint, configHash: Hex) {
  if (
    configId === BLOCKED_CONFIG_ID &&
    configHash.toLowerCase() === BLOCKED_CONFIG_HASH
  ) {
    throw new Error("Config #6 is blocked for new launches because it cannot fund graduation.");
  }
}

export async function previewLaunch(draft: LaunchDraft, account: Address): Promise<LaunchPreview> {
  const name = draft.name.trim();
  const symbol = draft.symbol.trim().toUpperCase();
  if (name.length < 2 || name.length > 32) throw new Error("Token name must be 2–32 characters.");
  if (!/^[A-Z0-9]{2,11}$/.test(symbol)) throw new Error("Symbol must be 2–11 letters or numbers.");
  if (!isSupportedFeeBps(draft.feeBps)) {
    throw new Error("Choose a trading fee between 0.01% and 10%.");
  }

  const asOfBlock = await verifyDeployment(await confirmedBlock());
  const metadataUri = encodeMetadataUri({
    name,
    symbol,
    description: draft.description.trim(),
    image: draft.image.trim() || undefined,
  });

  if (draft.existingConfigId !== undefined) {
    const snapshot = await getAmmoraV4ConfigAtBlock(
      publicClient,
      LAUNCH.configRegistry,
      draft.existingConfigId,
      asOfBlock,
    );
    assertLaunchableConfig(snapshot.configId, snapshot.configHash);
    if (!snapshot.enabled) throw new Error(`Config #${snapshot.configId} is disabled.`);
    const predicted = await getAmmoraV4PredictedLaunchAtBlock(
      publicClient,
      LAUNCH.factory,
      account,
      snapshot.configId,
      metadataUri,
      asOfBlock,
    );
    const launchTx = buildCreateAmmoraV4Launch(
      {
        name,
        symbol,
        metadataURI: metadataUri,
        creatorMetadataURI: metadataUri,
        tokenDecimals: snapshot.config.tokenDecimals,
      },
      snapshot.configId,
      snapshot.config.poolCreationFee,
    );
    return {
      mode: "existing-config",
      asOfBlock,
      templateConfigId: snapshot.configId,
      configId: snapshot.configId,
      configHash: snapshot.configHash,
      name,
      symbol,
      config: snapshot.config,
      segments: snapshot.segments,
      metadataUri,
      fee: describeFeeSplit(snapshot.config),
      predicted,
      steps: [
        {
          id: "create-launch",
          title: "Create token and bonding curve",
          transaction: { to: LAUNCH.factory, data: launchTx.data, value: launchTx.value },
          value: launchTx.value,
        },
      ],
    };
  }

  const template = await getAmmoraV4ConfigAtBlock(
    publicClient,
    LAUNCH.configRegistry,
    TEMPLATE_CONFIG_ID,
    asOfBlock,
  );
  assertLaunchableConfig(template.configId, template.configHash);
  if (!template.enabled) throw new Error(`Template Config #${TEMPLATE_CONFIG_ID} is disabled.`);

  const config: AmmoraV4Config = {
    ...template.config,
    partnerRecipient: draft.partnerRecipient,
    leftoverReceiver: draft.leftoverReceiver,
    cliffFeeBps: draft.feeBps,
    postMigrationFeeBps: draft.feeBps,
    liquidityDistribution: {
      ...template.config.liquidityDistribution,
      partner: draft.partnerRecipient,
    },
  };
  assertAmmoraV4Config(config, template.segments);

  const configPlan = await planCreateAmmoraV4Config(
    publicClient,
    LAUNCH.configRegistry,
    config,
    template.segments,
    account,
    account,
  );

  return {
    mode: "new-config",
    asOfBlock,
    templateConfigId: template.configId,
    configId: configPlan.simulatedConfigId,
    configHash: configPlan.simulatedConfigHash,
    name,
    symbol,
    config,
    segments: template.segments,
    metadataUri,
    fee: describeFeeSplit(config),
    steps: [
      {
        id: "register-config",
        title: "Register NusaPump launch policy",
        transaction: configPlan.transaction,
        value: configPlan.transaction.value ?? 0n,
      },
      {
        id: "create-launch",
        title: "Create token and bonding curve",
        transaction: {
          to: LAUNCH.factory,
          ...buildCreateAmmoraV4Launch(
            {
              name,
              symbol,
              metadataURI: metadataUri,
              creatorMetadataURI: metadataUri,
              tokenDecimals: config.tokenDecimals,
            },
            configPlan.simulatedConfigId,
            config.poolCreationFee,
          ),
        },
        value: config.poolCreationFee,
      },
    ],
  };
}

export async function rebuildLaunchStep(
  preview: LaunchPreview,
  account: Address,
  confirmedConfigId?: bigint,
): Promise<LaunchPreview> {
  const asOfBlock = await confirmedBlock();
  const configId = confirmedConfigId ?? preview.configId;
  const snapshot = await getAmmoraV4ConfigAtBlock(
    publicClient,
    LAUNCH.configRegistry,
    configId,
    asOfBlock,
  );
  assertLaunchableConfig(snapshot.configId, snapshot.configHash);
  if (!snapshot.enabled) throw new Error(`Config #${snapshot.configId} is disabled.`);
  const predicted = await getAmmoraV4PredictedLaunchAtBlock(
    publicClient,
    LAUNCH.factory,
    account,
    configId,
    preview.metadataUri,
    asOfBlock,
  );
  const launch = buildCreateAmmoraV4Launch(
    {
      name: preview.name,
      symbol: preview.symbol,
      metadataURI: preview.metadataUri,
      creatorMetadataURI: preview.metadataUri,
      tokenDecimals: snapshot.config.tokenDecimals,
    },
    configId,
    snapshot.config.poolCreationFee,
  );
  return {
    ...preview,
    mode: "existing-config",
    asOfBlock,
    configId,
    configHash: snapshot.configHash,
    predicted,
    steps: [
      {
        id: "create-launch",
        title: "Create token and bonding curve",
        transaction: { to: LAUNCH.factory, data: launch.data, value: launch.value },
        value: launch.value,
      },
    ],
  };
}
