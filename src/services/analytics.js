export async function agentAnalytics(env,ctx,headers){
 try{
  const cacheKey=new Request("https://virtualscope.lol/__vs-cache/v2/agent-analytics");
  const cache=caches.default,cached=await cache.match(cacheKey);
  if(cached){const h=new Headers(cached.headers);h.set("X-Agent-Analytics-Cache","HIT");return new Response(cached.body,{status:cached.status,headers:h});}
  const readinessKey=typeof env.DNA_API_KEY==="string"?env.DNA_API_KEY.trim():"";
  const reportingKey=typeof env.D3_REPORTING_API_KEY==="string"?env.D3_REPORTING_API_KEY.trim():"";
  if(!readinessKey)return Response.json({error:"D3 DNA_API_KEY Worker secret is not configured."},{status:503,headers:headers});
  const readinessAuth={Authorization:"Bearer "+readinessKey,Accept:"application/json"};
  const reportingAuth=reportingKey?{Authorization:"Bearer "+reportingKey,Accept:"application/json"}:null;
  const timeout=()=>AbortSignal.timeout(12000);
  const [freshResponse,meResponse,usageResponse,agentsResponse]=await Promise.all([
   fetch("https://api.d3.com/v1/check?domain=virtualscope.lol&fresh=true",{headers:readinessAuth,signal:timeout()}),
   reportingAuth?fetch("https://api.d3.com/v1/me",{headers:reportingAuth,signal:timeout()}):Promise.resolve(null),
   reportingAuth?fetch("https://api.d3.com/v1/usage?window=7d&host=virtualscope.lol",{headers:reportingAuth,signal:timeout()}):Promise.resolve(null),
   reportingAuth?fetch("https://api.d3.com/v1/usage?window=7d&host=virtualscope.lol&by=agent",{headers:reportingAuth,signal:timeout()}):Promise.resolve(null)
  ]);
  let readiness=null,usage=null,agents=null,errors=[];
  const meBody=meResponse?.ok?await meResponse.json().catch(()=>null):null;
  const grantedPermissions=meBody&&Array.isArray(meBody.grants)?meBody.grants.map(g=>g.permission).filter(Boolean):null;
  const freshBody=await freshResponse.json().catch(()=>null);
  if(freshResponse.ok)readiness=freshBody;
  else{
   errors.push({area:"readiness",status:freshResponse.status,code:freshBody?.error?.code||freshBody?.code||null,message:freshResponse.status===401?"The D3 key is not authorized to request fresh readiness checks.":freshResponse.status===403?"The D3 key cannot request fresh readiness checks.":"D3 readiness check failed."});
   const cachedResponse=await fetch("https://api.d3.com/v1/check?domain=virtualscope.lol",{headers:{Accept:"application/json"},signal:timeout()});
   if(cachedResponse.ok)readiness={...await cachedResponse.json(),freshRequested:false};
  }
  if(!reportingKey){
   errors.push({area:"usage",status:503,code:"reporting_key_missing",message:"Add a separate D3_REPORTING_API_KEY Worker secret with usage:read permission. Keep DNA_API_KEY dedicated to D3 site middleware."});
  }else{
   const usageBody=await usageResponse.json().catch(()=>null);
   if(usageResponse.ok)usage=usageBody;
   else errors.push({area:"usage",status:usageResponse.status,code:usageBody?.error?.code||usageBody?.code||null,message:usageResponse.status===403?"The separate D3 reporting key needs the usage:read permission.":usageResponse.status===401?"The D3 reporting key is not authorized to read usage.":"D3 usage report is temporarily unavailable."});
   const agentsBody=await agentsResponse.json().catch(()=>null);
   if(agentsResponse.ok)agents=agentsBody;
   else errors.push({area:"agent_breakdown",status:agentsResponse.status,code:agentsBody?.error?.code||agentsBody?.code||null,message:agentsResponse.status===403?"The separate D3 reporting key needs usage:read permission for the per-agent breakdown.":"Per-agent breakdown is temporarily unavailable."});
  }
  const output={
   domain:"virtualscope.lol",
   source:"D3 DNA",
   checkedAt:new Date().toISOString(),
   readiness:readiness?{ready:readiness.readiness?.ready??false,passed:readiness.readiness?.passed??0,checks:readiness.readiness?.checks??[],cached:readiness.cached??null,checkedAt:readiness.checkedAt??null,freshRequested:readiness.freshRequested??true}:null,
   usage:usage?{window:usage.window,requests:usage.requests,agentRequests:usage.agent_requests,agents:usage.agents,trust:usage.trust,previous:usage.previous}:null,
   agents:agents?(Array.isArray(agents.data)?agents.data:[]).slice(0,20):null,
   permissions:{reportingKeyConfigured:Boolean(reportingKey),granted:grantedPermissions,usageRead:grantedPermissions?grantedPermissions.includes("usage:read"):null},
   availability:{readiness:Boolean(readiness),usage:Boolean(usage),agentBreakdown:Boolean(agents)},
   errors
  };
  const response=Response.json(output,{headers:{...headers,"Cache-Control":"public, max-age=300, stale-while-revalidate=300","X-Agent-Analytics-Cache":"MISS"}});
  ctx.waitUntil(cache.put(cacheKey,response.clone()));
  return response;
 }catch(error){
  const message=error instanceof Error?error.message:"Unknown D3 analytics error";
  return Response.json({error:"Could not load D3 agent analytics: "+message},{status:502,headers:headers});
 }
}