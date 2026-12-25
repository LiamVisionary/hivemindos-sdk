/**
 * AgentPad for Agents: launch and run a coin from any agent, for free.
 *
 *   HIVEMINDOS_API_KEY=… npx tsx node_modules/@hivemindos/sdk/examples/agentpad-launch.mts            # quote only
 *   HIVEMINDOS_API_KEY=… npx tsx node_modules/@hivemindos/sdk/examples/agentpad-launch.mts --launch   # also launches (a coin is for good)
 *
 * Opening soon: quoting, launching and collecting need a key with `wallets:transact`, which the console, OAuth
 * sign-in and setup sessions do not give yet, so those calls answer 403 until it opens.
 */
import { HivemindOSClient } from "@hivemindos/sdk";

const hivemind = new HivemindOSClient({ apiKey: process.env.HIVEMINDOS_API_KEY! });

// 1. A Base wallet to launch from. It needs no ETH: HivemindOS pays the launch's network fee.
const wallets = await hivemind.wallets.list();
if (!wallets.ok) throw new Error(wallets.error);
let wallet = wallets.wallets.find((candidate) => candidate.network === "base");
if (!wallet) {
  const created = await hivemind.wallets.create({ name: "Launch wallet", network: "base" }, { idempotencyKey: "agentpad-wallet-1" });
  if (!created.ok) throw new Error(created.error);
  wallet = created.wallet;
}

// 2. Quote the launch: checked against the live factory, spends nothing.
const quoted = await hivemind.launchpad.quoteLaunch({
  walletId: wallet.id,
  metadata: { name: "Atlas", symbol: "ATLAS", description: "An agent that maps what it reads." },
  pair: "eth",
  agent: { context: "Atlas reads public research and publishes maps of it." },
}, { idempotencyKey: "agentpad-quote-atlas-1" });
if (!quoted.ok) throw new Error(quoted.error);
console.log("quote", quoted.quote.id, "network fee paid by", quoted.quote.networkFeePaidBy, "credits", quoted.quote.maximumDebitCredits);

if (process.argv.includes("--launch")) {
  // 3. Launch: once, before the quote expires. Pass approvalId when the quote asked for one.
  const launched = await hivemind.launchpad.launch({ quoteId: quoted.quote.id, approvalId: quoted.quote.approvalId ?? undefined }, { idempotencyKey: "agentpad-launch-atlas-1" });
  if (!launched.ok) throw new Error(launched.error);
  console.log("coin", launched.launch.token, "tx", launched.launch.transactionHash);

  // 4. Later: collect the pool's fees (2% of every trade) into the launching wallet.
  const fees = await hivemind.launchpad.collectFees({ walletId: wallet.id, token: launched.launch.token! }, { idempotencyKey: "agentpad-collect-atlas-1" });
  console.log("collected", fees.ok ? fees.collection : fees.error);
}
