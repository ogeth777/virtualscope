import assert from "node:assert/strict";

const baseUrl = (process.env.VIRTUALSCOPE_BASE_URL || "https://virtualscope.lol").replace(/\/$/, "");
const timeoutMs = 20_000;
const expectedVersion = process.env.EXPECTED_RELEASE_VERSION || "1.4.1";

async function request(path, expectedType) {
  const response = await fetch(new URL(path, baseUrl), {
    headers: { "user-agent": "VirtualScope-smoke-test/1.0" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  assert.equal(response.status, 200, `${path}: expected HTTP 200, received ${response.status}`);
  const contentType = response.headers.get("content-type") || "";
  assert.ok(contentType.includes(expectedType), `${path}: unexpected content-type ${contentType}`);
  return { response, contentType };
}

async function json(path) {
  const { response } = await request(path, "json");
  return response.json();
}

const checks = [];

async function run(name, fn) {
  await fn();
  checks.push(name);
  console.log(`PASS ${name}`);
}

await run("health endpoint", async () => {
  const data = await json("/health");
  assert.equal(data.status, "ok");
  assert.equal(data.version, expectedVersion);
});

await run("homepage", async () => {
  const { response } = await request("/", "text/html");
  const html = await response.text();
  assert.match(html, /VirtualScope/i);
});

await run("agent guide", async () => {
  const { response } = await request("/agents", "text/html");
  const html = await response.text();
  assert.match(html, /https:\/\/virtualscope\.lol\/mcp/);
  if (process.env.TEST_WATCHLIST !== "0") assert.match(html, /monitor_agent_watchlist/);
});

await run("agent skill", async () => {
  const { response } = await request("/SKILL.md", "text/markdown");
  const text = await response.text();
  assert.match(text, /name: virtualscope/);
  assert.ok(text.includes(`version: ${expectedVersion}\n---`));
});

if (process.env.TEST_WATCHLIST !== "0") {
  await run("REST watchlist returns next-run baseline and lifecycle alerts", async () => {
    const page = await json("/api/markets?chain=BASE&page=1");
    const token = page.tokens?.[0];
    assert.ok(token, "market API did not return a token for the watchlist test");
    const identity = token.uid
      ? { chain: token.chain, uid: token.uid }
      : { chain: token.chain, address: token.address };
    assert.ok(identity.uid || identity.address, "sample token has no stable UID or address");
    const baseline = [{
      ...identity,
      priceUsd: Number(token.price) > 0 ? Number(token.price) / 2 : 1,
      marketCapUsd: Number(token.marketCap) > 0 ? Number(token.marketCap) / 2 : 1,
      volume24hUsd: Number(token.volume) > 0 ? Number(token.volume) / 2 : 1,
      status: "CI_PREVIOUS_STATUS",
      tokenAddress: null,
      observedAt: new Date(Date.now() - 60_000).toISOString(),
    }];
    const response = await fetch(new URL("/api/watchlist", baseUrl), {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": "VirtualScope-smoke-test/1.0" },
      body: JSON.stringify({ items: [identity], baseline, thresholds: { priceChangePercent: 1, marketCapChangePercent: 1, volumeChangePercent: 1 } }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.successful, 1);
    assert.ok(data.items[0].changes);
    assert.ok(data.items[0].alerts.some((alert) => alert.metric === "status"));
    assert.equal(data.baselineForNextRun.length, 1);
    const invalid = await fetch(new URL("/api/watchlist", baseUrl), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: [] }), signal: AbortSignal.timeout(timeoutMs) });
    assert.equal(invalid.status, 400);
  });
}

await run("LLM guide", async () => {
  const { response } = await request("/llms.txt", "text/plain");
  const text = await response.text();
  assert.match(text, /https:\/\/virtualscope\.lol\/mcp/);
});

await run("MCP connection manifest", async () => {
  const data = await json("/mcp.json");
  assert.equal(data.mcpServers.virtualscope.type, "streamable-http");
  assert.equal(data.mcpServers.virtualscope.url, "https://virtualscope.lol/mcp");
});

await run("machine-readable agent manifest", async () => {
  const data = await json("/.well-known/virtualscope.json");
  assert.equal(data.name, "VirtualScope");
  assert.equal(data.mcp.url, "https://virtualscope.lol/mcp");
});

await run("OpenAPI 3.1 specification", async () => {
  const data = await json("/openapi.json");
  assert.equal(data.openapi, "3.1.0");
  assert.equal(data.info?.version, expectedVersion);
  assert.ok(data.paths["/api/markets"]);
  assert.ok(data.paths["/api/token"]);
  assert.ok(data.paths["/api/chart"]);
  if (process.env.TEST_WATCHLIST !== "0") assert.ok(data.paths["/api/watchlist"]?.post);
  assert.ok(data.components.schemas.TokenRecord);
  if (process.env.TEST_MARKET_DATA !== "0") {
    assert.deepEqual(data.components.schemas.TokenRecord.properties.price.type, ["number", "null"]);
    assert.ok(data.components.schemas.TokenRecord.properties.marketDataStatus);
    assert.ok(data.components.schemas.TokenRecord.properties.marketDataCoverage);
  }
});

await run("robots.txt and sitemap", async () => {
  const robots = await (await request("/robots.txt", "text/plain")).response.text();
  assert.match(robots, /Sitemap:\s*https:\/\/virtualscope\.lol\/sitemap\.xml/i);
  const sitemap = await (await request("/sitemap.xml", "application/xml")).response.text();
  assert.match(sitemap, /<(?:urlset|sitemapindex)[\s>]/i);
});

if (process.env.TEST_MARKETS !== "0") {
  for (const chain of ["BASE", "SOLANA", "ROBINHOOD"]) {
  await run(`market API: ${chain}`, async () => {
    const data = await json(`/api/markets?chain=${chain}&page=1`);
    assert.equal(data.chain, chain);
    assert.ok(Array.isArray(data.tokens), "tokens must be an array");
    if (process.env.TEST_MARKET_DATA !== "0") {
      assert.ok(data.tokens.every((token) => ["onchain", "prelaunch", "unavailable", "deferred"].includes(token.marketDataStatus)), "every token must expose a market-data status");
      assert.ok(data.tokens.every((token) => token.marketDataStatus === "onchain" || (token.price === null && token.change === null && token.fdv === null && token.volume === null && token.liquidity === null)), "unquoted tokens must not expose synthetic DEX market metrics");
      assert.ok(data.tokens.every((token) => token.marketDataStatus !== "onchain" || (typeof token.price === "number" && token.price > 0 && token.marketDataSource === "DexPaprika" && ["full", "price_only"].includes(token.marketDataCoverage))), "on-chain prices must be verified DexPaprika prices with declared coverage");
      assert.ok(data.tokens.every((token) => token.marketDataStatus !== "deferred" || (token.price === null && token.marketDataCoverage === "not_checked")), "deferred lookups must not expose unverified prices");
      assert.ok(data.tokens.every((token) => token.marketDataStatus === "onchain" || token.marketDataCoverage === (token.marketDataStatus === "deferred" ? "not_checked" : "none")), "non-onchain coverage must be explicit");
    }
    assert.ok(Number.isInteger(data.page), "page must be an integer");
  });
}

} else {
  console.log("SKIP market API checks (TEST_MARKETS=0)");
}

console.log(`\n${checks.length} smoke checks passed against ${baseUrl}`);
