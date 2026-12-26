import { markets } from "./market.js";

const CHAINS = new Set(["BASE", "SOLANA", "ROBINHOOD"]);
const ADDRESS_RE = /^[a-zA-Z0-9]{20,64}$/;
const UID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeIdentity(item, label) {
  if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error(label + " entries must be objects.");
  const chain = String(item.chain || "BASE").toUpperCase();
  if (!CHAINS.has(chain)) throw new Error(label + " entry has an unsupported chain.");
  const address = typeof item.address === "string" ? item.address.trim() : "";
  const uid = typeof item.uid === "string" ? item.uid.trim() : "";
  if (Boolean(address) === Boolean(uid)) throw new Error(label + " entry must contain exactly one of address or uid.");
  if (address && !ADDRESS_RE.test(address)) throw new Error(label + " entry contains an invalid token address.");
  if (uid && !UID_RE.test(uid)) throw new Error(label + " entry contains an invalid Virtuals project UID.");
  return { chain, ...(address ? { address } : { uid }) };
}

function identityKey(item) {
  const address = item.address ? (item.chain === "SOLANA" ? item.address : item.address.toLowerCase()) : null;
  return item.chain + ":" + (address ? "address:" + address : "uid:" + item.uid.toLowerCase());
}

function readMetric(value, label) {
  if (value === undefined || value === null || value === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new Error(label + " must be a non-negative number.");
  return number;
}

function percentChange(current, previous) {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

function threshold(value, fallback, label) {
  const number = value === undefined ? fallback : Number(value);
  if (!Number.isFinite(number) || number <= 0 || number > 100000) throw new Error(label + " must be greater than 0 and no more than 100000.");
  return number;
}

function metricAlert(metric, change, limit) {
  if (change === null || Math.abs(change) < limit) return null;
  const direction = change > 0 ? "up" : "down";
  return {
    metric,
    direction,
    changePercent: Number(change.toFixed(2)),
    thresholdPercent: limit,
    message: metric + " moved " + (change > 0 ? "up " : "down ") + Math.abs(change).toFixed(2) + "% since the supplied baseline."
  };
}

export async function monitorWatchlist(args, ctx, headers) {
  if (!args || typeof args !== "object" || !Array.isArray(args.items)) throw new Error("items must be an array of 1 to 20 project identifiers.");
  if (args.items.length < 1 || args.items.length > 20) throw new Error("items must contain between 1 and 20 projects.");
  const items = args.items.map((item) => normalizeIdentity(item, "items"));
  const keys = items.map(identityKey);
  if (new Set(keys).size !== keys.length) throw new Error("items cannot contain duplicate project identifiers.");

  const baselineInput = args.baseline === undefined ? [] : args.baseline;
  if (!Array.isArray(baselineInput) || baselineInput.length > 20) throw new Error("baseline must be an array containing no more than 20 snapshots.");
  const baselineMap = new Map();
  for (const raw of baselineInput) {
    const identity = normalizeIdentity(raw, "baseline");
    const key = identityKey(identity);
    baselineMap.set(key, {
      ...identity,
      priceUsd: readMetric(raw.priceUsd, "baseline.priceUsd"),
      marketCapUsd: readMetric(raw.marketCapUsd, "baseline.marketCapUsd"),
      volume24hUsd: readMetric(raw.volume24hUsd, "baseline.volume24hUsd"),
      observedAt: typeof raw.observedAt === "string" ? raw.observedAt : null,
      status: typeof raw.status === "string" ? raw.status : null,
      tokenAddress: typeof raw.tokenAddress === "string" ? raw.tokenAddress : null
    });
  }

  const thresholdInput = args.thresholds && typeof args.thresholds === "object" ? args.thresholds : {};
  const thresholds = {
    priceChangePercent: threshold(thresholdInput.priceChangePercent, 10, "thresholds.priceChangePercent"),
    marketCapChangePercent: threshold(thresholdInput.marketCapChangePercent, 15, "thresholds.marketCapChangePercent"),
    volumeChangePercent: threshold(thresholdInput.volumeChangePercent, 50, "thresholds.volumeChangePercent")
  };

  const runAt = new Date().toISOString();
  const results = [];
  for (let offset = 0; offset < items.length; offset += 5) {
    const batch = items.slice(offset, offset + 5);
    const batchResults = await Promise.all(batch.map(async (identity) => {
      const key = identityKey(identity);
      const baseline = baselineMap.get(key) || null;
      const url = new URL("https://virtualscope.lol/api/token");
      url.searchParams.set("chain", identity.chain);
      url.searchParams.set(identity.address ? "address" : "uid", identity.address || identity.uid);
      try {
        const response = await markets(url, ctx, headers);
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Upstream project lookup failed.");
        const token = Array.isArray(body.tokens) ? body.tokens[0] : null;
        if (!token) {
          return { ...identity, status: "not_found", token: null, baselineAvailable: Boolean(baseline), changes: null, alerts: [], error: "No matching project was returned by the Virtuals Protocol API." };
        }
        const current = {
          priceUsd: Number(token.price),
          marketCapUsd: Number(token.marketCap),
          volume24hUsd: Number(token.volume)
        };
        const changes = baseline ? {
          pricePercent: percentChange(current.priceUsd, baseline.priceUsd),
          marketCapPercent: percentChange(current.marketCapUsd, baseline.marketCapUsd),
          volume24hPercent: percentChange(current.volume24hUsd, baseline.volume24hUsd)
        } : null;
        const alerts = changes ? [
          metricAlert("price", changes.pricePercent, thresholds.priceChangePercent),
          metricAlert("market_cap", changes.marketCapPercent, thresholds.marketCapChangePercent),
          metricAlert("volume_24h", changes.volume24hPercent, thresholds.volumeChangePercent)
        ].filter(Boolean) : [];
        if (baseline?.status && baseline.status !== String(token.status || "")) {
          alerts.push({ metric: "status", previous: baseline.status, current: String(token.status || ""), message: "Project status changed since the supplied baseline." });
        }
        if (baseline && !baseline.tokenAddress && token.address) {
          alerts.push({ metric: "token_launch", tokenAddress: token.address, message: "A token contract is now available for this project." });
        }
        const snapshot = {
          id: token.id,
          uid: token.uid || null,
          name: token.name,
          symbol: token.symbol,
          chain: token.chain,
          status: token.status,
          address: token.address || null,
          poolAddress: token.poolAddress || null,
          priceUsd: current.priceUsd,
          marketCapUsd: current.marketCapUsd,
          volume24hUsd: current.volume24hUsd,
          liquidityUsd: Number(token.liquidity) || 0,
          holders: Number(token.holders) || 0,
          change24hPercent: Number(token.change) || 0,
          updatedAt: body.updatedAt || runAt,
          source: body.source || "Virtuals Protocol API"
        };
        const baselineForNextRun = {
          ...identity,
          priceUsd: Number.isFinite(current.priceUsd) && current.priceUsd >= 0 ? current.priceUsd : null,
          marketCapUsd: Number.isFinite(current.marketCapUsd) && current.marketCapUsd >= 0 ? current.marketCapUsd : null,
          volume24hUsd: Number.isFinite(current.volume24hUsd) && current.volume24hUsd >= 0 ? current.volume24hUsd : null,
          status: String(token.status || ""),
          tokenAddress: token.address || null,
          observedAt: body.updatedAt || runAt
        };
        return { ...identity, status: "ok", token: snapshot, baselineAvailable: Boolean(baseline), baselineObservedAt: baseline?.observedAt || null, changes, alerts, baselineForNextRun };
      } catch (error) {
        return { ...identity, status: "error", token: null, baselineAvailable: Boolean(baseline), changes: null, alerts: [], error: error instanceof Error ? error.message : "Project lookup failed." };
      }
    }));
    results.push(...batchResults);
  }

  const baselineForNextRun = results.filter((item) => item.status === "ok").map((item) => item.baselineForNextRun);
  const successful = results.filter((item) => item.status === "ok").length;
  return {
    runAt,
    source: "Virtuals Protocol API",
    itemCount: items.length,
    successful,
    notFound: results.filter((item) => item.status === "not_found").length,
    failed: results.filter((item) => item.status === "error").length,
    thresholdsApplied: thresholds,
    items: results,
    baselineForNextRun,
    repeatUse: {
      nextRun: "Keep the same items array and pass baselineForNextRun from this response as baseline on the next call.",
      persistence: "The calling agent stores the watchlist and baseline. VirtualScope does not retain private watchlists or send background alerts.",
      alertMeaning: "Alerts flag threshold crossings in returned market data; they are informational, not trading instructions."
    }
  };
}
