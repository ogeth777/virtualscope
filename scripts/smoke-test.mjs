import assert from "node:assert/strict";

const baseUrl = (process.env.VIRTUALSCOPE_BASE_URL || "https://virtualscope.lol").replace(/\/$/, "");
const timeoutMs = 20_000;
const expectedVersion = process.env.EXPECTED_RELEASE_VERSION || "1.4.0";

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
  assert.match(html, /https:\/\/virtualscope\.lol\/mcp/);\n  assert.match(html, /monitor_agent_watchlist/);
});

await run("agent skill", async () => {
  const { response } = await request("/SKILL.md", "text/markdown");
  const text = await response.text();
  assert.match(text, /name: virtualscope/);
  assert.ok(text.includes(`version: ${expectedVersion}\\n---`));
});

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
  assert.ok(data.components.schemas.TokenRecord);
});

await run("robots.txt and sitemap", async () => {
  const robots = await (await request("/robots.txt", "text/plain")).response.text();
  assert.match(robots, /Sitemap:\s*https:\/\/virtualscope\.lol\/sitemap\.xml/i);
  const sitemap = await (await request("/sitemap.xml", "application/xml")).response.text();
  assert.match(sitemap, /<(?:urlset|sitemapindex)[\s>]/i);
});

for (const chain of ["BASE", "SOLANA", "ROBINHOOD"]) {
  await run(`market API: ${chain}`, async () => {
    const data = await json(`/api/markets?chain=${chain}&page=1`);
    assert.equal(data.chain, chain);
    assert.ok(Array.isArray(data.tokens), "tokens must be an array");
    assert.ok(Number.isInteger(data.page), "page must be an integer");
  });
}

console.log(`\n${checks.length} smoke checks passed against ${baseUrl}`);
