// What the first npm release was reviewed for (2026-12-25): credentials, uncertain retries, paging and the package itself.
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { inspect } from "node:util";
import test from "node:test";

import { HIVEMINDOS_PLATFORM_OPERATION_IDS, HivemindOSClient, createHivemindOSApiKey } from "../dist/index.js";

const recorder = (answer) => {
  const calls = [];
  return { calls, fetch: async (url, init) => { calls.push({ url: String(url), init }); return answer(calls.length); } };
};
const client = (fetch, more = {}) => new HivemindOSClient({ apiKey: "hmos_live_secret", fetch, ...more });
const listen = (handler) => new Promise((resolve) => {
  const server = createServer(handler).listen(0, "127.0.0.1", () => resolve({ server, origin: `http://127.0.0.1:${server.address().port}` }));
});

test("a redirect is never followed, so no credential reaches another origin", async () => {
  let reached = 0;
  const other = await listen((_request, response) => { reached += 1; response.end("{}"); });
  const api = await listen((_request, response) => { response.writeHead(307, { location: `${other.origin}/taken` }); response.end(); });
  try {
    const made = await createHivemindOSApiKey({ creditToken: "credit-secret", label: "x", scopes: [], idempotencyKey: "redirect-1", baseUrl: api.origin });
    assert.equal(made.ok, false);
    assert.equal(made.status, 307);
    const file = await new HivemindOSClient({ apiKey: "hmos_live_secret", baseUrl: api.origin }).files.download("f1");
    assert.equal(file.ok, false);
    assert.equal(reached, 0);
  } finally {
    api.server.close(); other.server.close();
  }
});

test("the key is in no printout of the client and in no error", async () => {
  const hive = client(recorder(() => Response.json({ ok: true })).fetch);
  assert.ok(!inspect(hive, { depth: 9, showHidden: true }).includes("hmos_live_secret"));
  assert.ok(!JSON.stringify(hive).includes("hmos_live_secret"));
  assert.throws(() => new HivemindOSClient({ apiKey: "hmos_live\nsecret" }), (error) => !error.message.includes("secret"));
  await assert.rejects(createHivemindOSApiKey({ creditToken: "credit\nsecret", label: "x", scopes: [], idempotencyKey: "bad-token-1" }), (error) => !error.message.includes("secret"));
});

test("a 409 for a request still running is in_progress and retryable; any other 409 stays a conflict", async () => {
  const answer = (error) => client(recorder(() => Response.json({ ok: false, error }, { status: 409 })).fetch).projects.create({ name: "x" });
  const running = await answer("That request is still in progress.");
  assert.deepEqual([running.code, running.retryable, running.status], ["in_progress", true, 409]);
  // The server's words for a top-up whose payment is not settled yet (platform-api index.ts).
  for (const error of ["That payment is already being confirmed.", "That payment is still being confirmed. Use a new Idempotency-Key only if you are making a new payment."]) {
    const paying = await answer(error);
    assert.deepEqual([paying.code, paying.retryable], ["in_progress", true]);
  }
  const conflict = await answer("That name is taken.");
  assert.deepEqual([conflict.code, conflict.retryable], ["conflict", false]);
});

test("a client behind a Proxy still sends its key", async () => {
  const { fetch, calls } = recorder(() => Response.json({ ok: true }));
  const proxied = new Proxy(client(fetch), {});
  await proxied.request("GET", "/projects");
  await proxied.projects.list();
  for (const { init } of calls) assert.equal(init.headers.get("authorization"), "Bearer hmos_live_secret");
  assert.equal(calls.length, 2);
});

test("a call that got no answer says why and keeps the original error", async () => {
  const refusal = new Error("The payment is over your cap.");
  const result = await client(async () => { throw refusal; }).credits.topUp({ amountUsd: 5 });
  assert.equal(result.code, "network_error");
  assert.match(result.error, /The payment is over your cap/);
  assert.equal(result.cause, refusal);
  assert.ok(!Object.keys(result).includes("cause"));
});

test("aborting stops a download that has started", { timeout: 5_000 }, async () => {
  const api = await listen((_request, response) => { response.writeHead(200); response.write("part"); });
  try {
    const stop = new AbortController();
    const file = await new HivemindOSClient({ apiKey: "hmos_live_secret", baseUrl: api.origin }).files.download("f1", { signal: stop.signal });
    const body = file.arrayBuffer();
    setTimeout(() => stop.abort(), 20);
    await assert.rejects(body);
  } finally {
    api.server.closeAllConnections(); api.server.close();
  }
});

test("a signal shared by many downloads keeps no listener once each has answered", async () => {
  const shared = new AbortController();
  const { fetch } = recorder((count) => count < 4 ? new Response("", { status: 503 }) : new Response("ok"));
  await (await client(fetch, { retries: 3, retryDelayMs: 0 }).files.download("f1", { signal: shared.signal })).text();
  assert.equal(getEventListeners(shared.signal, "abort").length, 0);
});

test("a very long timeout does not fire at once", async () => {
  const slow = async () => { await new Promise((resolve) => setTimeout(resolve, 30)); return Response.json({ ok: true, projects: [] }); };
  assert.equal((await client(slow, { timeoutMs: Number.MAX_SAFE_INTEGER }).projects.list()).ok, true);
});

test("an empty id or a dot segment is refused before any request, as a rejection", async () => {
  const { fetch, calls } = recorder(() => Response.json({ ok: true }));
  for (const id of ["", " ", ".", ".."]) {
    await assert.rejects(client(fetch).files.remove(id), /valid id/);
    await assert.rejects(client(fetch).files.download(id), /valid id/);
  }
  assert.equal(calls.length, 0);
});

test("lists page with limit and before", async () => {
  const { fetch, calls } = recorder(() => Response.json({ ok: true }));
  const hive = client(fetch), page = { limit: 10, before: "2026-12-25T00:00:00.000Z" };
  const lists = [hive.apiKeys, hive.projects, hive.files, hive.connections, hive.wallets, hive.swaps, hive.runs, hive.approvals, hive.webhooks];
  for (const resource of lists) await resource.list(page);
  await hive.trading.orders(page);
  await hive.wallets.transactions("w1", page);
  await hive.artifacts.list("r1", page);
  await hive.runs.list();
  assert.equal(calls.pop().url, "https://api.hivemindos.app/v1/runs");
  for (const { url } of calls) assert.match(url, /[?&]limit=10&before=2026-12-25T00%3A00%3A00\.000Z$/);
  assert.equal(calls.length, lists.length + 3);
});

test("a file name a header cannot hold is refused with a reason; 90 MB is allowed", async () => {
  const { fetch, calls } = recorder(() => Response.json({ ok: true }));
  const upload = (name, size) => client(fetch).files.upload({ name, contentType: "application/pdf", bytes: new Uint8Array(size) });
  await assert.rejects(upload("日本.pdf", 1), /Latin/);
  await assert.rejects(upload("résumé.pdf", 1), /unaccented/);
  assert.equal(calls.length, 0);
  assert.equal((await upload("report.pdf", 26 * 1024 * 1024)).ok, true);
  await assert.rejects(upload("report.pdf", 90 * 1024 * 1024 + 1), /90 MB/);
});

test("keys can be limited to AgentPad operations", () => {
  assert.ok(HIVEMINDOS_PLATFORM_OPERATION_IDS.includes("launchpad.ballpit.quote"));
});

test("the package names its public source, one version, and loads with require()", (context) => {
  const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const lock = JSON.parse(readFileSync(new URL("../package-lock.json", import.meta.url), "utf8"));
  assert.equal(manifest.repository.url, "git+https://github.com/LiamVisionary/hivemindos-sdk.git");
  assert.deepEqual([lock.version, lock.packages[""].version], [manifest.version, manifest.version]);
  if (!process.features.require_module) return context.skip("this Node cannot require an ES module");
  assert.equal(typeof createRequire(import.meta.url)("@hivemindos/sdk").HivemindOSClient, "function");
});
