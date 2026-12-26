import assert from "node:assert/strict";

const endpoint = new URL("/mcp", process.env.VIRTUALSCOPE_BASE_URL || "https://virtualscope.lol");
const release = process.env.EXPECTED_RELEASE_VERSION || "1.4.0";
const expectedToolCount = Number(process.env.EXPECTED_MCP_TOOL_COUNT || "7");
const testWatchlist = process.env.TEST_WATCHLIST !== "0";
let sampleToken = null;
const legacy = "2025-11-25";
const current = "2026-07-28";
const checks = [];

async function run(name, fn) {
  await fn();
  checks.push(name);
  console.log(`PASS ${name}`);
}

function meta() {
  return {
    "io.modelcontextprotocol/protocolVersion": current,
    "io.modelcontextprotocol/clientInfo": { name: "virtualscope-ci", version: "1.0.0" },
    "io.modelcontextprotocol/clientCapabilities": {},
  };
}

async function rpc(method, params = {}, options = {}) {
  const headers = {
    accept: "application/json, text/event-stream",
    "content-type": "application/json",
    "Mcp-Method": method,
  };
  if (options.version) headers["MCP-Protocol-Version"] = options.version;
  if (options.name) headers["Mcp-Name"] = options.name;
  const response = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(30_000),
  });
  let body;
  try { body = await response.json(); }
  catch { throw new Error(`${method}: expected JSON, HTTP ${response.status}`); }
  return { response, body };
}

await run("legacy initialize reports release version", async () => {
  const { response, body } = await rpc("initialize", {
    protocolVersion: legacy, capabilities: {},
    clientInfo: { name: "virtualscope-ci", version: "1.0.0" },
  });
  assert.equal(response.status, 200);
  assert.equal(body.result.protocolVersion, legacy);
  assert.equal(body.result.serverInfo.version, release);
});

await run("legacy tools/list exposes the expected tool catalogue", async () => {
  const { response, body } = await rpc("tools/list", {}, { version: legacy });
  assert.equal(response.status, 200);
  const names = body.result.tools.map((tool) => tool.name);
  for (const name of ["search_agent_tokens","list_agent_tokens","get_agent_token","get_agent_price_history","get_market_snapshot","get_site_agent_activity", ...(expectedToolCount >= 7 ? ["monitor_agent_watchlist"] : [])]) {
    assert.ok(names.includes(name), `missing MCP tool: ${name}`);
  }
});

await run("current initialize reports release version", async () => {
  const { response, body } = await rpc("initialize", { _meta: meta() }, { version: current });
  assert.equal(response.status, 200);
  assert.equal(body.result.protocolVersion, current);
  assert.equal(body.result.serverInfo.version, release);
});

await run("current tools/list returns complete tool catalogue", async () => {
  const { response, body } = await rpc("tools/list", { _meta: meta() }, { version: current });
  assert.equal(response.status, 200);
  assert.equal(body.result.resultType, "complete");
  assert.equal(body.result.tools.length, expectedToolCount);
});

await run("tools/call reaches the live market API", async () => {
  const { response, body } = await rpc("tools/call", {
    _meta: meta(), name: "list_agent_tokens",
    arguments: { chain: "BASE", page: 1, limit: 1 },
  }, { version: current, name: "list_agent_tokens" });
  assert.equal(response.status, 200);
  assert.equal(body.result.isError, false);
  const data = JSON.parse(body.result.content[0].text);
  assert.equal(data.chain, "BASE");
  assert.ok(Array.isArray(data.tokens));
  assert.ok(data.tokens.length <= 1);
  sampleToken = data.tokens[0] || null;
});

if (testWatchlist) {
  await run("monitor_agent_watchlist compares a saved baseline and returns the next baseline", async () => {
    assert.ok(sampleToken, "market API did not return a token for the watchlist test");
    const identity = sampleToken.uid
      ? { chain: sampleToken.chain, uid: sampleToken.uid }
      : { chain: sampleToken.chain, address: sampleToken.address };
    assert.ok(identity.uid || identity.address, "sample token has no stable UID or address");
    const baseline = {
      ...identity,
      priceUsd: Number(sampleToken.price) > 0 ? Number(sampleToken.price) / 2 : 1,
      marketCapUsd: Number(sampleToken.marketCap) > 0 ? Number(sampleToken.marketCap) / 2 : 1,
      volume24hUsd: Number(sampleToken.volume) > 0 ? Number(sampleToken.volume) / 2 : 1,
      status: "CI_PREVIOUS_STATUS",\n      tokenAddress: null,\n      observedAt: new Date(Date.now() - 60_000).toISOString(),
    };
    const { response, body } = await rpc("tools/call", {
      _meta: meta(),
      name: "monitor_agent_watchlist",
      arguments: {
        items: [identity],
        baseline: [baseline],
        thresholds: { priceChangePercent: 1, marketCapChangePercent: 1, volumeChangePercent: 1 },
      },
    }, { version: current, name: "monitor_agent_watchlist" });
    assert.equal(response.status, 200);
    assert.equal(body.result.isError, false);
    const data = JSON.parse(body.result.content[0].text);
    assert.equal(data.itemCount, 1);
    assert.equal(data.successful, 1);
    assert.equal(data.items[0].status, "ok");
    assert.ok(data.items[0].changes);
    assert.ok(data.items[0].alerts.length > 0);\n    assert.ok(data.items[0].alerts.some((alert) => alert.metric === "status"));
    assert.equal(data.baselineForNextRun.length, 1);
    assert.equal(data.baselineForNextRun[0].chain, identity.chain);
    assert.ok(data.baselineForNextRun[0].observedAt);\n    assert.ok(Object.hasOwn(data.baselineForNextRun[0], "tokenAddress"));
  });
}

await run("unknown tools return invalid-params", async () => {
  const { response, body } = await rpc("tools/call", {
    _meta: meta(), name: "virtualscope_unknown_tool", arguments: {},
  }, { version: current, name: "virtualscope_unknown_tool" });
  assert.equal(response.status, 400);
  assert.equal(body.error.code, -32602);
});

console.log(`\n${checks.length} MCP protocol checks passed against ${endpoint.origin}`);
