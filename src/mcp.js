import {
  VIRTUALSCOPE_PROTOCOL_VERSION,
  VIRTUALSCOPE_SERVER_INFO,
  VIRTUALSCOPE_INSTRUCTIONS,
  VIRTUALSCOPE_MCP_TOOLS,
} from "./metadata.js";
import { agentAnalytics, chart, markets, monitorWatchlist } from "./services/index.js";

export async function handleVirtualScopeMcp(request,env,ctx,baseHeaders,env){
 const cors={...baseHeaders,"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name","Access-Control-Max-Age":"86400"};
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(request.method!=="POST")return new Response("Method Not Allowed",{status:405,headers:{...cors,"Allow":"POST, OPTIONS"}});
 const accept=request.headers.get("Accept")||"";
 if(!accept.includes("application/json")||!accept.includes("text/event-stream"))return new Response("Accept must include application/json and text/event-stream",{status:406,headers:cors});
 const raw=await request.text();
 if(raw.length>65536)return Response.json({jsonrpc:"2.0",id:null,error:{code:-32600,message:"Request body exceeds 64 KiB."}},{status:413,headers:cors});
 let msg;try{msg=JSON.parse(raw);}catch{return Response.json({jsonrpc:"2.0",id:null,error:{code:-32700,message:"Parse error."}},{status:400,headers:cors});}
 const id=Object.prototype.hasOwnProperty.call(msg||{},"id")?msg.id:null;
 const fail=(code,message,status=400,data)=>Response.json({jsonrpc:"2.0",id,error:{code,message,...(data?{data}:{})}},{status,headers:cors});
 if(!msg||msg.jsonrpc!=="2.0"||typeof msg.method!=="string")return fail(-32600,"Invalid JSON-RPC request.");
 const method=msg.method,params=msg.params||{},version=request.headers.get("MCP-Protocol-Version")||"";
 const legacy=version==="2025-11-25";
 const modern=version===VIRTUALSCOPE_PROTOCOL_VERSION;
 if(!legacy&&!modern){
  if(method==="initialize"&&params.protocolVersion==="2025-11-25"&&!version){
   return Response.json({jsonrpc:"2.0",id,result:{protocolVersion:"2025-11-25",capabilities:{tools:{listChanged:false}},serverInfo:VIRTUALSCOPE_SERVER_INFO,instructions:VIRTUALSCOPE_INSTRUCTIONS}},{headers:cors});
  }
  return fail(-32600,"Unsupported protocol version. Supported versions: 2026-07-28 and 2025-11-25.",400,{supportedVersions:["2026-07-28","2025-11-25"]});
 }
 if(modern){
  if(request.headers.get("Mcp-Method")!==method)return fail(-32600,"Mcp-Method header must match the JSON-RPC method.");
  const meta=params._meta||{};
  if(meta["io.modelcontextprotocol/protocolVersion"]!==version)return fail(-32600,"MCP-Protocol-Version header does not match params._meta protocolVersion.",400);
  if(!meta["io.modelcontextprotocol/clientInfo"]||!meta["io.modelcontextprotocol/clientCapabilities"])return fail(-32600,"Request params._meta must include clientInfo and clientCapabilities.");
  if(method==="tools/call"&&request.headers.get("Mcp-Name")!==params.name)return fail(-32600,"Mcp-Name header must match params.name.");
 }
 if(legacy&&request.headers.get("Mcp-Method")&&request.headers.get("Mcp-Method")!==method)return fail(-32600,"Mcp-Method does not match JSON-RPC method.");
 if(!Object.prototype.hasOwnProperty.call(msg,"id")){
  if(method==="notifications/initialized"||method==="notifications/cancelled")return new Response(null,{status:202,headers:cors});
  return new Response(null,{status:202,headers:cors});
 }
 if(legacy&&method==="initialize"){
  return Response.json({jsonrpc:"2.0",id,result:{protocolVersion:"2025-11-25",capabilities:{tools:{listChanged:false}},serverInfo:VIRTUALSCOPE_SERVER_INFO,instructions:VIRTUALSCOPE_INSTRUCTIONS}},{headers:cors});
 }
 if(modern&&method==="initialize"){
  return Response.json({jsonrpc:"2.0",id,result:{protocolVersion:VIRTUALSCOPE_PROTOCOL_VERSION,capabilities:{tools:{listChanged:false}},serverInfo:VIRTUALSCOPE_SERVER_INFO,instructions:VIRTUALSCOPE_INSTRUCTIONS}},{headers:cors});
 }
 if(legacy&&method==="notifications/initialized")return new Response(null,{status:202,headers:cors});
 if(modern&&method==="server/discover"){const result={resultType:"complete",supportedVersions:[VIRTUALSCOPE_PROTOCOL_VERSION],capabilities:{tools:{}},_meta:{"io.modelcontextprotocol/serverInfo":VIRTUALSCOPE_SERVER_INFO},instructions:VIRTUALSCOPE_INSTRUCTIONS,ttlMs:3600000,cacheScope:"public"};return Response.json({jsonrpc:"2.0",id,result},{headers:cors});}
 if(method==="ping")return Response.json({jsonrpc:"2.0",id,result:{}},{headers:cors});
 if(method==="tools/list"){
  const result=modern?{resultType:"complete",tools:VIRTUALSCOPE_MCP_TOOLS,ttlMs:60000,cacheScope:"public"}:{tools:VIRTUALSCOPE_MCP_TOOLS};
  return Response.json({jsonrpc:"2.0",id,result},{headers:cors});
 }
 if(method!=="tools/call")return fail(-32601,"Method not found: "+method,404);
 const toolName=params.name,args=params.arguments||{};
 if(!VIRTUALSCOPE_MCP_TOOLS.some(t=>t.name===toolName))return fail(-32602,"Unknown tool: "+String(toolName));
 try{
  let data;
  if(toolName==="list_agent_tokens"){
   const chain=String(args.chain||"BASE").toUpperCase(),page=Math.max(1,Math.min(871,Math.floor(Number(args.page)||1))),limit=Math.max(1,Math.min(100,Math.floor(Number(args.limit)||30)));
   const u=new URL("https://virtualscope.lol/api/markets");u.searchParams.set("chain",chain);u.searchParams.set("page",String(page));
   const res=await markets(u,ctx,baseHeaders,env);const body=await res.json();if(!res.ok)throw new Error(JSON.stringify(body));
   data={chain,page:body.page,total:body.total,pageCount:body.pageCount,sampledTokens:Math.min(limit,(body.tokens||[]).length),source:body.source,updatedAt:body.updatedAt,tokens:(body.tokens||[]).slice(0,limit)};
  } else if(toolName==="search_agent_tokens"){
   const query=String(args.query||"").trim().toLowerCase();if(!query)throw new Error("query is required.");
   const chain=String(args.chain||"BASE").toUpperCase(),pages=Math.max(1,Math.min(5,Math.floor(Number(args.pages)||3)));
   const firstUrl=new URL("https://virtualscope.lol/api/markets");firstUrl.searchParams.set("chain",chain);firstUrl.searchParams.set("page","1");
   const firstRes=await markets(firstUrl,ctx,baseHeaders,env),first=await firstRes.json();if(!firstRes.ok)throw new Error(JSON.stringify(first));
   const totalPages=Math.max(1,Math.min(pages,Number(first.pageCount)||pages));
   const rest=await Promise.all(Array.from({length:Math.max(0,totalPages-1)},(_,i)=>{const u=new URL("https://virtualscope.lol/api/markets");u.searchParams.set("chain",chain);u.searchParams.set("page",String(i+2));return markets(u,ctx,baseHeaders,env).then(async r=>{const x=await r.json();if(!r.ok)throw new Error(JSON.stringify(x));return x;});}));
   const all=[...(first.tokens||[]),...rest.flatMap(x=>x.tokens||[])];
   const matches=all.filter(t=>[t.name,t.symbol,t.category,t.role,t.description].some(v=>String(v||"").toLowerCase().includes(query)));
   data={query:args.query,chain,sourcePagesScanned:totalPages,recordsScanned:all.length,totalTokensInSource:first.total,pageCount:first.pageCount,matches:matches.slice(0,30),matchCount:matches.length,source:first.source,updatedAt:first.updatedAt};
  } else if(toolName==="get_agent_token"){
   const chain=String(args.chain||"BASE").toUpperCase(),address=String(args.address||"").trim(),uid=String(args.uid||"").trim();
   if(Boolean(address)===Boolean(uid))throw new Error("Provide exactly one identifier: address or uid.");
   if(address&&!/^[a-zA-Z0-9]{20,64}$/.test(address))throw new Error("Invalid token address.");
   if(uid&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(uid))throw new Error("Invalid Virtuals project UID.");
   const u=new URL("https://virtualscope.lol/api/token");u.searchParams.set("chain",chain);u.searchParams.set(address?"address":"uid",address||uid);
   const res=await markets(u,ctx,baseHeaders,env),body=await res.json();if(!res.ok)throw new Error(JSON.stringify(body));
   data={chain,...(address?{address}:{uid}),token:body.tokens?.[0]||null,source:body.source,updatedAt:body.updatedAt};
  } else if(toolName==="get_agent_price_history"){
   const chain=String(args.chain||"BASE").toUpperCase(),pool=String(args.pool||"").trim(),address=String(args.address||"").trim(),range=String(args.range||"7D").toUpperCase();
   if(!/^[a-zA-Z0-9]{20,64}$/.test(pool)||!/^[a-zA-Z0-9]{20,64}$/.test(address))throw new Error("Valid pool and target token addresses are required.");
   if(!["24H","7D","30D","90D"].includes(range))throw new Error("range must be 24H, 7D, 30D or 90D.");
   const u=new URL("https://virtualscope.lol/api/chart");u.searchParams.set("chain",chain);u.searchParams.set("pool",pool);u.searchParams.set("address",address);u.searchParams.set("range",range);
   const res=await chart(u,env,ctx,baseHeaders,env),body=await res.json();if(!res.ok)throw new Error(JSON.stringify(body));
   data=body;
  } else if(toolName==="get_market_snapshot"){
   const chain=String(args.chain||"BASE").toUpperCase(),u=new URL("https://virtualscope.lol/api/markets");u.searchParams.set("chain",chain);u.searchParams.set("page","1");
   const res=await markets(u,ctx,baseHeaders,env),body=await res.json();if(!res.ok)throw new Error(JSON.stringify(body));
   const tokens=body.tokens||[],sum=key=>tokens.reduce((n,t)=>n+(Number(t[key])||0),0),sortBy=key=>tokens.filter(t=>typeof t[key]==="number"&&Number.isFinite(t[key])&&t[key]>0).slice().sort((a,b)=>b[key]-a[key]).slice(0,5).map(t=>({name:t.name,symbol:t.symbol,address:t.address,value:t[key]}));
   data={chain,totalTokensInSource:body.total,sourcePage:body.page,sourcePageCount:body.pageCount,sampledTokens:tokens.length,aggregates:{marketCapSampled:sum("marketCap"),fdvSampled:sum("fdv"),volume24hSampled:sum("volume"),liquiditySampled:sum("liquidity")},top5ByVolume:sortBy("volume"),top5ByLiquidity:sortBy("liquidity"),top5Gainers:tokens.filter(t=>Number(t.change)>0).sort((a,b)=>b.change-a.change).slice(0,5).map(t=>({name:t.name,symbol:t.symbol,change24h:t.change})),source:body.source,updatedAt:body.updatedAt,note:"Aggregates and rankings are calculated from the sampled first page only; totalTokensInSource is the upstream full-market count."};
  } else if(toolName==="monitor_agent_watchlist"){
   data=await monitorWatchlist(args,ctx,baseHeaders,env);
  } else if(toolName==="get_site_agent_activity"){
   const res=await agentAnalytics(env,ctx,baseHeaders,env),body=await res.json();if(!res.ok)throw new Error(JSON.stringify(body));data=body;
  }
  const content={type:"text",text:JSON.stringify(data)};
  const result=modern?{resultType:"complete",content:[content],isError:false,_meta:{"io.modelcontextprotocol/serverInfo":VIRTUALSCOPE_SERVER_INFO}}:{content:[content],isError:false};
  return Response.json({jsonrpc:"2.0",id,result},{headers:cors});
 }catch(error){
  const message=error instanceof Error?error.message:"Unknown VirtualScope tool error";
  const content={type:"text",text:message};
  const result=modern?{resultType:"complete",content:[content],isError:true,_meta:{"io.modelcontextprotocol/serverInfo":VIRTUALSCOPE_SERVER_INFO}}:{content:[content],isError:true};
  return Response.json({jsonrpc:"2.0",id,result},{headers:cors});
 }
}
