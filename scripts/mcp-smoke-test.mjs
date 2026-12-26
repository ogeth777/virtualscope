import assert from "node:assert/strict";

const endpoint = new URL("/mcp", process.env.VIRTUALSCOPE_BASE_URL || "https://virtualscope.lol");
const release = "1.3.1";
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

await run("legacy tools/list exposes all six tools", async () => {
  const { response, body } = await rpc("tools/list", {}, { version: legacy });
  assert.equal(response.status, 200);
  const names = body.result.tools.map((tool) => tool.name);
  for (const name of ["search_agent_tokens","list_agent_tokens","get_agent_token","get_agent_price_history","get_market_snapshot","get_site_agent_activity"]) {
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
  assert.equal(body.result.tools.length, 6);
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
});

await run("unknown tools return invalid-params", async () => {
  const { response, body } = await rpc("tools/call", {
    _meta: meta(), name: "virtualscope_unknown_tool", arguments: {},
  }, { version: current, name: "virtualscope_unknown_tool" });
  assert.equal(response.status, 400);
  assert.equal(body.error.code, -32602);
});

console.log(`\\n${checks.length} MCP protocol checks passed against ${endpoint.origin}`);
