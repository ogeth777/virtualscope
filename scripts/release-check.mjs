import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [pkgText, registryText, worker] = await Promise.all([
  readFile(new URL("../package.json", import.meta.url), "utf8"),
  readFile(new URL("../server.json", import.meta.url), "utf8"),
  readFile(new URL("../worker.js", import.meta.url), "utf8"),
]);

const pkg = JSON.parse(pkgText);
const registry = JSON.parse(registryText);
const version = pkg.version;

assert.match(version, /^\\d+\\.\\d+\\.\\d+$/, "package.json must contain a semantic version");
assert.equal(registry.version, version, "server.json must match package.json");

const requiredMarkers = [
  ["MCP serverInfo", `const VIRTUALSCOPE_SERVER_INFO = {name:"virtualscope-market-intelligence",version:"${version}"`],
  ["OpenAPI info", `info:{title:"VirtualScope Agent & Market Data API",version:"${version}"`],
  ["health endpoint", `VirtualScope Cloudflare Worker",version:"${version}"`],
  ["SKILL.md frontmatter", `version: ${version}\\n---`],
];

for (const [label, marker] of requiredMarkers) {
  assert.ok(worker.includes(marker), `worker.js has a stale or missing ${label} version`);
  console.log(`PASS ${label}: ${version}`);
}

console.log(`PASS release metadata is consistent at ${version}`);
