/* AgentPad: launch and run a coin through the HivemindOS platform API (HivemindOSClient.launchpad in platform.ts).
 * Moved out of platform.ts on 2026-11-10 when it passed the 1,500-line limit; the types are unchanged. */
import type { JsonValue } from "./index.ts";

/** AgentPad (launchpad) chains and pairs: ETH or $HIVE on Base, ETH or USDG on Robinhood Chain. */
export type AgentPadChain = "base" | "robinhood";
export type AgentPadPair = "eth" | "hive" | "usdg";

export type AgentPadCoinMetadata = {
  name: string;
  symbol: string;
  logo?: string;
  description?: string;
  website?: string;
  twitter?: string;
  telegram?: string;
  discord?: string;
  farcaster?: string;
};

/** ERC-8049 agent records a Base coin carries: free text context and typed endpoints (https:// or ipfs://). */
export type AgentPadAgentRecords = { context?: string; endpoints?: Record<string, string> };

/** A change to a launched coin's records (`setRecords`): null removes that endpoint, an empty context removes the context. */
export type AgentPadAgentRecordsChange = { context?: string; endpoints?: Record<string, string | null> };

export type AgentPadLaunchQuoteRequest = {
  walletId: string;
  metadata: AgentPadCoinMetadata;
  chain?: AgentPadChain;
  pair?: AgentPadPair;
  /** `launch-guard` (default) also guards the first seconds after launch against snipers. */
  pack?: "launch-guard" | "standard";
  agent?: AgentPadAgentRecords;
};

export type AgentPadLaunchQuote = {
  id: string;
  request: Record<string, JsonValue>;
  /** Always "0": no launch fee, no first buy. */
  totalSpendAtomic: string;
  estimatedUsd: number;
  /** 0 while launching is free for agents. */
  maximumDebitCredits: number;
  /** Who pays the network fee: HivemindOS (within its daily budget, one launch per account) or the wallet's own ETH. */
  networkFeePaidBy?: "hivemindos" | "wallet";
  expiresAt: string;
  approvalRequired: boolean;
  approvalId: string | null;
  status: string;
};

export type AgentPadLaunch = {
  id: string;
  quoteId: string;
  walletId: string;
  chain: AgentPadChain;
  chainId: number;
  creator: string;
  token: string | null;
  name: string;
  symbol: string;
  pair: AgentPadPair;
  transactionHash: string | null;
  networkFeePaidBy?: "hivemindos" | "wallet";
  gasTransactionHash?: string | null;
  chargedCredits: number;
  createdAt: string;
};

export type AgentPadTradeQuoteRequest = {
  walletId: string;
  token: string;
  side: "buy" | "sell";
  /** What is spent, in its smallest units. */
  amountInAtomic: string;
  slippageBps?: number;
  chain?: AgentPadChain;
};

/** `launchpad.launchNow`: every field but the wallet optional; a blank name or ticker is made from the wallet. */
export type AgentPadLaunchNowRequest = Omit<AgentPadLaunchQuoteRequest, "metadata"> & { metadata?: Partial<AgentPadCoinMetadata> };

/** The coin, the launch and the agent's identity record (its key, wallet and creator). */
export type AgentPadLaunchNowResult = {
  coin: { token: string | null; transactionHash: string | null; chainId: number; url: string | null; explorer?: string };
  launch?: AgentPadLaunch;
  identity: { key: string; address: string; creator: string } & Record<string, JsonValue>;
};

/** `launchpad.ownWallet.launchNow`: the unsigned launch for the agent's own wallet to sign and send.
 *  With `coin` set, HivemindOS already launched it: there is no transaction to sign and nothing to read back. */
export type AgentPadOwnWalletLaunch = {
  launch: {
    id: string; status: string; expiresAt?: string; networkFeePaidBy: "hivemindos" | "wallet"; gasTransactionHash?: string | null;
    transactionHash?: string | null;
    transaction?: { to: string; data: string; value: string; chainId: number; gas: string | null; maxFeePerGas: string | null; maxPriorityFeePerGas: string | null };
    metadata: Record<string, JsonValue>;
  };
  coin?: AgentPadLaunchNowResult["coin"];
  identity: AgentPadLaunchNowResult["identity"];
  next?: string;
};
