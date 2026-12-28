import { gasWithinCap } from "@ammora-protocol/sdk";
import { encodeFunctionData, erc20Abi, type Address, type Hex, type WalletClient } from "viem";
import { publicClient } from "./client";
import { GIWA_CHAIN_ID } from "./deployment";

export async function sendReviewedTransaction(
  wallet: WalletClient,
  account: Address,
  transaction: { to: Address; data: Hex; value?: bigint },
): Promise<Hex> {
  const chainId = await wallet.getChainId();
  if (chainId !== GIWA_CHAIN_ID) {
    throw new Error("Switch to GIWA Sepolia before signing.");
  }
  const estimate = await publicClient.estimateGas({
    account,
    to: transaction.to,
    data: transaction.data,
    value: transaction.value ?? 0n,
  });
  return wallet.sendTransaction({
    account,
    chain: wallet.chain,
    to: transaction.to,
    data: transaction.data,
    value: transaction.value ?? 0n,
    gas: gasWithinCap(estimate),
  });
}

export async function sendApproval(
  wallet: WalletClient,
  account: Address,
  token: Address,
  spender: Address,
  amount: bigint,
): Promise<Hex> {
  return sendReviewedTransaction(wallet, account, {
    to: token,
    data: encodeFunctionData({
      abi: erc20Abi,
      functionName: "approve",
      args: [spender, amount],
    }),
  });
}

export async function waitForSuccess(hash: Hex) {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") {
    throw new Error(`Transaction ${hash} reverted.`);
  }
  return receipt;
}
