import { APP_SOURCE, APP_CSS, GLOBAL_CSS } from "./ui.js";
import {
  VIRTUALSCOPE_SKILL,
  VIRTUALSCOPE_LLMS,
  VIRTUALSCOPE_OPENAPI,
  VIRTUALSCOPE_PLUGIN_MCP,
  VIRTUALSCOPE_AGENT_MANIFEST,
} from "./metadata.js";
import { handleVirtualScopeMcp } from "./mcp.js";
import { agentAnalytics, chart, markets, monitorWatchlist } from "./services/index.js";

export const virtualScopeHandler = {
 async fetch(request,env,ctx){
  const url=new URL(request.url);const canonicalUrl="https://virtualscope.lol"+(url.pathname==="/"?"":url.pathname);
  const headers={"X-Content-Type-Options":"nosniff","Referrer-Policy":"strict-origin-when-cross-origin","Permissions-Policy":"camera=(), microphone=(), geolocation=()","Strict-Transport-Security":"max-age=31536000; includeSubDomains; preload","Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET, HEAD, POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type, Accept"};
  if(url.hostname==="www.virtualscope.lol")return Response.redirect("https://virtualscope.lol"+url.pathname+url.search,301);
  if(url.pathname==="/api/agent-analytics"){if(request.method!=="GET")return new Response("Method Not Allowed",{status:405,headers});return agentAnalytics(env,ctx,headers,env);}
  if(url.pathname==="/health")return Response.json({status:"ok",service:"VirtualScope Cloudflare Worker",version:"1.4.1"},{headers});
  
  if(url.pathname==="/mcp")return handleVirtualScopeMcp(request,env,ctx,headers,env);
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{...headers,"Access-Control-Max-Age":"86400"}});
  if(url.pathname==="/SKILL.md")return new Response(VIRTUALSCOPE_SKILL,{headers:{...headers,"Content-Type":"text/markdown; charset=utf-8","Cache-Control":"public, max-age=300"}});
  if(url.pathname==="/llms.txt")return new Response(VIRTUALSCOPE_LLMS,{headers:{...headers,"Content-Type":"text/plain; charset=utf-8","Cache-Control":"public, max-age=300"}});
  if(url.pathname==="/openapi.json")return Response.json(VIRTUALSCOPE_OPENAPI,{headers:{...headers,"Access-Control-Allow-Origin":"*","Cache-Control":"public, max-age=300"}});
  if(url.pathname==="/mcp.json")return Response.json(VIRTUALSCOPE_PLUGIN_MCP,{headers:{...headers,"Access-Control-Allow-Origin":"*","Cache-Control":"public, max-age=300"}});
  if(url.pathname==="/.well-known/virtualscope.json")return Response.json(VIRTUALSCOPE_AGENT_MANIFEST,{headers:{...headers,"Access-Control-Allow-Origin":"*","Cache-Control":"public, max-age=300"}});
  if(url.pathname==="/agents"){
 const page="<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>AI Agent Access — VirtualScope</title><meta name=\"description\" content=\"Connect AI agents to VirtualScope market intelligence through a public MCP endpoint or REST API.\"><link rel=\"canonical\" href=\"https://virtualscope.lol/agents\"><style>body{margin:0;background:#080d14;color:#e8eef5;font:16px/1.65 Inter,system-ui,sans-serif}main{max-width:900px;margin:0 auto;padding:56px 24px}a{color:#69dfb4}code,pre{background:#101a24;border:1px solid #263945;border-radius:8px}code{padding:2px 6px}pre{padding:18px;overflow:auto;color:#c4e5d8}h1,h2{line-height:1.2}p,li{color:#aabac4}.eyebrow{color:#69dfb4;font:12px monospace;letter-spacing:.14em}.button{display:inline-block;padding:10px 15px;border:1px solid #386452;border-radius:8px;text-decoration:none}</style></head><body><main><p class=\"eyebrow\">VIRTUALSCOPE / AGENT ACCESS</p><h1>Give your AI agent access to Virtuals market data</h1><p>VirtualScope exposes public read-only tools for discovering Virtuals Protocol AI agents, reading token profiles, comparing market pages and retrieving genuine USD-denominated price candles.</p><h2>Connect with MCP</h2><p>Use this Streamable HTTP endpoint in an MCP-compatible client:</p><pre>https://virtualscope.lol/mcp</pre><p>Protocol versions: <code>2026-07-28</code> and legacy <code>2025-11-25</code>. No VirtualScope API key is required for public read-only tools.</p><h2>Connect from common clients</h2><p><strong>Codex CLI / ChatGPT desktop app:</strong> run <code>codex mcp add virtualscope --url https://virtualscope.lol/mcp</code>, then verify with <code>codex mcp list</code>.</p><p><strong>Cursor:</strong> add this to <code>~/.cursor/mcp.json</code>:</p><pre>{  \"mcpServers\": {    \"virtualscope\": { \"url\": \"https://virtualscope.lol/mcp\" }  }}</pre><p><strong>VS Code / GitHub Copilot Agent mode:</strong> add this to <code>.vscode/mcp.json</code>:</p><pre>{  \"servers\": {    \"virtualscope\": { \"type\": \"http\", \"url\": \"https://virtualscope.lol/mcp\" }  }}</pre><p><strong>Claude Code:</strong> run <code>claude mcp add --transport http virtualscope https://virtualscope.lol/mcp</code>.</p><p><strong>OpenAI Agent Plugins:</strong> use the <a href=\"/mcp.json\">public mcp.json connection manifest</a>. All examples use anonymous, read-only access.</p><h2>Available tools</h2><ul><li><code>search_agent_tokens</code> — search by project name, ticker, category, role or description; scans up to five ranked pages (maximum 500 records) and reports coverage.</li><li><code>list_agent_tokens</code> — browse ranked market pages, up to 100 records per page.</li><li><code>get_agent_token</code> — read a project by stable UID, or a launched token by contract address.</li><li><code>get_agent_price_history</code> — fetch genuine USD-denominated candles. Supply both the liquidity <code>pool</code> address and target token <code>address</code>; the server checks pool metadata and chooses the correct base/quote side.</li><li><code>get_market_snapshot</code> — inspect first-page market aggregates and rankings. Aggregates are labelled as a 100-token sample, not the whole market.</li><li><code>get_site_agent_activity</code> — inspect VirtualScope service readiness.</li><li><code>monitor_agent_watchlist</code> — re-check up to 20 saved projects, compare them with your previous snapshot, and return threshold alerts. Keep <code>baselineForNextRun</code> from each response and pass it into the next call.</li></ul><h2>Make VirtualScope part of a recurring workflow</h2><p>Keep a stable list of project UIDs or token addresses. On each run, call <code>monitor_agent_watchlist</code> with the same <code>items</code>, save the returned <code>baselineForNextRun</code>, and pass it as <code>baseline</code> next time. VirtualScope computes changes in USD price, market cap and 24-hour volume and flags threshold crossings. The calling agent stores the baseline; VirtualScope does not retain private watchlists or send background alerts. The same workflow is available through <code>POST /api/watchlist</code>.</p><h2>REST API and specifications</h2><ul><li><a href=\"/openapi.json\">OpenAPI 3.1 specification</a></li><li><a href=\"https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.ogeth777%2Fvirtualscope&version=latest\">Official MCP Registry listing</a> · Registry ID <code>io.github.ogeth777/virtualscope</code></li><li><a href=\"/llms.txt\">llms.txt — machine-readable guide</a></li><li><a href=\"/SKILL.md\">VirtualScope agent skill and usage rules</a></li><li><a href=\"/.well-known/virtualscope.json\">Agent interface manifest</a></li><li><a href=\"/api/markets?chain=BASE&amp;page=1\">Try the market API</a></li><li><a href=\"/api/chart?chain=BASE&amp;pool=0x3268d7EFA254E648Ffe968664E47Ca226E27CD04&amp;address=0xab964f7b7b6391bd6c4e8512eF00d01f255d9c0D&amp;range=7D\">Try the CONVO USD chart API</a></li></ul><h2>REST chart example</h2><pre>GET /api/chart?chain=BASE&amp;pool=0x3268d7EFA254E648Ffe968664E47Ca226E27CD04&amp;address=0xab964f7b7b6391bd6c4e8512eF00d01f255d9c0D&amp;range=7D</pre><p>For a project without a launched token contract, open its profile by stable UID. The token <code>address</code> is required only for price charts so VirtualScope can inspect the pool pair and return the correct token price candles in USD.</p><h2>Data coverage and limitations</h2><p>Market results are paginated; a first-page sample is not the whole market. Human-facing search filters the currently loaded 100-token page. MCP search can scan up to five 100-token pages and reports its exact coverage. Token 24-hour volume is displayed as USD as reported by the Virtuals Protocol feed. The protocol <code>netVolume24h</code> field has no documented unit and is shown as a raw value, not USD.</p><p>Historical coverage depends on the DexPaprika plan: up to seven days on a free registered key, 30 days on Dev, and 90 days on Pro. The service does not invent or interpolate missing candles.</p><p><a class=\"button\" href=\"/\">← Back to VirtualScope</a></p></main></body></html>";
 const responseHtml=page.replace('<h2>Connect with MCP</h2>','<p><a href="/SKILL.md">Read the complete agent Skill.md integration guide</a></p><h2>Connect with MCP</h2>');
 return new Response(responseHtml,{headers:{...headers,"Content-Type":"text/html; charset=utf-8","Cache-Control":"public, max-age=300"}});
}

  if(url.pathname==="/robots.txt")return new Response("User-agent: *\nAllow: /\nSitemap: https://virtualscope.lol/sitemap.xml\n# Agent documentation: https://virtualscope.lol/llms.txt\n# Machine-readable API: https://virtualscope.lol/openapi.json\n# MCP tools: https://virtualscope.lol/mcp\n# Agent skill: https://virtualscope.lol/SKILL.md\n",{headers:{...headers,"Content-Type":"text/plain; charset=utf-8","Cache-Control":"public, max-age=3600"}});
  if(url.pathname==="/sitemap.xml"){
 const chains=["BASE","SOLANA","ROBINHOOD"];
 const counts=await Promise.all(chains.map(async chain=>{
  const u=new URL(url.origin+"/api/markets");u.searchParams.set("chain",chain);u.searchParams.set("page","1");
  const response=await markets(u,ctx,headers,env);if(!response.ok)return {chain,pages:0};
  const body=await response.json();return {chain,pages:Math.max(1,Number(body.pageCount)||1)};
 }));
 const locations=["https://virtualscope.lol/sitemap-static.xml",...counts.flatMap(item=>Array.from({length:item.pages},(_,i)=>"https://virtualscope.lol/sitemap-tokens.xml?chain="+item.chain+"&page="+(i+1)))];
 const xml='<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+locations.map(loc=>"<sitemap><loc>"+loc+"</loc></sitemap>").join("")+"</sitemapindex>";
 return new Response(xml,{headers:{...headers,"Content-Type":"application/xml; charset=utf-8","Cache-Control":"public, max-age=3600"}});
}
if(url.pathname==="/sitemap-static.xml"){
 const locations=["https://virtualscope.lol/","https://virtualscope.lol/agents","https://virtualscope.lol/SKILL.md","https://virtualscope.lol/mcp.json","https://virtualscope.lol/token/base/0xab964f7b7b6391bd6c4e8512eF00d01f255d9c0D"];
 const xml='<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+locations.map(loc=>"<url><loc>"+loc+"</loc></url>").join("")+"</urlset>";
 return new Response(xml,{headers:{...headers,"Content-Type":"application/xml; charset=utf-8","Cache-Control":"public, max-age=3600"}});
}
if(url.pathname==="/sitemap-tokens.xml"){
 const chain=(url.searchParams.get("chain")||"BASE").toUpperCase(),page=Math.max(1,Math.min(871,Math.floor(Number(url.searchParams.get("page")||1))));
 if(!["BASE","SOLANA","ROBINHOOD"].includes(chain))return new Response("Unsupported chain",{status:400,headers});
 const u=new URL(url.origin+"/api/markets");u.searchParams.set("chain",chain);u.searchParams.set("page",String(page));
 const response=await markets(u,ctx,headers,env);
 if(!response.ok)return Response.json({error:"Unable to load source token page for sitemap."},{status:502,headers});
 const body=await response.json();
 const entries=(body.tokens||[]).filter(t=>typeof t.id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(t.id)).map(t=>"<url><loc>https://virtualscope.lol/agent/"+chain.toLowerCase()+"/"+encodeURIComponent(t.id)+"</loc></url>").join("");
 const xml='<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+entries+"</urlset>";
 return new Response(xml,{headers:{...headers,"Content-Type":"application/xml; charset=utf-8","Cache-Control":"public, max-age=3600"}});
}
if(url.pathname==="/favicon.svg")return new Response('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#08130f"/><path d="M12 43 23 14h8l10 29h-8l-2-7H21l-2 7zm11-14h6l-3-9zM43 14h8v29h-8z" fill="#54e0ad"/></svg>',{headers:{...headers,"Content-Type":"image/svg+xml","Cache-Control":"public, max-age=86400"}});
  if(url.pathname==="/api/markets"||url.pathname==="/api/token"){if(request.method!=="GET")return new Response("Method Not Allowed",{status:405,headers});if(url.pathname==="/api/token"&&Boolean(url.searchParams.get("address"))===Boolean(url.searchParams.get("uid")))return Response.json({error:"Provide exactly one identifier: address for a launched token or uid for any Virtuals project."},{status:400,headers});return markets(url,ctx,headers,env);}
  if(url.pathname==="/api/chart"){if(request.method!=="GET")return new Response("Method Not Allowed",{status:405,headers});return chart(url,env,ctx,headers,env);}
  if(url.pathname==="/api/watchlist"){
   if(request.method!=="POST")return new Response("Method Not Allowed",{status:405,headers:{...headers,"Allow":"POST, OPTIONS"}});
   const raw=await request.text();
   if(raw.length>65536)return Response.json({error:"Watchlist request body exceeds 64 KiB."},{status:413,headers});
   let payload;try{payload=JSON.parse(raw);}catch{return Response.json({error:"Request body must be valid JSON."},{status:400,headers});}
   try{
    const result=await monitorWatchlist(payload,ctx,headers,env);
    return Response.json(result,{headers:{...headers,"Cache-Control":"no-store"}});
   }catch(error){
    const message=error instanceof Error?error.message:"Invalid watchlist request.";
    return Response.json({error:message},{status:400,headers});
   }
  }
  if(request.method!=="GET"&&request.method!=="HEAD")return new Response("Method Not Allowed",{status:405,headers});
  let agentReadableHome="<main id=\"agent-readable-content\" class=\"agent-readable\">\n<p class=\"agent-eyebrow\">VirtualScope / agent access</p>\n<h1>VirtualScope — Virtuals Ecosystem Terminal</h1>\n<p>VirtualScope is a public, read-only market intelligence service for Virtuals Protocol AI agent tokens. Discover AI-agent projects, inspect token profiles, browse ranked market pages and request genuine historical price candles.</p>\n<section><h2>Connect an AI agent</h2><p>Connect an MCP-compatible client using Streamable HTTP:</p><pre>https://virtualscope.lol/mcp</pre><p>The endpoint is public and read-only. No VirtualScope account or API key is required.</p><p><a href=\"/agents\">Agent connection guide</a> · <a href=\"/SKILL.md\">Agent Skill</a> · <a href=\"/openapi.json\">OpenAPI 3.1</a> · <a href=\"/llms.txt\">LLM guide</a> · <a href=\"https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.ogeth777%2Fvirtualscope&version=latest\">Official MCP Registry</a></p></section>\n<section><h2>Available MCP tools</h2><ul><li><code>search_agent_tokens</code> — search by name, ticker, category, role or description.</li><li><code>list_agent_tokens</code> — browse ranked market pages.</li><li><code>get_agent_token</code> — retrieve a token profile by chain and address.</li><li><code>get_agent_price_history</code> — retrieve genuine USD-denominated OHLCV for a token; provide both pool and token addresses.</li><li><code>get_market_snapshot</code> — inspect sampled market aggregates and rankings.</li><li><code>get_site_agent_activity</code> — inspect VirtualScope service readiness.</li><li><code>monitor_agent_watchlist</code> — re-check a saved list of projects and compare against a prior baseline supplied by the calling agent.</li></ul></section>\n<section><h2>Public REST API</h2><ul><li><a href=\"/api/markets?chain=BASE&amp;page=1\">Market data</a> — paginated agent-token records.</li><li><a href=\"/api/token?chain=BASE&amp;address=0xab964f7b7b6391bd6c4e8512eF00d01f255d9c0D\">Example token profile</a> — CONVO on Base.</li><li><a href=\"/api/chart?chain=BASE&amp;pool=0x3268d7eFA254E648Ffe968664E47Ca226E27CD04&amp;address=0xab964f7b7b6391bd6c4e8512eF00d01f255d9c0D&amp;range=7D\">Example historical chart data</a> — genuine 7-day USD-denominated CONVO candles from its selected pool.</li></ul></section>\n<section><h2>Networks and data</h2><p>Supported networks: Base, Solana and Robinhood Chain. Token and project records come from the Virtuals Protocol API. The VIRTUAL reference price uses Coinbase with Kraken fallback. Historical OHLCV data comes from DexPaprika. Market pages are paginated; a first-page sample is not the whole market. Historical coverage depends on the DexPaprika plan. Missing candle data is never invented or interpolated.</p></section>\n<section><h2>Explore VirtualScope</h2><ul><li><a href=\"/agents\">How to connect an AI agent</a></li><li><a href=\"/.well-known/virtualscope.json\">Machine-readable agent manifest</a></li><li><a href=\"/sitemap.xml\">XML sitemap</a></li><li><a href=\"/health\">Service health</a></li></ul></section>\n</main>";
  let pageTitle="VirtualScope — Virtuals Ecosystem Terminal";
  let pageDescription="Independent market intelligence terminal for Virtuals Protocol AI agent tokens. Explore Base, Solana and Robinhood Chain markets, agent profiles, rankings and comparisons.";
  let pageOgImage="https://virtualscope.lol/favicon.svg";
  let pageJsonLd={"@context":"https://schema.org","@type":"SoftwareApplication","name":"VirtualScope","url":"https://virtualscope.lol/","applicationCategory":"FinanceApplication","operatingSystem":"Web","description":pageDescription,"offers":{"@type":"Offer","price":"0","priceCurrency":"USD"},"featureList":["Virtuals Protocol agent token market data","Read-only MCP server","Public REST API","Token profiles and historical OHLCV charts"]};
  const escapeHtml=value=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  const formatUsd=value=>{const n=Number(value);return Number.isFinite(n)&&n!==0?"$"+n.toLocaleString("en-US",{maximumFractionDigits:6}):"—";};
  const profileParts=url.pathname.split("/").filter(Boolean);
  const profileKind=profileParts[0]?.toLowerCase();
  const profileMatch=profileParts.length===3&&["token","agent"].includes(profileKind)?profileParts:null;
  if(profileMatch&&request.method==="GET"){
   const profileChain=profileMatch[1].toUpperCase();
   let identifier="";try{identifier=decodeURIComponent(profileMatch[2]);}catch{}
   const validIdentifier=profileKind==="token"?/^[a-zA-Z0-9]{20,64}$/.test(identifier):/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(identifier);
   if(["BASE","SOLANA","ROBINHOOD"].includes(profileChain)&&validIdentifier){
    const queryKey=profileKind==="token"?"address":"uid";
    const profileUrl=new URL(url.origin+"/api/token");profileUrl.searchParams.set("chain",profileChain);profileUrl.searchParams.set(queryKey,identifier);
    const profileResponse=await markets(profileUrl,ctx,headers,env);
    if(profileResponse.ok){
     const profileBody=await profileResponse.json(),token=profileBody.tokens?.[0];
     if(token){
      const tokenName=String(token.name||"Unknown project"),tokenSymbol=String(token.symbol||"—"),description=String(token.description||"No project description has been supplied by the source.");
      pageTitle=tokenName+" ("+tokenSymbol+") — VirtualScope";
      pageDescription=(description.split("\n")[0]||"Virtuals Protocol AI-agent project profile and market data.").slice(0,190);
      pageOgImage=String(token.image||"https://virtualscope.lol/favicon.svg");
      pageJsonLd={"@context":"https://schema.org","@type":"WebPage","name":pageTitle,"description":pageDescription,"url":canonicalUrl,"mainEntity":{"@type":"Thing","name":tokenName,"alternateName":tokenSymbol,"description":description,"identifier":token.address||token.uid||identifier,"image":token.image||undefined}};
      const chainLabel=String(token.chain||profileChain),status=String(token.status||"UNKNOWN"),category=String(token.category||"Virtuals agent"),role=String(token.role||"");
      const explorerAddress=token.address||token.preToken||token.walletAddress||"";
      const explorer=explorerAddress?(profileChain==="SOLANA"?(token.address||token.preToken?"https://solscan.io/token/":"https://solscan.io/account/")+encodeURIComponent(explorerAddress):profileChain==="ROBINHOOD"?"https://explorer.robinhoodchain.com/address/"+encodeURIComponent(explorerAddress):(token.address||token.preToken?"https://basescan.org/token/":"https://basescan.org/address/")+encodeURIComponent(explorerAddress)):"";
      const explorerLabel=token.address?"Open token contract explorer":token.preToken?"Open pre-token explorer":"Open project wallet";
      const chartLink=token.poolAddress&&token.address?'<li><a href="/api/chart?chain='+encodeURIComponent(profileChain)+'&pool='+encodeURIComponent(token.poolAddress)+'&address='+encodeURIComponent(token.address)+'&range=7D">Genuine 7-day USD OHLCV</a></li>':"";
      const socials=[["Website",token.website],["X / Twitter",token.twitter],["Telegram",token.telegram]].filter(item=>typeof item[1]==="string"&&item[1].startsWith("https://")).map(item=>'<li><a href="'+escapeHtml(item[1])+'">'+escapeHtml(item[0])+'</a></li>').join("");
      const identityLine=token.address?"Token contract: <code>"+escapeHtml(token.address)+"</code>":"Project UID: <code>"+escapeHtml(token.uid||identifier)+"</code>";
      const walletLine=token.walletAddress?'<li>Project wallet: <code>'+escapeHtml(token.walletAddress)+'</code></li>':"";
      const preTokenLine=token.preToken?'<li>Pre-token address: <code>'+escapeHtml(token.preToken)+'</code></li>':"";
      const apiUrl="/api/token?chain="+encodeURIComponent(profileChain)+"&"+queryKey+"="+encodeURIComponent(identifier);
      agentReadableHome='<main id="agent-readable-content" class="agent-readable"><p>VIRTUALSCOPE / PROJECT PROFILE</p><h1>'+escapeHtml(tokenName)+' ('+escapeHtml(tokenSymbol)+')</h1><p>'+escapeHtml(description)+'</p><ul><li>Network: '+escapeHtml(chainLabel)+'</li><li>Category: '+escapeHtml(category)+'</li><li>Role: '+escapeHtml(role||"Not supplied")+'</li><li>Status: '+escapeHtml(status)+'</li><li>Price: '+escapeHtml(formatUsd(token.price))+'</li><li>Market cap: '+escapeHtml(formatUsd(token.marketCap))+'</li><li>Fully diluted valuation: '+escapeHtml(formatUsd(token.fdv))+'</li><li>24-hour volume: '+escapeHtml(formatUsd(token.volume))+'</li><li>Liquidity: '+escapeHtml(formatUsd(token.liquidity))+'</li><li>Holders: '+escapeHtml(Number(token.holders||0).toLocaleString("en-US"))+'</li><li>'+identityLine+'</li>'+walletLine+preTokenLine+'</ul>'+(explorer?'<p><a href="'+escapeHtml(explorer)+'">'+explorerLabel+'</a></p>':"")+'<ul><li><a href="'+escapeHtml(apiUrl)+'">Machine-readable project API</a></li>'+chartLink+socials+'</ul><p><a href="/">Back to VirtualScope markets</a></p></main>';
     }
    }
   }
  }
  const pageJsonLdText=JSON.stringify(pageJsonLd).replace(/</g,"\\u003c");


  const html=[
   '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
   '<meta name="theme-color" content="#080d14"><meta name="description" content="'+escapeHtml(pageDescription)+'"><meta name="robots" content="index,follow,max-image-preview:large">',
   '<meta property="og:type" content="website"><meta property="og:title" content="'+escapeHtml(pageTitle)+'"><meta property="og:description" content="'+escapeHtml(pageDescription)+'"><meta property="og:url" content="'+canonicalUrl+'"><meta property="og:image" content="'+escapeHtml(pageOgImage)+'"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="'+escapeHtml(pageTitle)+'"><meta name="twitter:description" content="'+escapeHtml(pageDescription)+'"><meta name="twitter:image" content="'+escapeHtml(pageOgImage)+'">',
   '<link rel="canonical" href="'+canonicalUrl+'"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><title>'+escapeHtml(pageTitle)+'</title>',
   '<style>',GLOBAL_CSS,APP_CSS,'</style></head><body>','<script type="application/ld+json">'+pageJsonLdText+'</script>',agentReadableHome,'<div id="root"></div>',
   '<script>window.__VS_SOURCE__=',JSON.stringify(APP_SOURCE).replace(/<\/script/gi,"<\\/script"),';</script>',
   '<script type="importmap">',JSON.stringify({imports:{"react":"https://esm.sh/react@19.1.1","react-dom/client":"https://esm.sh/react-dom@19.1.1/client?external=react","lucide-react":"https://esm.sh/lucide-react@0.468.0?external=react"}}),'</script>',
   '<script src="https://unpkg.com/@babel/standalone@7.26.0/babel.min.js" crossorigin="anonymous"></script>',
   '<script type="module">import * as ReactModule from "react";import {createRoot} from "react-dom/client";import * as IconModule from "lucide-react";const React=ReactModule.default||ReactModule;globalThis.__VS_RUNTIME__={React,Icons:IconModule};try{const compiled=Babel.transform(window.__VS_SOURCE__,{filename:"virtualscope.tsx",presets:[["typescript",{allExtensions:true,isTSX:true}],["react",{runtime:"classic"}]],sourceType:"module"}).code;const blob=new Blob([compiled],{type:"text/javascript"});const moduleUrl=URL.createObjectURL(blob);const App=(await import(moduleUrl)).default;createRoot(document.getElementById("root")).render(React.createElement(App));document.documentElement.classList.add("vs-js");}catch(error){console.error("VirtualScope boot failed",error);document.getElementById("root").innerHTML="<main style=\\"font:14px system-ui;color:#e8eef5;background:#080d14;min-height:100vh;padding:48px\\"><h1>VirtualScope could not start</h1><pre style=\\"white-space:pre-wrap;color:#f99\\"></pre></main>";document.querySelector("#root pre").textContent=String(error?.stack||error);}</script>',
   '</body></html>'
  ].join("");
  return new Response(request.method==="HEAD"?null:html,{status:200,headers:{...headers,"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store, no-cache, must-revalidate, max-age=0","CDN-Cache-Control":"no-store","Cloudflare-CDN-Cache-Control":"no-store","Pragma":"no-cache","Expires":"0","Content-Security-Policy":"default-src 'self'; script-src 'self' 'unsafe-inline' https://unpkg.com https://esm.sh blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https:; font-src 'self' data: https:; connect-src 'self' https://esm.sh https://unpkg.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"}});
 }
};
