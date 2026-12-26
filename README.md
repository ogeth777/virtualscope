# VirtualScope

Public, read-only market intelligence for Virtuals Protocol AI-agent projects.

**Production:** https://virtualscope.lol  
**MCP endpoint:** https://virtualscope.lol/mcp  
**Agent guide:** https://virtualscope.lol/agents  
**Agent skill:** https://virtualscope.lol/SKILL.md  
**REST API:** https://virtualscope.lol/openapi.json

VirtualScope exposes market discovery, project profiles, ranked market pages, and genuine historical token-price candles. The live service runs as a Cloudflare Worker.

## Interfaces

### MCP (Streamable HTTP)

Connect an MCP-compatible client to:

`https://virtualscope.lol/mcp`

The public server is read-only and does not require a VirtualScope account or API key. For repeat monitoring, keep a stable list of project UIDs or token addresses, save `baselineForNextRun` returned by `monitor_agent_watchlist`, and pass it as `baseline` on the next call. The calling agent stores this state; VirtualScope does not retain private watchlists or send background alerts. The same workflow is available through the read-only `POST /api/watchlist` REST endpoint.

Tools:
- `search_agent_tokens` — search projects by name, ticker, category, role, or description.
- `list_agent_tokens` — browse ranked market pages.
- `get_agent_token` — read a project by stable UID or a launched token by contract address.
- `get_agent_price_history` — retrieve genuine USD-denominated OHLCV candles.
- `get_market_snapshot` — inspect sampled market aggregates and rankings.
- `monitor_agent_watchlist` — re-check up to 20 saved projects, compare with a caller-supplied prior snapshot, and flag threshold crossings, project-status transitions, and newly launched token contracts.
- `get_site_agent_activity` — inspect service readiness.

### REST

Base URL: `https://virtualscope.lol`

- `GET /api/markets?chain=BASE&page=1`
- `GET /api/token?chain=BASE&address={tokenAddress}`
- `GET /api/token?chain=SOLANA&uid={projectUid}`
- `GET /api/chart?chain=BASE&pool={poolAddress}&address={tokenAddress}&range=7D`
- `POST /api/watchlist` — re-check up to 20 projects with optional prior baseline snapshots.

Supported chains: `BASE`, `SOLANA`, `ROBINHOOD`.

See the published [OpenAPI 3.1 specification](https://virtualscope.lol/openapi.json) for request and response schemas.

## Data notes

- Token and project records are sourced from the Virtuals Protocol API.
- The VIRTUAL reference price uses Coinbase with Kraken fallback.
- Historical OHLCV is supplied by DexPaprika.
- Chart requests require both the pool address and target token contract address. The service checks pool metadata to select the correct base/quote side.
- The protocol's `netVolume24h` value has no documented unit and must be treated as raw data, not USD.
- Market pages are paginated. A first-page sample is not the whole market.
- DEX requests are bounded per page: the first 5 launched contracts receive full metrics; remaining contracts receive batched verified spot prices (up to 10 contracts per request) when the DexPaprika key is configured. Market-page DEX requests bypass per-token Cache API reads/writes; the page response itself remains cached. Without the key, the first 20 launched contracts receive full metrics and the remaining rows are explicitly deferred. Those rows are marked `price_only`, and unavailable non-price metrics remain null. Without the key, further lookups are explicitly marked `deferred` rather than reported as unavailable.
- Missing chart candles are not fabricated or interpolated.
- All public interfaces are read-only. No wallet connection, signing, trading, or transaction broadcast is required.

## Repeatable agent monitoring

Use `monitor_agent_watchlist` when an agent needs to revisit the same projects instead of repeating discovery from scratch.

First call: choose stable project identifiers. Prefer a Virtuals project `uid`, especially before a token contract exists.

```json
{
  "items": [
    { "chain": "BASE", "uid": "<virtuals-project-uuid>" },
    { "chain": "SOLANA", "uid": "<virtuals-project-uuid>" }
  ]
}
```

Save the response's `baselineForNextRun` in the calling agent's own state. On later runs, send the same `items` and pass that saved array as `baseline`:

```json
{
  "items": [
    { "chain": "BASE", "uid": "<virtuals-project-uuid>" },
    { "chain": "SOLANA", "uid": "<virtuals-project-uuid>" }
  ],
  "baseline": [
    {
      "chain": "BASE",
      "uid": "<virtuals-project-uuid>",
      "priceUsd": 0.012,
      "marketCapUsd": 12000000,
      "volume24hUsd": 340000,
      "status": "ACTIVE",
      "tokenAddress": null,
      "observedAt": "2026-12-26T00:00:00.000Z"
    }
  ],
  "thresholds": {
    "priceChangePercent": 10,
    "marketCapChangePercent": 15,
    "volumeChangePercent": 50
  }
}
```

The example values are illustrative. Thresholds default to 10% for price, 15% for market cap and 50% for 24-hour volume. The result includes current project metrics, percentage changes, threshold alerts, status changes, newly available token contracts and an updated `baselineForNextRun`.

For projects that have not launched a token, keep the stable `uid` in `items`. VirtualScope can then report a newly available token contract without changing the project's watchlist identity.

The calling agent is responsible for retaining the project list and baseline, and for scheduling the next check. VirtualScope does not keep private per-agent watchlists, run background polling, or send notifications. This keeps the public endpoint read-only and avoids sharing one agent's private tracking state with another.

## Repository layout

- `src/index.js` — maintained Worker entrypoint; wraps the application with the Cloudflare adapter.
- `src/handler.js` — HTTP routing and HTML responses.
- `src/mcp.js` — MCP JSON-RPC and tool handling.
- `src/metadata.js` — OpenAPI, MCP tool definitions and agent documentation.
- `src/ui.js` — browser application source and styles.
- `src/services/` — market, chart and supporting data services.
- `worker.js` — historical `1.3.1` bundle snapshot kept for comparison only; production runs the modular `src/index.js` build at release `1.4.1`.
- `wrangler.toml` — Worker build, compatibility and observability configuration.
- `scripts/smoke-test.mjs` — production endpoint and release-consistency checks.
- `scripts/mcp-smoke-test.mjs` — MCP initialization, discovery, and tool-call checks.
- `scripts/local-smoke.mjs` — starts the modular Worker locally and runs REST and MCP smoke tests against it.
- `scripts/release-check.mjs` — local package, Registry, API, health, and skill version consistency.
- `.github/workflows/ci.yml` — syntax and live smoke checks.
- `server.json` — official MCP Registry metadata.
- `.github/workflows/publish-mcp.yml` — manually approved, OIDC-based MCP Registry publishing.

`src/index.js` is the source entrypoint. Wrangler bundles the modular source and the pinned npm dependencies for Cloudflare Workers. `worker.js` is retained as a read-only snapshot of the `1.3.1` production bundle; it is not the build entrypoint.

## Local development

Requirements: Node.js 22.19+ and npm. A Cloudflare account with permission to deploy the `virtualscope` Worker is required only for deployment.

```bash
npm install
npm run check
npm run build
npm run smoke:local
npm run release:check
npm run smoke
npm run smoke:mcp
```

For a local Worker session:

```bash
npm run dev
```

Set secrets through Wrangler or the Cloudflare dashboard; never commit secret values:

```bash
npx wrangler secret put DNA_API_KEY
npx wrangler secret put DEXPAPRIKA_API_KEY
```

## Deployment

`npm run build` verifies the complete source bundle without deploying. Review the build output and configuration before a production deployment:

```bash
npm run deploy
```

The Worker name is `virtualscope`. The production custom domains are managed in Cloudflare and must remain attached to that Worker. Keep the existing secret bindings configured in the Cloudflare dashboard.

For GitHub Actions deployment, add repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, then use a reviewed deployment workflow. The included CI workflow does not deploy automatically.

## MCP Registry metadata

`server.json` describes the public remote MCP endpoint and links this source repository. Registry-published versions are immutable, so increment its `version` before publishing a metadata change. To publish the prepared metadata, open **Actions → Publish MCP Registry metadata → Run workflow** on `main` and enter `PUBLISH`. The workflow uses GitHub OIDC, pins and verifies the publisher binary, and does not run on ordinary pushes.

## Production endpoints

- [Health](https://virtualscope.lol/health)
- [Markets API](https://virtualscope.lol/api/markets?chain=BASE&page=1)
- [Agent connection guide](https://virtualscope.lol/agents)
- [MCP manifest](https://virtualscope.lol/mcp.json)
- [LLM guide](https://virtualscope.lol/llms.txt)
- [Machine-readable manifest](https://virtualscope.lol/.well-known/virtualscope.json)
- [MCP Registry record](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.ogeth777%2Fvirtualscope&version=latest)

## License

No license has been assigned to this repository yet. All rights remain with their respective owners.
