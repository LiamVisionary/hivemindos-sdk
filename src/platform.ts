import type { ApiEnvelope, JsonValue } from "./index.ts";
import type { AgentPadAgentRecordsChange, AgentPadChain, AgentPadLaunch, AgentPadLaunchNowRequest, AgentPadLaunchNowResult, AgentPadLaunchQuote, AgentPadLaunchQuoteRequest, AgentPadOwnWalletLaunch, AgentPadTradeQuoteRequest } from "./agentpad.ts";
import type { UniversalSwap, UniversalSwapChain, UniversalSwapPrepareRequest, UniversalSwapProvisionedWallet, UniversalSwapQuote, UniversalSwapQuoteRequest, UniversalSwapRoute, UniversalSwapRouteStatus, UniversalSwapToken } from "./swaps.ts";
import {
  memoryAnswerEvents,
  type HivemindOSMemoryAnswerInput,
  type HivemindOSMemoryAnswerStream,
  type HivemindOSMemoryErasure,
} from "./memory.ts";
import {
  HIVEMINDOS_END_USER_HEADER,
  HivemindOSRequestError,
  envelopeFromResponse,
  generateIdempotencyKey,
  requestEnvelope,
  requestRaw,
  resolveRetryPolicy,
  transportFailureEnvelope,
  type HivemindOSResponseMeta,
  type HivemindOSRetryOptions,
  type TransportRequest,
} from "./transport.ts";

export const HIVEMINDOS_PLATFORM_API_VERSION = "v1" as const;
export const HIVEMINDOS_PLATFORM_API_BASE_URL = "https://api.hivemindos.app/v1" as const;
export const HIVEMINDOS_SUPERAGENT_MCP_URL = "https://api.hivemindos.app/mcp" as const;
/** AgentPad for Agents: the launch-only MCP (wallets, quote, launch, launches, fees, records, trades). */
export const AGENTPAD_FOR_AGENTS_MCP_URL = "https://api.hivemindos.app/mcp/agentpad" as const;

/**
 * The same API held to a privacy tier. private: nothing sent reaches a
 * service that keeps it. confidential: private, and models run in attested
 * hardware. A key can be pinned to a tier; nothing loosens one.
 */
export const HIVEMINDOS_PRIVACY_TIERS = ["standard", "private", "confidential"] as const;
export type HivemindOSPrivacyTier = (typeof HIVEMINDOS_PRIVACY_TIERS)[number];
export const HIVEMINDOS_PRIVACY_BASE_URLS = {
  standard: HIVEMINDOS_PLATFORM_API_BASE_URL,
  private: "https://api.hivemindos.app/v1/private",
  confidential: "https://api.hivemindos.app/v1/confidential",
} as const satisfies Record<HivemindOSPrivacyTier, string>;

/** The base URL for a client: a custom `baseUrl`, or the tier's. Both at once is a mistake, not a choice. */
function platformBaseUrl(input: { baseUrl?: string; privacy?: HivemindOSPrivacyTier }) {
  if (input.baseUrl?.trim() && input.privacy) throw new Error("Pass either baseUrl or privacy, not both.");
  if (input.privacy && !HIVEMINDOS_PRIVACY_TIERS.includes(input.privacy)) throw new Error(`privacy must be one of: ${HIVEMINDOS_PRIVACY_TIERS.join(", ")}.`);
  return (input.baseUrl?.trim() || HIVEMINDOS_PRIVACY_BASE_URLS[input.privacy ?? "standard"]).replace(/\/+$/u, "");
}

export const HIVEMINDOS_PLATFORM_SCOPES = [
  "services:read",
  "services:invoke",
  "credits:read",
  "credits:write",
  "projects:read",
  "projects:write",
  "usage:read",
  "audit:read",
  "files:read",
  "files:write",
  "connections:read",
  "connections:write",
  "databases:read",
  "databases:write",
  "wallets:read",
  "wallets:create",
  "wallets:sign",
  "wallets:transact",
  "trading:read",
  "trading:execute",
  "runs:read",
  "runs:write",
  "approvals:read",
  "approvals:write",
  "artifacts:read",
  "webhooks:read",
  "webhooks:write",
  "api_keys:manage",
] as const;

export type HivemindOSPlatformScope = (typeof HIVEMINDOS_PLATFORM_SCOPES)[number];

export const HIVEMINDOS_PLATFORM_SERVICE_IDS = [
  "hive-research",
  "answer-engine",
  "swarm",
  "x-studio",
  "distill",
  "x-api",
  "x-transcript",
  "reddit-voc",
  "media-studio",
  "photo-keyworder",
  "app-hosting",
  "hive-compute",
  "gpu-rentals",
  "managed-bookings",
  "managed-socials",
  "hivemind-analytics",
  "hivemind-database",
  "token-autopsy",
  "wallet-risk",
  "copy-trading",
  "hive-bridge",
  "outbound-email",
  "integration-broker",
  "testnet-faucet",
  "miroshark",
  "managed-models",
  "cloud-superbrain",
  "leadgen-data",
  "web-data",
  "managed-wallets",
  "managed-trading",
  "universal-swaps",
  "managed-agents",
  "managed-workflows",
  "agent-service-access",
  "studio",
  "svg-studio",
  "hivemind-finance",
  "onchain-intelligence",
  "nft-agents",
  "hiveverse",
  "hall",
  "managed-media",
] as const;

/** A known service, or the id of one added since this version (`services.list` names them all). */
export type HivemindOSPlatformServiceId = KnownServiceId | (string & {});
type KnownServiceId = (typeof HIVEMINDOS_PLATFORM_SERVICE_IDS)[number];

const HIVEMINDOS_PLATFORM_STATIC_OPERATION_IDS = [
  "services.list",
  "capabilities.list",
  "actions.list",
  "services.invoke",
  "credits.balance.read",
  "credits.x402.topUp",
  "projects.list",
  "projects.create",
  "projects.read",
  "projects.update",
  "projects.archive",
  "usage.read",
  "auditEvents.list",
  "files.list",
  "files.create",
  "files.read",
  "files.delete",
  "connections.list",
  "connections.create",
  "connections.read",
  "connections.update",
  "connections.delete",
  "apiKeys.list",
  "apiKeys.create",
  "apiKeys.revoke",
  "apiKeys.update",
  "requests.outcome.read",
  "databases.account.read",
  "databases.account.provision",
  "databases.account.deprovision",
  "databases.query",
  "databases.actions",
  "databases.transfers.create",
  "databases.transfers.part.upload",
  "databases.transfers.complete",
  "databases.transfers.archive",
  "databases.transfers.read",
  "databases.transfers.cancel",
  "wallets.list",
  "wallets.create",
  "wallets.read",
  "wallets.balances.read",
  "wallets.policy.update",
  "wallets.transactions.quote",
  "wallets.transactions.create",
  "wallets.transactions.list",
  "wallets.transactions.read",
  "wallets.signatures.quote",
  "wallets.signatures.create",
  "trading.quotes.create",
  "trading.orders.create",
  "trading.orders.list",
  "trading.orders.read",
  "trading.positions.list",
  "swaps.tokens.list",
  "swaps.quote",
  "swaps.prepare",
  "swaps.execute",
  "swaps.list",
  "swaps.read",
  "swaps.routes.read",
  "runs.list",
  "runs.create",
  "runs.read",
  "runs.cancel",
  "approvals.list",
  "approvals.create",
  "approvals.decide",
  "artifacts.list",
  "artifacts.content.read",
  "webhooks.list",
  "webhooks.create",
  "webhooks.update",
  "webhooks.rotate",
  "webhooks.disable",
  "webhookDeliveries.list",
  "webhookDeliveries.replay",
  "launchpad.ballpit.quote",
  "launchpad.ballpit.launch",
  "launchpad.ballpit.list",
  "launchpad.ballpit.collect",
  "launchpad.ballpit.liquidity",
  "launchpad.ballpit.records",
  "launchpad.ballpit.records.read",
  "launchpad.ballpit.trade.quote",
  "launchpad.ballpit.trade",
  "credits.checkout.create",
  "files.remember",
  "media.models.list",
  "requests.plan",
  "requests.route",
  "wallets.backup.create",
] as const;

export type HivemindOSPlatformOperationId =
  | "*"
  | (typeof HIVEMINDOS_PLATFORM_STATIC_OPERATION_IDS)[number]
  // The known services first, so an editor offers them; then any other.
  | `services.invoke.${KnownServiceId}`
  | `runs.create.${KnownServiceId}`
  | (`services.invoke.${string}` & {})
  | (`runs.create.${string}` & {});

export function hivemindOSServiceInvocationOperationId(
  serviceId: HivemindOSPlatformServiceId,
  operationId?: string,
): `services.invoke.${HivemindOSPlatformServiceId}` | `services.invoke.${HivemindOSPlatformServiceId}.${string}` {
  return operationId ? `services.invoke.${serviceId}.${operationId}` : `services.invoke.${serviceId}`;
}

export function hivemindOSRunCreateOperationId(
  serviceId: HivemindOSPlatformServiceId,
  operationId?: string,
): `runs.create.${HivemindOSPlatformServiceId}` | `runs.create.${HivemindOSPlatformServiceId}.${string}` {
  return operationId ? `runs.create.${serviceId}.${operationId}` : `runs.create.${serviceId}`;
}

export const HIVEMINDOS_PLATFORM_OPERATION_IDS: readonly HivemindOSPlatformOperationId[] = Object.freeze([
  "*",
  ...HIVEMINDOS_PLATFORM_STATIC_OPERATION_IDS,
  ...HIVEMINDOS_PLATFORM_SERVICE_IDS.flatMap((serviceId) => [
    hivemindOSServiceInvocationOperationId(serviceId),
    hivemindOSRunCreateOperationId(serviceId),
  ]),
]);

export const HIVEMINDOS_PLATFORM_CREDIT_METERED_OPERATION_IDS = [
  "wallets.create",
  "wallets.transactions.create",
  "wallets.signatures.create",
  "trading.orders.create",
  "swaps.execute",
  "launchpad.ballpit.launch",
  "launchpad.ballpit.collect",
  "launchpad.ballpit.liquidity",
  "launchpad.ballpit.records",
  "launchpad.ballpit.trade",
] as const satisfies readonly HivemindOSPlatformOperationId[];

export type HivemindOSEndpointLimit = {
  requestsPerMinute?: number;
  requestsPerHour?: number;
  requestsPerDay?: number;
  maxConcurrent?: number;
  creditsPerDay?: number;
  /** The most one call may cost, in Agent Credits; a call that could cost more, or whose price is known only after it runs, is refused uncharged. */
  creditsPerCall?: number;
};

export type HivemindOSApiKeyLimits = Partial<Record<HivemindOSPlatformOperationId, HivemindOSEndpointLimit>>;

export type HivemindOSPlatformFailure = HivemindOSResponseMeta & {
  code?: string;
  operationId?: HivemindOSPlatformOperationId;
  metric?: keyof HivemindOSEndpointLimit;
  retryAfterSeconds?: number;
  /** Set when a managed service invocation failed. */
  serviceId?: HivemindOSPlatformServiceId;
  chargedCredits?: number;
  result?: JsonValue;
};

export type HivemindOSApiKeyServiceSelection =
  | { allowedServices?: HivemindOSPlatformServiceId[]; excludedServices?: never }
  | { allowedServices?: never; excludedServices?: HivemindOSPlatformServiceId[] };

export type HivemindOSApiKeyOperationSelection =
  | { allowedOperations?: HivemindOSPlatformOperationId[]; excludedOperations?: never }
  | { allowedOperations?: never; excludedOperations?: HivemindOSPlatformOperationId[] };

export type HivemindOSApiKeyCreate = {
  label: string;
  scopes: HivemindOSPlatformScope[];
  expiresAt?: string;
  projectId?: string;
  limits?: HivemindOSApiKeyLimits;
  /** Pin the key, and every key made from it, to this tier or a stricter one. */
  privacy?: HivemindOSPrivacyTier;
  /** Bind the key, and every key made from it, to one of your own end users. */
  endUserId?: string;
} & HivemindOSApiKeyServiceSelection & HivemindOSApiKeyOperationSelection;

export type HivemindOSPlatformService = {
  id: HivemindOSPlatformServiceId;
  name: string;
  description: string;
  category: "agent" | "app" | "data" | "finance" | "integration" | "media" | "platform";
  status: "available" | "degraded" | "coming-soon" | "setup-required" | "unavailable";
  operationCount: number;
  capabilitiesUrl: string;
  operations: Array<{
    id: string;
    method: "DELETE" | "GET" | "PATCH" | "POST" | "PUT";
    path: string;
    scope: HivemindOSPlatformScope;
    limitOperationId: HivemindOSPlatformOperationId;
    description: string;
  }>;
};

export type HivemindOSManagedCapability = {
  id: string;
  operationId: HivemindOSPlatformOperationId;
  runOperationId: HivemindOSPlatformOperationId | null;
  serviceId: HivemindOSPlatformServiceId;
  name: string;
  description: string;
  method: "DELETE" | "GET" | "PATCH" | "POST" | "PUT";
  path: string;
  mode: "read" | "write" | "execute";
  idempotent: boolean;
  approval: "never" | "policy" | "always";
  asynchronous: boolean;
  requestFormat: "json" | "multipart" | "binary";
};

export type HivemindOSPlatformAction = {
  actionId: HivemindOSPlatformOperationId;
  operationId: string;
  serviceId: HivemindOSPlatformServiceId | null;
  kind: "rest" | "service" | "run";
  name: string;
  description: string;
  mode: "read" | "write" | "execute";
  method: "DELETE" | "GET" | "PATCH" | "POST" | "PUT";
  path: string;
  requiredScope: HivemindOSPlatformScope | null;
  idempotent: boolean;
  destructive: boolean;
  approval: "never" | "policy" | "always";
  asynchronous: boolean;
  requestFormat: "json" | "multipart" | "binary";
  invocation: Record<string, unknown>;
  input: Record<string, unknown>;
};

export type HivemindOSManagedInvocation<TResult = JsonValue> = {
  serviceId: HivemindOSPlatformServiceId;
  operationId: string | null;
  /** The HTTP status of this response. */
  status: number;
  /** The managed service's own HTTP status. */
  upstreamStatus?: number;
  chargedCredits: number;
  result: TResult;
};

export type HivemindOSProject = {
  id: string;
  name: string;
  description: string | null;
  status: "active" | "archived";
  createdAt: string;
  updatedAt: string;
};

export type HivemindOSUsage = {
  projectId: string | null;
  requests: number;
  failures: number;
  chargedCredits: number;
  averageDurationMs: number;
  operations: Array<{
    operationId: HivemindOSPlatformOperationId;
    requests: number;
    failures: number;
    chargedCredits: number;
    averageDurationMs: number;
  }>;
};

export type HivemindOSAuditEvent = {
  id: string;
  projectId: string | null;
  apiKeyId: string;
  operationId: HivemindOSPlatformOperationId;
  serviceId: HivemindOSPlatformServiceId | null;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  chargedCredits: number;
  createdAt: string;
};

export type HivemindOSFile = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  sha256: string;
  purpose: string | null;
  status: "active" | "deleted";
  createdAt: string;
  updatedAt: string;
  downloadUrl: string | null;
};

export type HivemindOSConnection = {
  id: string;
  name: string;
  kind: "api_key" | "oauth" | "wallet" | "database" | "mcp" | "custom";
  serviceId: HivemindOSPlatformServiceId | null;
  status: "active" | "disabled" | "deleted";
  credentialFields: string[];
  metadata: Record<string, string>;
  createdAt: string;
  updatedAt: string;
  lastVerifiedAt: string | null;
};

export type HivemindOSCreditsBalance = {
  accountId: string;
  balanceCredits: number;
  totalCreditedCredits: number;
  totalDebitedCredits: number;
  updatedAt: string;
};

export type HivemindOSCreditTopUp = {
  creditedUsd: number;
  creditedCredits: number;
  receiptId: string | null;
  credits: HivemindOSCreditsBalance;
};

export const HIVEMINDOS_DATABASE_CONFIRMATIONS = {
  provision: "CREATE MANAGED DATABASE",
  deprovision: "DELETE MANAGED DATABASE",
  createRecord: "CREATE DATABASE RECORD",
  updateRecord: "UPDATE DATABASE RECORD",
  deleteRecord: "DELETE DATABASE RECORD",
  createDatabase: "CREATE DATABASE",
  createTable: "CREATE DATABASE TABLE",
  createField: "CREATE DATABASE FIELD",
  deleteDatabase: "DELETE DATABASE",
  deleteTable: "DELETE DATABASE TABLE",
  deleteField: "DELETE DATABASE FIELD",
  migrateToCloud: "MOVE DATABASE TO CLOUD",
  migrateToLocal: "MOVE DATABASE TO THIS DEVICE",
} as const;

export type HivemindOSDatabaseLimits = {
  workspaces: number;
  databases: number;
  tables: number;
  rows: number;
  storageMb: number;
  transferBytesPerMonth: number;
  operationsPerMonth: number;
};

export type HivemindOSDatabaseUsage = {
  month: string;
  databases: number;
  tables: number;
  rows: number;
  storageMb: number;
  operations: number;
  transferBytes: number;
  limits: HivemindOSDatabaseLimits;
};

export type HivemindOSDatabaseAccount = {
  active: boolean;
  tier: "plus" | "pro" | "max";
  limits: HivemindOSDatabaseLimits;
  usage: HivemindOSDatabaseUsage | null;
  portability: { localToCloud: true; cloudToLocal: true; sourcePreserved: true };
};

export type HivemindOSDatabaseQuery =
  | { action: "list-workspaces" }
  | { action: "list-databases"; workspaceId: number }
  | { action: "list-tables"; databaseId: number }
  | { action: "list-fields"; tableId: number }
  | { action: "list-records"; tableId: number; page?: number; pageSize?: number; search?: string; orderBy?: string }
  | { action: "get-record"; tableId: number; recordId: number };

export type HivemindOSDatabaseAction =
  | { action: "create-database"; workspaceId: number; name: string; confirmation: typeof HIVEMINDOS_DATABASE_CONFIRMATIONS.createDatabase }
  | { action: "create-table"; databaseId: number; name: string; confirmation: typeof HIVEMINDOS_DATABASE_CONFIRMATIONS.createTable }
  | { action: "create-field"; tableId: number; name: string; fieldType: "text" | "long_text" | "number" | "boolean" | "date" | "url" | "email" | "phone_number" | "file"; confirmation: typeof HIVEMINDOS_DATABASE_CONFIRMATIONS.createField }
  | { action: "delete-database"; databaseId: number; confirmation: typeof HIVEMINDOS_DATABASE_CONFIRMATIONS.deleteDatabase }
  | { action: "delete-table"; tableId: number; confirmation: typeof HIVEMINDOS_DATABASE_CONFIRMATIONS.deleteTable }
  | { action: "delete-field"; fieldId: number; confirmation: typeof HIVEMINDOS_DATABASE_CONFIRMATIONS.deleteField }
  | { action: "create-record"; tableId: number; fields: Record<string, JsonValue>; confirmation: typeof HIVEMINDOS_DATABASE_CONFIRMATIONS.createRecord }
  | { action: "update-record"; tableId: number; recordId: number; fields: Record<string, JsonValue>; confirmation: typeof HIVEMINDOS_DATABASE_CONFIRMATIONS.updateRecord }
  | { action: "delete-record"; tableId: number; recordId: number; confirmation: typeof HIVEMINDOS_DATABASE_CONFIRMATIONS.deleteRecord };

export type HivemindOSDatabaseTransfer = {
  id: string;
  direction: "to-cloud" | "to-local";
  state: "uploading" | "processing" | "ready" | "complete" | "failed" | "cancelled";
  fileName: string;
  expectedBytes: number | null;
  actualBytes: number;
  sha256: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  archiveReady: boolean;
};

/** What a call can cost before it runs (GET /v1/inspect): the most, free, priced by a quote, or known only after it runs. */
export type HivemindOSCallPrice =
  | { kind: "free"; credits: 0; usd: 0; basis: string; pricedFor?: string }
  | { kind: "maximum"; credits: number; usd: number; basis: string; pricedFor?: string }
  | { kind: "quote"; quoteOperation: string; basis: string; pricedFor?: string }
  | { kind: "metered" | "unavailable"; basis: string; pricedFor?: string }
  | { kind: "depends_on_input"; basis: string; inputError: string };

export type HivemindOSOperationInspection = {
  serviceId: HivemindOSPlatformServiceId;
  operationId: string;
  limitOperationId: string;
  service: string;
  name: string;
  description: string;
  price: HivemindOSCallPrice;
  payPerCall: { url: string; method: "POST"; price: string; network: string; asset: string } | null;
  health: { status: string; uptime24: number | null; uptime30: number | null; lastCheckedAt: string | null; lastLatencyMs: number | null; statusPage: string } | null;
  example?: Record<string, unknown>;
} & Record<string, unknown>;

export type HivemindOSRequestOutcome = {
  idempotencyKey: string;
  state: "none" | "in_progress" | "completed" | "interrupted";
  retry: "same_key" | "wait" | "check_usage_first";
  message: string;
  status?: number | null;
  chargedCredits?: number;
};

export type HivemindOSApiKey = {
  id: string;
  label: string;
  prefix: string;
  scopes: HivemindOSPlatformScope[];
  /** `paused` refuses every call, and every call of keys made from it, until it is resumed. */
  status: "active" | "paused" | "revoked";
  parentKeyId: string | null;
  projectId: string | null;
  allowedServices: HivemindOSPlatformServiceId[] | null;
  allowedOperations: HivemindOSPlatformOperationId[] | null;
  limits: HivemindOSApiKeyLimits;
  expiresAt: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  privacy: HivemindOSPrivacyTier;
  endUserId?: string | null;
};

/** A key just made. `secret` is shown once: it is null when the same idempotency key is sent again for a key whose secret can no longer be shown. */
export type HivemindOSIssuedApiKey = { apiKey: HivemindOSApiKey; secret: string | null; secretAvailable?: false };

export type ManagedWalletNetwork = "base" | "base-sepolia" | "ethereum" | "ethereum-sepolia" | "solana" | "solana-devnet";

export type ManagedWalletPolicy = {
  enabled: boolean;
  allowedNetworks: ManagedWalletNetwork[];
  allowedAssets: string[];
  allowedRecipients: string[];
  allowedContracts: string[];
  maxTransactionUsd: number;
  maxDailyUsd: number;
  requireApprovalAboveUsd: number;
};

export type HivemindOSManagedWallet = {
  id: string;
  name: string;
  address: string;
  network: ManagedWalletNetwork;
  kind: "agent" | "user";
  status: "active" | "disabled";
  policy: ManagedWalletPolicy;
  createdAt: string;
  updatedAt: string;
};

export type ManagedWalletBalance = {
  asset: string;
  amount: string;
  amountUsd: number | null;
  network: ManagedWalletNetwork;
};

export type ManagedWalletTransactionRequest = {
  kind: "send" | "swap";
  network: ManagedWalletNetwork | "robinhood";
  asset?: string;
  amount?: string;
  recipient?: string;
  fromAsset?: string;
  toAsset?: string;
  slippageBps?: number;
};

export type ManagedWalletTransactionQuote = {
  id: string;
  walletId: string;
  request: ManagedWalletTransactionRequest;
  maximumDebitCredits: number;
  estimatedNetworkFeeUsd: number | null;
  expiresAt: string;
  approvalRequired: boolean;
  approvalId: string | null;
};

export type ManagedWalletSignatureQuote = {
  id: string;
  walletId: string;
  message: string;
  maximumDebitCredits: number;
  expiresAt: string;
  approvalRequired: true;
  approvalId: string;
};

export type ManagedWalletSignature = {
  id: string;
  walletId: string;
  quoteId: string;
  signature: string;
  chargedCredits: number;
  createdAt: string;
};

export type ManagedWalletTransaction = {
  id: string;
  walletId: string;
  kind: ManagedWalletTransactionRequest["kind"];
  status: "approval_required" | "broadcast" | "confirmed" | "failed" | "rejected";
  transactionHash: string | null;
  approvalId: string | null;
  chargedCredits: number;
  createdAt: string;
  updatedAt: string;
};

export type ManagedTradingQuoteRequest = {
  walletId: string;
  market: string;
  side: "buy" | "sell";
  amount: string;
  amountType: "asset" | "quote";
  orderType?: "market" | "limit";
  limitPrice?: string;
  slippageBps?: number;
};

export type ManagedTradingQuote = {
  id: string;
  request: ManagedTradingQuoteRequest;
  estimatedFillPrice: string | null;
  estimatedOutputAmount: string | null;
  maximumDebitCredits: number;
  expiresAt: string;
  approvalRequired: boolean;
  approvalId: string | null;
};

export type ManagedTradingOrder = {
  id: string;
  quoteId: string;
  walletId: string;
  market: string;
  side: "buy" | "sell";
  status: "approval_required" | "submitted" | "filled" | "partially_filled" | "cancelled" | "failed";
  providerOrderId: string | null;
  approvalId: string | null;
  chargedCredits: number;
  createdAt: string;
  updatedAt: string;
};

export type ManagedTradingPosition = {
  walletId: string;
  market: string;
  quantity: string;
  averageEntryPrice: string | null;
  currentPrice: string | null;
  unrealizedPnlUsd: number | null;
};

export type HivemindOSRun = {
  id: string;
  serviceId: HivemindOSPlatformServiceId;
  operation: string;
  operationId: string | null;
  status: "queued" | "running" | "approval_required" | "succeeded" | "failed" | "cancelled";
  progress: number | null;
  output: JsonValue | null;
  error: string | null;
  maximumDebitCredits: number;
  chargedCredits: number;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  updatedAt: string;
};

export type HivemindOSApproval = {
  id: string;
  kind: "trade" | "wallet_transaction" | "service_action" | "wallet_export" | "wallet_policy" | "hosting_key_delivery";
  status: "pending" | "approved" | "executing" | "rejected" | "expired" | "consumed";
  /** Only the account owner can approve it, with a passkey in HivemindOS. */
  stepUpRequired: boolean;
  requestedByKeyId: string | null;
  fingerprint?: string;
  summary: string;
  consequence: string;
  expiresAt: string;
  createdAt: string;
};

export type HivemindOSArtifact = {
  id: string;
  runId: string;
  name: string;
  mimeType: string;
  size: number;
  downloadUrl: string;
  createdAt: string;
};

export type HivemindOSWebhook = {
  id: string;
  url: string;
  events: string[];
  status: "active" | "disabled";
  allowedServices: HivemindOSPlatformServiceId[] | null;
  createdAt: string;
};

export type HivemindOSWebhookDelivery = {
  id: string;
  webhookId: string;
  eventId: string;
  status: "pending" | "delivered" | "failed";
  attempts: number;
  responseStatus: number | null;
  lastError: string | null;
  nextAttemptAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type HivemindOSClientOptions = HivemindOSRetryOptions & {
  apiKey: string;
  projectId?: string;
  /** Scope every call to one of your own end users (the `x-hivemindos-end-user` header). */
  endUserId?: string;
  baseUrl?: string;
  /** Call the API held to this privacy tier (its base URL). Not with baseUrl. */
  privacy?: HivemindOSPrivacyTier;
  fetch?: typeof globalThis.fetch;
};

/** Per-call options. `timeoutMs`, `retries`, `retryDelayMs` and `maxRetryDelayMs` override the client's. */
export type HivemindOSRequestOptions = HivemindOSRetryOptions & {
  /**
   * Sent on every attempt. When omitted, a mutating call (anything but GET)
   * gets a generated one, reused by its retries and returned on a failure.
   */
  idempotencyKey?: string;
  headers?: ConstructorParameters<typeof Headers>[0];
  /** Overrides the client's `endUserId` for this call. */
  endUserId?: string;
  /** Cancel the call. Aborting throws the signal's reason and is never retried. */
  signal?: AbortSignal;
};

/** Stands in a path for an id that cannot be one; `transport` refuses it, so the call rejects instead of throwing. encodeURIComponent never writes it. */
const INVALID_ID = "\u0000";

function encoded(value: string): string {
  // An empty id or a dot segment would reach another address than the one meant.
  if (typeof value !== "string" || !value.trim() || value === "." || value === "..") return INVALID_ID;
  return encodeURIComponent(value);
}

/** A key or token as it may go in a header. The message never repeats it. */
function headerSecret(value: string, name: string): string {
  const secret = value.trim();
  if (!secret) throw new Error(`A ${name} is required.`);
  if (!/^[\x21-\x7e]+$/u.test(secret)) throw new Error(`The ${name} contains characters it cannot have.`);
  return secret;
}

/** Lists answer the newest first, 100 unless `limit` says otherwise (at most 500). Pass a result's `nextBefore` as `before` for the next page; it is null on the last. */
export type HivemindOSPage = { limit?: number; before?: string };

function queryPath(path: string, values: Record<string, string | number | boolean | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) query.set(key, String(value));
  }
  const rendered = query.toString();
  return rendered ? `${path}?${rendered}` : path;
}

export class HivemindOSClient {
  readonly apiKeys = {
    list: (query: HivemindOSPage = {}) => this.request<{ apiKeys: HivemindOSApiKey[]; nextBefore: string | null }>("GET", queryPath("/api-keys", query)),
    create: (input: HivemindOSApiKeyCreate, options?: HivemindOSRequestOptions) =>
      this.request<HivemindOSIssuedApiKey>("POST", "/api-keys", input, options),
    revoke: (id: string, options?: HivemindOSRequestOptions) =>
      this.request<{ apiKey: HivemindOSApiKey }>("DELETE", `/api-keys/${encoded(id)}`, undefined, options),
    /** Pause or resume a key, or change its limits (a selector or field set to null is removed; the rest stays). */
    update: (id: string, change: { paused?: boolean; limits?: Partial<Record<HivemindOSPlatformOperationId, { [Field in keyof HivemindOSEndpointLimit]?: number | null } | null>> }, options?: HivemindOSRequestOptions) =>
      this.request<{ apiKey: HivemindOSApiKey }>("PATCH", `/api-keys/${encoded(id)}`, change, options),
  };

  readonly requests = {
    /** What became of a request this key sent with `idempotencyKey`: none, in_progress, completed or interrupted, and what to do next. */
    outcome: (idempotencyKey: string) =>
      this.request<HivemindOSRequestOutcome>("GET", queryPath("/requests/outcome", { idempotencyKey })),
  };

  readonly services = {
    list: (options: { probe?: boolean } = {}) => this.request<{ services: HivemindOSPlatformService[] }>("GET", queryPath("/services", options)),
    pricing: (serviceId?: HivemindOSPlatformServiceId) =>
      this.request<Record<string, unknown>>("GET", queryPath("/pricing", { service: serviceId })),
    /** One operation's contract, price (for `input` when given) and health. Free; runs and charges nothing. */
    inspect: (serviceId: HivemindOSPlatformServiceId, operationId: string, input?: Record<string, unknown>) => input
      ? this.request<HivemindOSOperationInspection>("POST", `/inspect/${encoded(serviceId)}/${encoded(operationId)}`, { input })
      : this.request<HivemindOSOperationInspection>("GET", `/inspect/${encoded(serviceId)}/${encoded(operationId)}`),
    capabilities: (serviceId?: HivemindOSPlatformServiceId) => this.request<{ capabilities: HivemindOSManagedCapability[] }>(
      "GET", serviceId ? `/capabilities/${encoded(serviceId)}` : "/capabilities",
    ),
    invoke: (serviceId: HivemindOSPlatformServiceId, path: string, input?: Record<string, unknown>, options?: HivemindOSRequestOptions & {
      method?: "DELETE" | "GET" | "PATCH" | "POST" | "PUT";
      connectionId?: string;
    }) => this.request<HivemindOSManagedInvocation>("POST", `/services/${encoded(serviceId)}/invoke`, {
      path,
      input,
      method: options?.method,
      connectionId: options?.connectionId,
    }, options),
    invokeOperation: <TResult = JsonValue>(serviceId: HivemindOSPlatformServiceId, operationId: string, input?: Record<string, unknown>, options?: HivemindOSRequestOptions & {
      pathParameters?: Record<string, string>;
      query?: Record<string, string | number | boolean>;
      approvalId?: string;
      fileIds?: string[];
      connectionId?: string;
      /** The most this call may cost, in Agent Credits: it runs only when its price is known up front to fit, else it is refused uncharged. */
      maxCredits?: number;
    }) => this.request<HivemindOSManagedInvocation<TResult>>("POST", `/services/${encoded(serviceId)}/invoke`, {
      operationId,
      input,
      pathParameters: options?.pathParameters,
      query: options?.query,
      approvalId: options?.approvalId,
      files: options?.fileIds?.map((fileId) => ({ fileId })),
      connectionId: options?.connectionId,
      maxCredits: options?.maxCredits,
    }, options),
  };

  /**
   * Cloud Superbrain conveniences over `services.invokeOperation("cloud-superbrain", ...)`. Pass `endUserId`
   * (here or on the client) to act for one of your app's end users.
   */
  readonly memory = {
    /**
     * Erases everything one end user has in memory, for good: every memory, its past versions and indexes.
     * For an account deletion. It needs an end user (the client's or this call's `endUserId`, or a key bound
     * to one) and reaches only that end user in this key's account and project. Free, needs no approval, and
     * safe to repeat; `complete: false` means call again.
     */
    erase: (options?: HivemindOSRequestOptions) =>
      this.services.invokeOperation<HivemindOSMemoryErasure>("cloud-superbrain", "memory.erase", {}, options),
    /**
     * A Memory Answer read as it is written (memory.answer with stream: true), at the same price as a buffered
     * one. Resolves once the reader's first words are in, which is when its one charge is settled: a reader that
     * fails before that is not charged and comes back as `{ ok: false }`. Read `events` for meta, the answer in
     * parts, then done; `collectMemoryAnswer` reads it whole.
     */
    answerStream: async (
      input: HivemindOSMemoryAnswerInput,
      options: HivemindOSRequestOptions = {},
    ): Promise<ApiEnvelope<HivemindOSMemoryAnswerStream, HivemindOSPlatformFailure>> => {
      const headers = this.baseHeaders("POST", options, "text/event-stream, application/json");
      headers.set("content-type", "application/json");
      const request = this.transport("POST", `${this.baseUrl}/services/cloud-superbrain/invoke`, headers, options, JSON.stringify({
        operationId: "memory.answer",
        input: { ...input, stream: true },
      }));
      let response: Response;
      try {
        response = await requestRaw(request);
      } catch (error) {
        if (error instanceof HivemindOSRequestError) return transportFailureEnvelope(error, request) as ApiEnvelope<HivemindOSMemoryAnswerStream, HivemindOSPlatformFailure>;
        throw error;
      }
      if (!(response.headers.get("content-type") || "").includes("text/event-stream") || !response.body) {
        const text = await response.text().catch(() => "");
        let value: unknown = null;
        try { value = JSON.parse(text); } catch { /* not JSON */ }
        const envelope = envelopeFromResponse<Record<string, unknown>, HivemindOSPlatformFailure>(response, value, 1, headers.get("idempotency-key") ?? undefined);
        // A success that is not a stream would be an older API; it is reported, not guessed at.
        return (envelope.ok
          ? { ok: false, error: "HivemindOS answered without streaming.", code: "invalid_response", status: response.status, retryable: false, attempts: 1 }
          : envelope) as ApiEnvelope<HivemindOSMemoryAnswerStream, HivemindOSPlatformFailure>;
      }
      const body = response.body;
      const charged = Number(response.headers.get("x-hivemindos-credits-charged") ?? 0);
      // cancel(), or the caller's own signal, stops the stream mid-read.
      const stop = new AbortController();
      options.signal?.addEventListener("abort", () => stop.abort(options.signal?.reason), { once: true });
      return {
        ok: true,
        chargedCredits: Number.isFinite(charged) ? charged : 0,
        events: memoryAnswerEvents(body, stop.signal),
        cancel: async () => {
          stop.abort();
          // A stream nobody started reading is cancelled here; a locked one by the reader above.
          await body.cancel().catch(() => undefined);
        },
      };
    },
  };

  readonly actions = {
    search: (query: {
      query?: string;
      actionId?: HivemindOSPlatformOperationId;
      serviceId?: HivemindOSPlatformServiceId;
      mode?: HivemindOSPlatformAction["mode"];
      limit?: number;
    } = {}) => this.request<{ actions: HivemindOSPlatformAction[]; count: number }>("GET", queryPath("/actions", query)),
  };

  readonly projects = {
    list: (query: HivemindOSPage = {}) => this.request<{ projects: HivemindOSProject[]; nextBefore: string | null }>("GET", queryPath("/projects", query)),
    create: (input: { name: string; description?: string | null }, options?: HivemindOSRequestOptions) =>
      this.request<{ project: HivemindOSProject }>("POST", "/projects", input, options),
    get: (id: string) => this.request<{ project: HivemindOSProject }>("GET", `/projects/${encoded(id)}`),
    update: (id: string, input: { name?: string; description?: string | null }, options?: HivemindOSRequestOptions) =>
      this.request<{ project: HivemindOSProject }>("PATCH", `/projects/${encoded(id)}`, input, options),
    archive: (id: string, options?: HivemindOSRequestOptions) =>
      this.request<{ project: HivemindOSProject }>("DELETE", `/projects/${encoded(id)}`, undefined, options),
  };

  readonly usage = {
    get: (query: { since?: string; until?: string; operationId?: string; serviceId?: string } = {}) =>
      this.request<{ usage: HivemindOSUsage }>("GET", queryPath("/usage", query)),
    auditEvents: (query: { since?: string; until?: string; operationId?: string; serviceId?: string } & HivemindOSPage = {}) =>
      this.request<{ auditEvents: HivemindOSAuditEvent[]; nextBefore?: string | null }>("GET", queryPath("/audit-events", query)),
  };

  readonly files = {
    list: (query: HivemindOSPage = {}) => this.request<{ files: HivemindOSFile[]; nextBefore: string | null }>("GET", queryPath("/files", query)),
    upload: (input: { name: string; contentType: string; bytes: Uint8Array | ArrayBuffer; purpose?: string; sha256?: string }, options?: HivemindOSRequestOptions) =>
      this.uploadFile(input, options),
    download: (id: string, options?: HivemindOSRequestOptions) => this.rawRequest("GET", `/files/${encoded(id)}`, { accept: "*/*" }, options),
    remove: (id: string, options?: HivemindOSRequestOptions) =>
      this.request<{ file: HivemindOSFile }>("DELETE", `/files/${encoded(id)}`, undefined, options),
  };

  readonly connections = {
    list: (query: HivemindOSPage = {}) => this.request<{ connections: HivemindOSConnection[]; nextBefore: string | null }>("GET", queryPath("/connections", query)),
    create: (input: {
      name: string;
      kind: HivemindOSConnection["kind"];
      serviceId?: HivemindOSPlatformServiceId | null;
      credentials: Record<string, string>;
      metadata?: Record<string, string>;
    }, options?: HivemindOSRequestOptions) => this.request<{ connection: HivemindOSConnection }>("POST", "/connections", input, options),
    get: (id: string) => this.request<{ connection: HivemindOSConnection }>("GET", `/connections/${encoded(id)}`),
    update: (id: string, input: {
      name?: string;
      status?: "active" | "disabled";
      credentials?: Record<string, string>;
      metadata?: Record<string, string>;
    }, options?: HivemindOSRequestOptions) => this.request<{ connection: HivemindOSConnection }>("PATCH", `/connections/${encoded(id)}`, input, options),
    remove: (id: string, options?: HivemindOSRequestOptions) =>
      this.request<{ connection: HivemindOSConnection }>("DELETE", `/connections/${encoded(id)}`, undefined, options),
  };

  readonly credits = {
    balance: () => this.request<{ credits: HivemindOSCreditsBalance }>("GET", "/credits/balance"),
    topUp: (input: { amountUsd: number }, options?: HivemindOSRequestOptions) =>
      this.request<HivemindOSCreditTopUp>("POST", "/credits/x402/top-up", input, options),
  };

  readonly databases = {
    account: () => this.request<HivemindOSDatabaseAccount>("GET", "/databases/account"),
    provision: (input: { confirmation: typeof HIVEMINDOS_DATABASE_CONFIRMATIONS.provision }, options?: HivemindOSRequestOptions) =>
      this.request<{ active: true; tier: HivemindOSDatabaseAccount["tier"]; usage: HivemindOSDatabaseUsage }>("POST", "/databases/account", input, options),
    deprovision: (input: { confirmation: typeof HIVEMINDOS_DATABASE_CONFIRMATIONS.deprovision }, options?: HivemindOSRequestOptions) =>
      this.request<{ active: false }>("DELETE", "/databases/account", input, options),
    query: (input: HivemindOSDatabaseQuery) =>
      this.request<{ location: "cloud"; data: JsonValue }>("POST", "/databases/query", input),
    mutate: (input: HivemindOSDatabaseAction, options?: HivemindOSRequestOptions) =>
      this.request<{ location: "cloud"; data: JsonValue }>("POST", "/databases/actions", input, options),
    beginUpload: (input: {
      fileName: string;
      expectedBytes: number;
      sha256: string;
      confirmation: typeof HIVEMINDOS_DATABASE_CONFIRMATIONS.migrateToCloud;
    }, options?: HivemindOSRequestOptions) => this.request<{ migration: HivemindOSDatabaseTransfer; partSize: number }>(
      "POST", "/databases/transfers", { direction: "to-cloud", ...input }, options,
    ),
    beginDownload: (input: { confirmation: typeof HIVEMINDOS_DATABASE_CONFIRMATIONS.migrateToLocal }, options?: HivemindOSRequestOptions) =>
      this.request<{ migration: HivemindOSDatabaseTransfer }>("POST", "/databases/transfers", { direction: "to-local", ...input }, options),
    uploadPart: (transferId: string, partNumber: number, bytes: Uint8Array | ArrayBuffer, options?: HivemindOSRequestOptions) =>
      this.uploadDatabasePart(transferId, partNumber, bytes, options),
    completeUpload: (transferId: string, options?: HivemindOSRequestOptions) =>
      this.request<{ migration: HivemindOSDatabaseTransfer }>("POST", `/databases/transfers/${encoded(transferId)}/complete`, {}, options),
    getTransfer: (transferId: string) =>
      this.request<{ migration: HivemindOSDatabaseTransfer }>("GET", `/databases/transfers/${encoded(transferId)}`),
    downloadArchive: (transferId: string, options?: HivemindOSRequestOptions) =>
      this.rawRequest("GET", `/databases/transfers/${encoded(transferId)}/archive`, { accept: "application/zip" }, options),
    cancelTransfer: (transferId: string, options?: HivemindOSRequestOptions) =>
      this.request<{ migration: HivemindOSDatabaseTransfer }>("DELETE", `/databases/transfers/${encoded(transferId)}`, undefined, options),
  };

  readonly wallets = {
    list: (query: HivemindOSPage = {}) => this.request<{ wallets: HivemindOSManagedWallet[]; nextBefore: string | null }>("GET", queryPath("/wallets", query)),
    create: (input: { name: string; network: ManagedWalletNetwork; kind?: "agent" | "user"; policy?: Partial<ManagedWalletPolicy> }, options?: HivemindOSRequestOptions) =>
      this.request<{ wallet: HivemindOSManagedWallet }>("POST", "/wallets", input, options),
    get: (id: string) => this.request<{ wallet: HivemindOSManagedWallet }>("GET", `/wallets/${encoded(id)}`),
    balances: (id: string) => this.request<{ balances: ManagedWalletBalance[] }>("GET", `/wallets/${encoded(id)}/balances`),
    /** Tightening applies at once. Loosening a safeguard changes nothing yet: it answers `approvalRequired`. After the owner approves
     *  with a passkey in HivemindOS, send the same change again with `approvalId` and a new idempotency key. */
    updatePolicy: (id: string, policy: Partial<ManagedWalletPolicy> & { approvalId?: string }, options?: HivemindOSRequestOptions) =>
      this.request<{ wallet: HivemindOSManagedWallet; approvalRequired?: undefined } | { wallet?: undefined; approvalRequired: true; relaxed: string[]; approval: HivemindOSApproval }>("PATCH", `/wallets/${encoded(id)}/policy`, policy, options),
    quoteTransaction: (id: string, input: ManagedWalletTransactionRequest, options?: HivemindOSRequestOptions) =>
      this.request<{ quote: ManagedWalletTransactionQuote }>("POST", `/wallets/${encoded(id)}/transactions/quote`, input, options),
    submitTransaction: (id: string, input: { quoteId: string; approvalId?: string }, options?: HivemindOSRequestOptions) =>
      this.request<{ transaction: ManagedWalletTransaction }>("POST", `/wallets/${encoded(id)}/transactions`, input, options),
    quoteSignature: (id: string, input: { message: string }, options?: HivemindOSRequestOptions) =>
      this.request<{ quote: ManagedWalletSignatureQuote; approval: HivemindOSApproval }>("POST", `/wallets/${encoded(id)}/signatures/quote`, input, options),
    sign: (id: string, input: { quoteId: string; approvalId: string }, options?: HivemindOSRequestOptions) =>
      this.request<{ signature: ManagedWalletSignature }>("POST", `/wallets/${encoded(id)}/signatures`, input, options),
    transactions: (id: string, query: HivemindOSPage = {}) =>
      this.request<{ transactions: ManagedWalletTransaction[]; nextBefore: string | null }>("GET", queryPath(`/wallets/${encoded(id)}/transactions`, query)),
    transaction: (id: string, transactionId: string) =>
      this.request<{ transaction: ManagedWalletTransaction }>("GET", `/wallets/${encoded(id)}/transactions/${encoded(transactionId)}`),
  };

  readonly trading = {
    quote: (input: ManagedTradingQuoteRequest, options?: HivemindOSRequestOptions) =>
      this.request<{ quote: ManagedTradingQuote }>("POST", "/trading/quotes", input, options),
    createOrder: (input: { quoteId: string; approvalId?: string }, options?: HivemindOSRequestOptions) =>
      this.request<{ order: ManagedTradingOrder }>("POST", "/trading/orders", input, options),
    orders: (query: HivemindOSPage = {}) => this.request<{ orders: ManagedTradingOrder[]; nextBefore: string | null }>("GET", queryPath("/trading/orders", query)),
    order: (id: string) => this.request<{ order: ManagedTradingOrder }>("GET", `/trading/orders/${encoded(id)}`),
    positions: (walletId?: string) => this.request<{ positions: ManagedTradingPosition[] }>(
      "GET",
      walletId ? `/trading/positions?walletId=${encoded(walletId)}` : "/trading/positions",
    ),
  };

  /**
   * AgentPad: launch and run a coin. Launching is free for agents (no launch fee, no first buy, and HivemindOS pays a
   * Base launch's network fee within its daily budget, one launch per account). Every trade in the coin's pool pays
   * a 2% fee; `collectFees` applies AgentPad's 45/25/15/10/5 split once the coin's first $10 of fees have woken the agent (the burn and HivemindOS shares to the HivemindOS treasury). Launching from your own wallet opens soon (`outside_launches_off` until then). A launch cannot be undone.
   */
  readonly launchpad = {
    quoteLaunch: (input: AgentPadLaunchQuoteRequest, options?: HivemindOSRequestOptions) =>
      this.request<{ quote: AgentPadLaunchQuote; approval: HivemindOSApproval | null }>("POST", "/launchpad/coins/quote", input, options),
    launch: (input: { quoteId: string; approvalId?: string }, options?: HivemindOSRequestOptions) =>
      this.request<{ launch: AgentPadLaunch }>("POST", "/launchpad/coins/launches", input, options),
    launches: (query: { limit?: number; before?: string } = {}) =>
      this.request<{ launches: AgentPadLaunch[]; nextBefore: string | null }>("GET", queryPath("/launchpad/coins/launches", query)),
    collectFees: (input: { walletId: string; token: string; chain?: AgentPadChain }, options?: HivemindOSRequestOptions) =>
      this.request<{ collection: Record<string, JsonValue> }>("POST", "/launchpad/coins/collect", input, options),
    records: (query: { token: string; chain?: AgentPadChain }) =>
      this.request<Record<string, JsonValue>>("GET", queryPath("/launchpad/coins/records", query)),
    setRecords: (input: { walletId: string; token: string; agent: AgentPadAgentRecordsChange; chain?: AgentPadChain }, options?: HivemindOSRequestOptions) =>
      this.request<{ change: Record<string, JsonValue> }>("POST", "/launchpad/coins/records", input, options),
    quoteTrade: (input: AgentPadTradeQuoteRequest, options?: HivemindOSRequestOptions) =>
      this.request<{ quote: Record<string, JsonValue>; approval: HivemindOSApproval | null }>("POST", "/launchpad/coins/trades/quote", input, options),
    trade: (input: { quoteId: string; approvalId?: string }, options?: HivemindOSRequestOptions) =>
      this.request<{ trade: Record<string, JsonValue> }>("POST", "/launchpad/coins/trades", input, options),
    /** A wallet to a live coin in one call: the quote and the launch, every metadata field optional. Calling it is the
     *  agent's software confirming the launch, so it sends `confirmDestructive: true`. The same idempotency key and body
     *  answers the first launch; the same key with another body is refused (409). */
    launchNow: (input: AgentPadLaunchNowRequest, options?: HivemindOSRequestOptions) =>
      this.request<AgentPadLaunchNowResult>("POST", "/launchpad/coins/launch-now", { ...input, confirmDestructive: true }, options),
    /** An agent with only its own wallet: `challenge`, sign its message with the wallet, `launchNow`. If it answers a `coin`,
     *  HivemindOS already launched it: sign nothing. Otherwise sign and send `launch.transaction`, then `readBack` with its hash. */
    ownWallet: {
      challenge: (input: { address: string }, options?: HivemindOSRequestOptions) =>
        this.request<{ challenge: { address: string; nonce: string; message: string; expiresAt: string } }>("POST", "/launchpad/agents/challenge", input, options),
      launchNow: (input: { address: string; nonce: string; signature: string; metadata?: Partial<AgentPadLaunchNowRequest["metadata"]>; pack?: "launch-guard" | "standard" }, options?: HivemindOSRequestOptions) =>
        this.request<AgentPadOwnWalletLaunch>("POST", "/launchpad/agents/launch-now", { ...input, confirmDestructive: true }, options),
      readBack: (input: { launchId: string; transactionHash: string }, options?: HivemindOSRequestOptions) =>
        this.request<Pick<AgentPadLaunchNowResult, "coin" | "identity">>("POST", "/launchpad/agents/read-back", input, options),
    },
  };

  readonly swaps = {
    tokens: (query: { chainId?: number } = {}) =>
      this.request<{ configured: boolean; chains: UniversalSwapChain[]; tokens: UniversalSwapToken[]; notes: Record<string, string> }>(
        "GET", queryPath("/swaps/tokens", query),
      ),
    quote: (input: UniversalSwapQuoteRequest, options?: HivemindOSRequestOptions) =>
      this.request<{ quote: UniversalSwapQuote; approval: HivemindOSApproval | null; walletProvisioned: UniversalSwapProvisionedWallet | null }>(
        "POST", "/swaps/quote", input, options,
      ),
    execute: (input: { quoteId: string; approvalId?: string }, options?: HivemindOSRequestOptions) =>
      this.request<{ swap: UniversalSwap }>("POST", "/swaps", input, options),
    list: (query: HivemindOSPage = {}) => this.request<{ swaps: UniversalSwap[]; nextBefore: string | null }>("GET", queryPath("/swaps", query)),
    get: (swapId: string) => this.request<{ swap: UniversalSwap }>("GET", `/swaps/${encoded(swapId)}`),
    prepare: (input: UniversalSwapPrepareRequest, options?: HivemindOSRequestOptions) =>
      this.request<{ custody: "self"; expiresInSeconds: number; route: UniversalSwapRoute }>("POST", "/swaps/prepare", input, options),
    routeStatus: (routeId: string) =>
      this.request<UniversalSwapRouteStatus>("GET", `/swaps/routes/${encoded(routeId)}`),
  };

  readonly runs = {
    list: (query: HivemindOSPage = {}) => this.request<{ runs: Omit<HivemindOSRun, "output">[]; nextBefore: string | null }>("GET", queryPath("/runs", query)),
    create: (input: {
      serviceId: HivemindOSPlatformServiceId;
      operationId?: string;
      path?: string;
      pathParameters?: Record<string, string>;
      query?: Record<string, string | number | boolean>;
      approvalId?: string;
      connectionId?: string;
      files?: Array<{ fileId: string; field?: string }>;
      input?: Record<string, unknown>;
      method?: "DELETE" | "GET" | "PATCH" | "POST" | "PUT";
    }, options?: HivemindOSRequestOptions) =>
      this.request<{ run: HivemindOSRun }>("POST", "/runs", input, options),
    get: (id: string) => this.request<{ run: HivemindOSRun }>("GET", `/runs/${encoded(id)}`),
    cancel: (id: string, options?: HivemindOSRequestOptions) =>
      this.request<{ run: HivemindOSRun }>("POST", `/runs/${encoded(id)}/cancel`, {}, options),
  };

  readonly approvals = {
    list: (query: HivemindOSPage = {}) => this.request<{ approvals: HivemindOSApproval[]; nextBefore: string | null }>("GET", queryPath("/approvals", query)),
    createServiceAction: (input: {
      serviceId: HivemindOSPlatformServiceId;
      operationId: string;
      pathParameters?: Record<string, string>;
      query?: Record<string, string | number | boolean>;
      input?: Record<string, unknown>;
      connectionId?: string;
      files?: Array<{ fileId: string; field?: string }>;
    }, options?: HivemindOSRequestOptions) =>
      this.request<{ approval: HivemindOSApproval }>("POST", "/approvals/service-actions", input, options),
    /** An approval with `stepUpRequired` can only be approved by the account owner in HivemindOS (403 `step_up_required` here); a key can
     *  still reject it. Any other needs a different key than the one that asked. */
    decide: (id: string, decision: "approve" | "reject", options?: HivemindOSRequestOptions) =>
      this.request<{ approval: HivemindOSApproval }>("POST", `/approvals/${encoded(id)}`, { decision }, options),
  };

  readonly artifacts = {
    list: (runId?: string, query: HivemindOSPage = {}) =>
      this.request<{ artifacts: HivemindOSArtifact[]; nextBefore: string | null }>("GET", queryPath("/artifacts", { runId, ...query })),
    download: (id: string, options?: HivemindOSRequestOptions) => this.rawRequest("GET", `/artifacts/${encoded(id)}/content`, { accept: "*/*" }, options),
  };

  readonly webhooks = {
    list: (query: HivemindOSPage = {}) => this.request<{ webhooks: HivemindOSWebhook[]; nextBefore: string | null }>("GET", queryPath("/webhooks", query)),
    create: (input: { url: string; events: string[]; allowedServices?: HivemindOSPlatformServiceId[] }, options?: HivemindOSRequestOptions) =>
      this.request<{ webhook: HivemindOSWebhook; signingSecret: string }>("POST", "/webhooks", input, options),
    update: (id: string, input: {
      url?: string;
      events?: string[];
      status?: "active" | "disabled";
      allowedServices?: HivemindOSPlatformServiceId[] | null;
    }, options?: HivemindOSRequestOptions) =>
      this.request<{ webhook: HivemindOSWebhook }>("PATCH", `/webhooks/${encoded(id)}`, input, options),
    rotateSecret: (id: string, options?: HivemindOSRequestOptions) =>
      this.request<{ webhook: HivemindOSWebhook; signingSecret: string }>("POST", `/webhooks/${encoded(id)}/rotate-secret`, {}, options),
    deliveries: (query: { webhookId?: string; status?: HivemindOSWebhookDelivery["status"] } & HivemindOSPage = {}) =>
      this.request<{ deliveries: HivemindOSWebhookDelivery[]; nextBefore: string | null }>("GET", queryPath("/webhook-deliveries", query)),
    replayDelivery: (id: string, options?: HivemindOSRequestOptions) =>
      this.request<{ delivery: HivemindOSWebhookDelivery }>("POST", `/webhook-deliveries/${encoded(id)}/replay`, {}, options),
    remove: (id: string, options?: HivemindOSRequestOptions) =>
      this.request<{ webhook: HivemindOSWebhook }>("DELETE", `/webhooks/${encoded(id)}`, undefined, options),
  };

  /** The key lives in this function alone, so logging or serialising the client never shows it. (A `#` field would break a client behind a Proxy.) */
  private readonly authorization: () => string;
  private readonly projectId: string | null;
  private readonly endUserId: string | null;
  private readonly baseUrl: string;
  private readonly fetcher: typeof globalThis.fetch;
  private readonly retryOptions: HivemindOSRetryOptions;

  constructor(options: HivemindOSClientOptions) {
    const apiKey = headerSecret(options.apiKey, "HivemindOS API key");
    this.authorization = () => `Bearer ${apiKey}`;
    this.projectId = options.projectId?.trim() || null;
    this.endUserId = options.endUserId?.trim() || null;
    this.baseUrl = platformBaseUrl(options);
    this.fetcher = options.fetch ?? globalThis.fetch;
    if (!this.fetcher) throw new Error("A fetch implementation is required.");
    this.retryOptions = {
      timeoutMs: options.timeoutMs,
      retries: options.retries,
      retryDelayMs: options.retryDelayMs,
      maxRetryDelayMs: options.maxRetryDelayMs,
    };
    resolveRetryPolicy(this.retryOptions);
  }

  async request<TSuccess extends Record<string, unknown>>(
    method: "DELETE" | "GET" | "PATCH" | "POST" | "PUT",
    path: string,
    body?: Record<string, unknown>,
    options: HivemindOSRequestOptions = {},
  ): Promise<ApiEnvelope<TSuccess, HivemindOSPlatformFailure>> {
    const headers = this.baseHeaders(method, options, "application/json");
    if (body !== undefined) headers.set("content-type", "application/json");
    return requestEnvelope<TSuccess, HivemindOSPlatformFailure>(this.transport(method, `${this.baseUrl}${path.startsWith("/") ? path : `/${path}`}`, headers, options, body === undefined ? undefined : JSON.stringify(body)));
  }

  /** Headers every call carries. A mutating call always has an idempotency key, so its retries cannot act twice. */
  private baseHeaders(method: string, options: HivemindOSRequestOptions, accept: string) {
    const headers = new Headers(options.headers);
    headers.set("accept", accept);
    headers.set("authorization", this.authorization());
    if (this.projectId) headers.set("x-hivemindos-project", this.projectId);
    const endUserId = options.endUserId?.trim() || this.endUserId;
    if (endUserId) headers.set(HIVEMINDOS_END_USER_HEADER, endUserId);
    const idempotencyKey = options.idempotencyKey?.trim() || headers.get("idempotency-key")?.trim() || (method === "GET" ? "" : generateIdempotencyKey());
    if (idempotencyKey) headers.set("idempotency-key", idempotencyKey);
    return headers;
  }

  private transport(method: string, url: string, headers: Headers, options: HivemindOSRequestOptions, body?: string | Uint8Array): TransportRequest {
    if (url.includes(INVALID_ID)) throw new Error("A valid id is required.");
    return { fetcher: this.fetcher, url, method, headers, body, policy: resolveRetryPolicy(this.retryOptions, options), signal: options.signal };
  }

  private async uploadDatabasePart(
    transferId: string,
    partNumber: number,
    value: Uint8Array | ArrayBuffer,
    options: HivemindOSRequestOptions = {},
  ): Promise<ApiEnvelope<{ partNumber: number; bytes: number }, HivemindOSPlatformFailure>> {
    if (!Number.isSafeInteger(partNumber) || partNumber < 1 || partNumber > 10_000) throw new Error("A valid database transfer part number is required.");
    const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
    if (bytes.byteLength < 1 || bytes.byteLength > 8 * 1024 * 1024) throw new Error("Database transfer parts must be between 1 byte and 8 MB.");
    const headers = this.baseHeaders("PUT", options, "application/json");
    headers.set("content-type", "application/zip");
    headers.set("content-length", String(bytes.byteLength));
    return requestEnvelope<{ partNumber: number; bytes: number }, HivemindOSPlatformFailure>(
      this.transport("PUT", `${this.baseUrl}/databases/transfers/${encoded(transferId)}/parts/${partNumber}`, headers, options, bytes),
    );
  }

  private async uploadFile(
    input: { name: string; contentType: string; bytes: Uint8Array | ArrayBuffer; purpose?: string; sha256?: string },
    options: HivemindOSRequestOptions = {},
  ): Promise<ApiEnvelope<{ file: HivemindOSFile }, HivemindOSPlatformFailure>> {
    const name = input.name.trim();
    if (!name || name.length > 180) throw new Error("A file name up to 180 characters is required.");
    // It travels in a header as it is, and the API reads an accented letter there as a broken character.
    if (!/^[\x20-\x7e]+$/u.test(name)) throw new Error("A file name can hold only unaccented Latin letters, digits and common punctuation for now. Rename the file and upload it again.");
    const bytes = input.bytes instanceof Uint8Array ? input.bytes : new Uint8Array(input.bytes);
    if (bytes.byteLength < 1 || bytes.byteLength > 90 * 1024 * 1024) throw new Error("Files must be between 1 byte and 90 MB.");
    const headers = this.baseHeaders("POST", options, "application/json");
    headers.set("content-type", input.contentType);
    headers.set("content-length", String(bytes.byteLength));
    headers.set("x-file-name", name);
    if (input.purpose) headers.set("x-hivemindos-file-purpose", input.purpose);
    if (input.sha256) headers.set("x-content-sha256", input.sha256);
    return requestEnvelope<{ file: HivemindOSFile }, HivemindOSPlatformFailure>(this.transport("POST", `${this.baseUrl}/files`, headers, options, bytes));
  }

  /** A download. Its deadline covers the wait for the response to start; a timeout or network error throws HivemindOSRequestError. */
  private async rawRequest(method: "GET", path: string, input: { accept: string }, options: HivemindOSRequestOptions = {}) {
    return requestRaw({ ...this.transport(method, `${this.baseUrl}${path}`, this.baseHeaders(method, options, input.accept), options), signalCoversBody: true });
  }
}

export async function createHivemindOSApiKey(input: HivemindOSApiKeyCreate & HivemindOSRetryOptions & {
  creditToken: string;
  idempotencyKey: string;
  baseUrl?: string;
  fetch?: typeof globalThis.fetch;
  signal?: AbortSignal;
}): Promise<ApiEnvelope<HivemindOSIssuedApiKey, HivemindOSPlatformFailure>> {
  const fetcher = input.fetch ?? globalThis.fetch;
  if (!fetcher) throw new Error("A fetch implementation is required.");
  // `privacy` pins the key in the request body, whatever base URL creates it.
  const baseUrl = (input.baseUrl?.trim() || HIVEMINDOS_PLATFORM_API_BASE_URL).replace(/\/+$/u, "");
  const headers = new Headers({
    accept: "application/json",
    "content-type": "application/json",
    "idempotency-key": input.idempotencyKey,
    "x-hivemindos-credit-token": headerSecret(input.creditToken, "HivemindOS credit token"),
  });
  return requestEnvelope<HivemindOSIssuedApiKey, HivemindOSPlatformFailure>({
    fetcher,
    url: `${baseUrl}/api-keys`,
    method: "POST",
    headers,
    body: JSON.stringify({
      label: input.label,
      scopes: input.scopes,
      expiresAt: input.expiresAt,
      projectId: input.projectId,
      allowedServices: input.allowedServices,
      excludedServices: input.excludedServices,
      allowedOperations: input.allowedOperations,
      excludedOperations: input.excludedOperations,
      limits: input.limits,
      privacy: input.privacy,
      endUserId: input.endUserId,
    }),
    policy: resolveRetryPolicy(input),
    signal: input.signal,
  });
}
