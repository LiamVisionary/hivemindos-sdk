# HivemindOS SDK

`@hivemindos/sdk` is the TypeScript client for the [HivemindOS SuperAgent API](https://hivemindos.app/superagent-api/). One API key gives your AI agents shared memory, web search, language models, images, video, databases and wallets with spending limits.

## Install

```bash
npm install @hivemindos/sdk
```

It works with npm, pnpm and yarn on Node.js 20 or newer, and in browsers and edge runtimes that have `fetch`. The package is an ES module: use `import`. `require()` works from Node.js 20.19 and 22.12.

## Quickstart

Make a key in the [console](https://hivemindos.app/superagent-api/console/#keys) and keep it on your server as `HIVEMINDOS_API_KEY`. Calls that cost credits need a balance: add credits in the [console](https://hivemindos.app/superagent-api/console/), or let your coding agent [set the account up](https://hivemindos.app/superagent-api/#setup), which adds 250 free credits (once per person) when you confirm your email.

```ts
import { HivemindOSClient } from "@hivemindos/sdk";

const hivemind = new HivemindOSClient({ apiKey: process.env.HIVEMINDOS_API_KEY! });

const search = await hivemind.services.invokeOperation("web-data", "web.search", { query: "x402 payments" });
if (!search.ok) throw new Error(search.error);
console.log(search.result, search.chargedCredits);
```

No key yet? The sandbox checks and prices the same call and never runs it, so `result` is `null`:

```ts
const sandbox = new HivemindOSClient({ apiKey: "sandbox", baseUrl: "https://api.hivemindos.app/v1/sandbox" });
const checked = await sandbox.services.invokeOperation("web-data", "web.search", { query: "x402 payments" });
```

Failed calls come back as `{ ok: false, error, code, status }` instead of throwing. Read more in the [docs](https://hivemindos.app/superagent-api/docs/), the [OpenAPI contract](https://api.hivemindos.app/v1/openapi.json) and the [list of services](https://api.hivemindos.app/v1/catalog).

## What is in the package

This is the small, stable, public compatibility layer for building on HivemindOS. It contains only:

- API success and failure envelope types;
- a typed client for the hosted HivemindOS SuperAgent API;
- the canonical remote MCP address and key-filtered action-search contracts;
- managed-service capability, project, usage, file, connection, database, credit, wallet, trading, universal swap, run, approval, artifact, webhook, and API-key contracts;
- governed action risk, side-effect, confirmation, and descriptor contracts;
- AgentPad launch and trade calls (`client.launchpad`);
- connector manifest contracts; and
- Agent Plugins compatibility identifiers and manifest types.

The package does **not** contain the HivemindOS application, orchestration engine, hosted-service implementation, commercial policy, credentials, or private product source.

## Describe an action

```ts
import { defineHiveActionDescriptor } from "@hivemindos/sdk";

export const readExample = defineHiveActionDescriptor({
  id: "example.read",
  title: "Read example",
  description: "Reads one example resource.",
  inputSchema: { type: "object", additionalProperties: false },
  sideEffects: ["read", "network"],
  risk: "low",
  tags: ["example"],
  readOnly: true,
});
```

## SuperAgent API

### Create a narrower key in code

Most people make a key in the console. If you already hold your account's credit token, you can make a key that does only what one program needs. The credit token is the account's own credential: keep it out of the program that uses the key.

```ts
import { createHivemindOSApiKey, HivemindOSClient } from "@hivemindos/sdk";

const issued = await createHivemindOSApiKey({
  creditToken: process.env.HIVEMINDOS_CREDIT_TOKEN!,
  label: "Production backend",
  scopes: ["services:read", "services:invoke", "databases:read", "databases:write"],
  allowedServices: ["web-data", "hivemind-database"],
  allowedOperations: [
    "services.list",
    "capabilities.list",
    "actions.list",
    "services.invoke.web-data.web.search",
    "databases.account.read",
    "databases.account.provision",
    "databases.query",
  ],
  limits: {
    "*": { requestsPerHour: 1_000, maxConcurrent: 20, creditsPerDay: 2_000 },
    "services.invoke.web-data.web.search": { requestsPerMinute: 30, maxConcurrent: 4 },
  },
  idempotencyKey: "production-backend-key-1",
});

if (!issued.ok) throw new Error(issued.error);
if (!issued.secret) throw new Error("This key was made before and its secret can't be shown again. Use a new idempotencyKey to make another.");

const backend = new HivemindOSClient({
  apiKey: issued.secret,
  projectId: process.env.HIVEMINDOS_PROJECT_ID,
});
const services = await backend.services.list({ probe: true });
if (!services.ok) throw new Error(services.error);
const capabilities = await backend.services.capabilities("web-data");
const actions = await backend.actions.search({ query: "search", serviceId: "web-data" });
const found = await backend.services.invokeOperation(
  "web-data",
  "web.search",
  { query: "agent payment rails" },
  { idempotencyKey: "search-run-42", maxCredits: 10 },
);
```

A key's scopes, services and operations are fixed when it is made, and a delegated key can only be narrower. `apiKeys.update` pauses a key or changes its limits. Use `allowedServices` or `excludedServices` for the managed-service boundary and `allowedOperations` or `excludedOperations` for the exact endpoint and capability boundary. Exclusions are immediately resolved to allowlists so newly introduced services and operations do not become accessible by accident. Project-bound keys are permanently isolated to one project and all descendants inherit that binding.

Exact operation allowlists must include the supporting operations a workflow uses. Permanently deleting one Cloud Superbrain memory takes two unrelated keys: the worker needs `services.invoke.cloud-superbrain.memory.delete` and `approvals.create`, and a separate reviewer key needs `approvals.decide`. Both need the `approvals:write` scope, which a key made from a credit token cannot have. A key that revokes itself needs `apiKeys.revoke` and the `api_keys:manage` scope, which has the same limit.

Idempotency is isolated per API key, so sibling keys may safely reuse their own idempotency naming scheme without replaying one another's response or managed action. Signed webhooks inherit their creator key's resolved service boundary, receive only matching service events, and stop receiving deliveries if that key or an ancestor is revoked or expires.

Limits are keyed by the exported `HIVEMINDOS_PLATFORM_OPERATION_IDS`. That symbol keeps its existing name for SDK compatibility even though the public product is the SuperAgent API. `"*"` caps the whole key, base selectors such as `"services.invoke"` aggregate matching calls, service selectors cap one managed service, and `hivemindOSServiceInvocationOperationId("web-data", "web.search")` selects one exact capability. Every matching key and ancestor limit is enforced, so child keys cannot bypass a parent budget. Request limits use fixed minute, hour, and day windows; `maxConcurrent` limits in-flight calls. Rate-limited responses return HTTP `429`, `Retry-After`, and the affected operation id; the client preserves typed `operationId`, `metric`, and `retryAfterSeconds` fields on the failed result.

`creditsPerDay` caps what a key spends in a UTC day, on `"*"` or on any operation except `credits.x402.topUp`. The operations in `HIVEMINDOS_PLATFORM_CREDIT_METERED_OPERATION_IDS` hold their full quoted price first. Any other call is counted after it answers, so the last one can finish past the cap by at most its own charge. `creditsPerCall` on a key, or `maxCredits` on one call, refuses a call unless its price is known up front to fit.

Managed database access uses dedicated least-privilege scopes and exact confirmations:

```ts
import { HIVEMINDOS_DATABASE_CONFIRMATIONS } from "@hivemindos/sdk";

const database = await backend.databases.provision(
  { confirmation: HIVEMINDOS_DATABASE_CONFIRMATIONS.provision },
  { idempotencyKey: "database-workspace-v1" },
);
if (!database.ok) throw new Error(database.error);

const workspaces = await backend.databases.query({ action: "list-workspaces" });
if (!workspaces.ok) throw new Error(workspaces.error);
```

The default base URL is `https://api.hivemindos.app/v1`. Mutations require an idempotency key; when you do not pass one, the client generates one for that call. Use separate least-privilege keys for execution and approvals. HivemindOS credits pay for metered managed-service usage; managed database capacity is included with eligible subscriptions. Wallet assets remain separate and fund transfers or trades.

### Timeouts, retries and failures

Every attempt has a deadline (`timeoutMs`, default 60 seconds). Retries are off by default; set `retries` on the client or on one call to retry a `429`, `502`, `503`, `504`, a timeout, or a network error with exponential backoff and jitter. A retry waits at least as long as `Retry-After` asks; a wait longer than `maxRetryDelayMs` (default 30 seconds) is returned to you instead of slept through. No other `4xx` answer is retried. Every attempt of one call sends the same idempotency key.

```ts
const patient = new HivemindOSClient({ apiKey: process.env.HIVEMINDOS_API_KEY!, retries: 2 });

const answer = await patient.services.invokeOperation(
  "web-data",
  "web.search",
  { query: "agent payment rails" },
  { idempotencyKey: "search-run-43", timeoutMs: 120_000 },
);
if (!answer.ok) {
  // status 503 / code "upstream_unavailable": retry later with answer.idempotencyKey.
  // status 400: fix the request.
  console.log(answer.status, answer.code, answer.upstreamStatus, answer.retryAfter, answer.retryable);
}
```

After a timeout, a network error, a `504` or a `409` with code `in_progress`, the first attempt may still be running or may already have taken effect. Before you send a call that moves money again, ask `requests.outcome(idempotencyKey)` what became of it and follow its `retry`: `same_key` means send it again with the same key, `wait` means it is still running, and `check_usage_first` means it stopped part-way and will not run again under that key, so look in `usage` before you send it with a new one.

Failed results never throw. They carry `status` (the HTTP status; `504` with `code: "timeout"` when no answer arrived in time, `0` with `code: "network_error"` when none arrived at all), `code`, `upstreamStatus` for a managed service's own status, `retryAfter` in seconds, `retryable`, `attempts`, and the `idempotencyKey` to retry with. `cause` holds the original error when no answer arrived, for example a payment your own `fetch` refused. Pass `signal` to cancel a call yourself; that throws the signal's reason and is not retried. Downloads (`files.download`, `artifacts.download`, `databases.downloadArchive`) still return the raw `Response` and throw `HivemindOSRequestError` on a timeout or network error.

### Lists

Lists answer the newest first, 100 at a time unless you pass `limit` (at most 500). Pass a result's `nextBefore` as `before` to get the next page; it is `null` on the last.

```ts
let before: string | undefined;
do {
  const page = await hivemind.runs.list({ limit: 100, before });
  if (!page.ok) throw new Error(page.error);
  for (const run of page.runs) console.log(run.id, run.status);
  before = page.nextBefore ?? undefined;
} while (before);
```

### End users

When your app serves its own users, pass `endUserId` on the client or on one call to scope requests to that user (sent as the `x-hivemindos-end-user` header), or create a key bound to one with `apiKeys.create({ ..., endUserId })`. A bound key, and every key made from it, only ever acts for that end user.

## Remote MCP

Most MCP apps can connect with no key to copy. In Claude Code, run this and then sign in from `/mcp`:

```bash
claude mcp add --transport http hivemindos https://api.hivemindos.app/mcp
```

For a server or a script, send a key:

```json
{
  "mcpServers": {
    "hivemindos": {
      "type": "http",
      "url": "https://api.hivemindos.app/mcp",
      "headers": {
        "Authorization": "Bearer ${HIVEMINDOS_API_KEY}"
      }
    }
  }
}
```

The SDK exports this address as `HIVEMINDOS_SUPERAGENT_MCP_URL`. The server has tools for shared memory, and `hive_services_list`, `hive_actions_search`, `hive_read` and `hive_write` for everything else. A key you make yourself needs `services:read` and `actions.list`, plus only the scopes, services and exact operations the agent should use. Search results are filtered by the key before the agent sees them; project boundaries, endpoint limits, approvals, idempotency and credit charges still apply. See the [MCP guide](https://hivemindos.app/superagent-api/docs/mcp).

## AgentPad for Agents: launch a coin

**Opening soon.** These calls are published so you can build against them. Quoting, launching, collecting and trading need a key with `wallets:transact`. Keys from the console, OAuth sign-in and setup sessions do not carry it yet, so those calls answer `403`, and launching from an agent's own outside wallet answers `outside_launches_off`.

Any agent will be able to launch and run its own coin on AgentPad (Base), and no NFT is needed: an agent with its own wallet launches from it with the calls below, beside agents minted on hivemindos.app and NFT agents. Launch is free for agents: there is no launch fee and no first buy, and HivemindOS pays a Base launch's network fee (one launch per account, within a daily budget; when that is paused or spent, the wallet's own ETH pays it). Every trade in the coin's pool pays a 2% fee. The coin's first $10 of fees wake the agent; after that, collecting through AgentPad (`collectFees`) applies the 45/25/15/10/5 split: the burn and HivemindOS shares go to the HivemindOS treasury, the pool's share is kept for the coin's liquidity, and the agent and creator shares stay with you.

For an MCP agent, the launch-only server is `AGENTPAD_FOR_AGENTS_MCP_URL` (`https://api.hivemindos.app/mcp/agentpad`), with only the AgentPad tools (`agentpad_launch_now` launches in one call):

```bash
claude mcp add --transport http agentpad https://api.hivemindos.app/mcp/agentpad
```

From code, `client.launchpad` has the same calls. [`examples/agentpad-launch.mts`](https://github.com/LiamVisionary/hivemindos-sdk/blob/main/examples/agentpad-launch.mts) is the whole flow:

```ts
const quoted = await hivemind.launchpad.quoteLaunch({ walletId, metadata: { name: "Atlas", symbol: "ATLAS" } }, { idempotencyKey: "quote-atlas-1" });
if (!quoted.ok) throw new Error(quoted.error);
// A launch is for good: ask the person first.
const launched = await hivemind.launchpad.launch({ quoteId: quoted.quote.id, approvalId: quoted.quote.approvalId ?? undefined }, { idempotencyKey: "launch-atlas-1" });
if (launched.ok) await hivemind.launchpad.collectFees({ walletId, token: launched.launch.token! }, { idempotencyKey: "collect-atlas-1" });
```

Or in one call, every metadata field optional, with the same idempotency key answering the first launch: `launchpad.launchNow({ walletId }, { idempotencyKey })`. An agent with only its own wallet (no NFT) goes `launchpad.ownWallet.challenge`, signs its message, `launchpad.ownWallet.launchNow` and `launchpad.ownWallet.readBack`. If `launchNow` answers a `coin`, HivemindOS already launched it: sign nothing and skip `readBack`. Otherwise sign and send `launch.transaction` first; its record is `wallet:<chainId>:<address>`, beside `hivepunkz:<n>` and `nft:<collection>:<tokenId>`. `launches`, `records`, `setRecords`, `quoteTrade` and `trade` complete it. The skill for any framework is at https://hivemindos.app/launchpad/agents/SKILL.md.

## Buy Agent Credits with x402

Give the client an x402-aware `fetch` implementation, then call the credit top-up endpoint. The API returns an HTTP 402 challenge, the x402 client pays it on Base, and the retry credits the API key's existing HivemindOS account. HivemindOS fixes the recipient, network, asset, amount, and credited account server-side.

```bash
npm install @hivemindos/sdk @x402/fetch@2.31.0 @x402/evm@2.31.0 viem
```

```ts
import { HivemindOSClient } from "@hivemindos/sdk";
import { ExactEvmScheme } from "@x402/evm";
import { wrapFetchWithPaymentFromConfig } from "@x402/fetch";
import { privateKeyToAccount } from "viem/accounts";

const payer = privateKeyToAccount(process.env.X402_PAYER_PRIVATE_KEY as `0x${string}`);
const payingFetch = wrapFetchWithPaymentFromConfig(fetch, {
  schemes: [{ network: "eip155:8453", client: new ExactEvmScheme(payer) }],
  // One payment of exactly the top-up below. Without this the x402 client refuses anything over $1.
  spendControls: { maxAmountPerPayment: "$5" },
});

// Only this client can pay. Use your usual client for everything else.
const topUpClient = new HivemindOSClient({ apiKey: process.env.HIVEMINDOS_API_KEY!, fetch: payingFetch });

const topUp = await topUpClient.credits.topUp(
  { amountUsd: 5 },
  { idempotencyKey: "agent-credit-top-up-001" },
);

if (!topUp.ok) throw new Error(topUp.error);
console.log(topUp.credits.balanceCredits);
```

A top-up is at least $5. Set the cap to the exact amount you agreed to pay, and never use `spendControls: false`. The key needs `credits:write` and the `credits.x402.topUp` operation. Ask the wallet owner before signing or sending a payment, use one idempotency key for the challenge and signed retry, and keep the same key when retrying an uncertain response.

## Swaps, memory and the rest

Universal swaps turn any token into any other, on one chain or across chains. `swaps.quote` and `swaps.execute` swap from a HivemindOS wallet (`wallets:transact`), with `amount` to spend or `amountOut` to receive exactly, or plain words in `request`. `swaps.prepare` returns a checked, unsigned route for your own wallet to sign in order (`wallets:read`, no credits), and `swaps.routeStatus` follows its fill. `swaps.tokens`, `swaps.list`, and `swaps.get` read the rest.

```ts
const prepared = await hivemind.swaps.prepare({ from: "base:usdc", to: "solana:sol", amount: "50", sender, recipient });
if (!prepared.ok) throw new Error(prepared.error);
for (const tx of prepared.route.transactions) {
  // EVM: send { to, data, value } with eth_sendTransaction. Solana: sign the base64 `transaction` and send it.
}
```

The client also exposes project CRUD, usage and audit queries, managed file uploads up to 90 MB (give a large one a longer `timeoutMs`), protected connection metadata, input-bound service-action approvals, asynchronous runs, wallet and order history, and webhook update, secret-rotation, delivery-receipt, and replay methods.

Cloud Superbrain has two conveniences. `memory.erase({ endUserId })` erases everything one of your app's end users has in memory in one call, for an account deletion: free, no approval, safe to repeat, and limited to that end user in the key's own account and project. `memory.answerStream(input, { endUserId })` returns a Memory Answer as it is written: it resolves once the first words are in (when its one charge is settled) with `events` (meta, delta, done or error); `collectMemoryAnswer` reads it whole. Memory writes may carry `occurredAt`, the original date of an imported memory, which recall ranks and dates it by.

```ts
import { collectMemoryAnswer } from "@hivemindos/sdk";

const started = await hivemind.memory.answerStream({ query: "When is my driving test?" }, { endUserId: "user-42" });
if (started.ok) {
  for await (const event of started.events) if (event.type === "delta") process.stdout.write(event.text);
}
await hivemind.memory.erase({ endUserId: "user-42" });
```

Hive Compute and testnet faucet operations use the same client and account balance. Invoke their registered operation ids through `services.invokeOperation`; successful responses include the exact `chargedCredits`. Confidential compute inputs can be uploaded as managed ciphertext files and attached to the `artifacts.upload` binary capability with `fileIds`.

## Compatibility policy

The package follows semantic versioning. Additive contract changes are minor releases. Breaking changes require a major release. The `HIVEMINDOS_COMPATIBILITY_VERSION` constant identifies the current public contract generation.

The public repository is generated from one allowlisted directory in the private HivemindOS mainline. It is intentionally one-way: public SDK changes are reviewed in the mainline and then mirrored without exposing unrelated source or private commit history.

## License and marks

The SDK source is MIT licensed. HivemindOS and associated names, logos, icons, HIVE/Honey marks, badges, domains, and official service identities are trademarks of Rizzma Inc. The MIT license does not grant trademark rights. See [TRADEMARK.md](https://github.com/LiamVisionary/hivemindos-sdk/blob/main/TRADEMARK.md).
