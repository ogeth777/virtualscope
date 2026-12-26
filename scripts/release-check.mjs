import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { transform } from "esbuild";
import { APP_SOURCE } from "../src/ui.js";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const [pkgText, registryText, legacyBundle, metadata, handler, entry, wrangler, watchlist, market] = await Promise.all([
  read("../package.json"),
  read("../server.json"),
  read("../worker.js"),
  read("../src/metadata.js"),
  read("../src/handler.js"),
  read("../src/index.js"),
  read("../wrangler.toml"),
  read("../src/services/watchlist.js"),
  read("../src/services/market.js"),
]);

const pkg = JSON.parse(pkgText);
const registry = JSON.parse(registryText);
const version = pkg.version;
const versionParts = version.split(".");
assert.equal(versionParts.length, 3, "package.json must contain a semantic version");
assert.ok(versionParts.every((part) => /^[0-9]+$/.test(part)), "package.json version must be numeric semver");
assert.equal(registry.version, version, "server.json must match package.json");

const checks = [
  ["MCP serverInfo in metadata", metadata.includes(`version:"${version}"`)],
  ["OpenAPI version in metadata", metadata.includes(`version:"${version}",description:`)],
  ["health endpoint version", handler.includes(`VirtualScope Cloudflare Worker",version:"${version}"`)],
  ["SKILL.md version", metadata.includes("version: " + version + String.fromCharCode(92) + "n---")],
  ["legacy compiled bundle is retained but not deployed", legacyBundle.includes('version:"1.3.1"')],
  ["watchlist service and MCP tool", watchlist.includes("baselineForNextRun") && metadata.includes("monitor_agent_watchlist")],
  ["source entrypoint adapter import", entry.includes('from "@d3-inc/d3-dna-cloudflare-adapter"')],
  ["Wrangler source entrypoint", wrangler.includes('main = "src/index.js"')],
];

for (const [label, passed] of checks) {
  assert.ok(passed, `release check failed: ${label}`);
  console.log(`PASS ${label}: ${version}`);
}

const parsedUi = await transform(APP_SOURCE, { loader: "tsx", target: "es2022", jsx: "transform", legalComments: "none" });
assert.ok(parsedUi.code.length > 0, "homepage TSX must compile before release");
console.log("PASS homepage TSX compiles without parser errors");

assert.ok(market.includes("const detailedLimit=apiKey?5:20;"), "market DEX lookups must remain bounded");
assert.ok(market.includes("getDexTokenMetrics(chain,entry.address,env,ctx,cache,url.origin,false)"), "per-token lookup must bypass Cache API calls");
assert.ok(market.includes("/multi/prices?tokens=") && market.includes("i+=10"), "remaining token prices must use batches of up to 10");
console.log("PASS DEX subrequest budget remains bounded by batched price lookups");

assert.equal(pkg.dependencies?.["@d3-inc/d3-dna-cloudflare-adapter"], "0.13.0");
assert.equal(pkg.devDependencies?.wrangler, "4.177.0");
assert.equal(registry.repository?.url, "https://github.com/ogeth777/virtualscope");

console.log(`PASS package, registry and modular source are aligned at ${version}; legacy worker.js snapshot remains 1.3.1 and is not the Wrangler entrypoint`);
