import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const [pkgText, registryText, bundle, metadata, handler, entry, wrangler] = await Promise.all([
  read("../package.json"),
  read("../server.json"),
  read("../worker.js"),
  read("../src/metadata.js"),
  read("../src/handler.js"),
  read("../src/index.js"),
  read("../wrangler.toml"),
]);

const pkg = JSON.parse(pkgText);
const registry = JSON.parse(registryText);
const version = pkg.version;

assert.match(version, /^\\d+\\.\\d+\\.\\d+$/, "package.json must contain a semantic version");
assert.equal(registry.version, version, "server.json must match package.json");

const checks = [
  ["MCP serverInfo in metadata", metadata.includes(`version:"${version}"`)],
  ["OpenAPI version in metadata", metadata.includes(`version:"${version}",description:`)],
  ["health endpoint version", handler.includes(`VirtualScope Cloudflare Worker",version:"${version}"`)],
  ["SKILL.md version", metadata.includes(`version: ${version}\\n---`)],
  ["production bundle version", bundle.includes(`version:"${version}"`)],
  ["source entrypoint adapter import", entry.includes('from "@d3-inc/d3-dna-cloudflare-adapter"')],
  ["Wrangler source entrypoint", /^main = "src\\/index\\.js"$/m.test(wrangler)],
];

for (const [label, passed] of checks) {
  assert.ok(passed, `release check failed: ${label}`);
  console.log(`PASS ${label}: ${version}`);
}

assert.equal(pkg.dependencies?.["@d3-inc/d3-dna-cloudflare-adapter"], "0.13.0");
assert.equal(pkg.devDependencies?.wrangler, "4.177.0");
assert.equal(registry.repository?.url, "https://github.com/ogeth777/virtualscope");

console.log(`PASS package, registry, modular source and production bundle are aligned at ${version}`);
