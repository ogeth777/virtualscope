export async function chart(url,env,ctx,commonHeaders){
 try{
  const chain=(url.searchParams.get("chain")||"BASE").toUpperCase();
  const pool=(url.searchParams.get("pool")||"").trim();
  const address=(url.searchParams.get("address")||"").trim();
  const range=(url.searchParams.get("range")||"7D").toUpperCase();
  const network=chain==="BASE"?"base":chain==="SOLANA"?"solana":chain==="ROBINHOOD"?"robinhood":null;
  if(!network)return Response.json({error:"Unsupported chart network."},{status:422,headers:commonHeaders});
  if(!/^[a-zA-Z0-9]{20,64}$/.test(pool))return Response.json({error:"Invalid liquidity pool address."},{status:400,headers:commonHeaders});
  if(!/^[a-zA-Z0-9]{20,64}$/.test(address))return Response.json({error:"A valid target token address is required so the chart can use the correct side of the selected pool."},{status:400,headers:commonHeaders});
  const ranges={"24H":{start:"-24h",interval:"15m",limit:96},"7D":{start:"-7d",interval:"1h",limit:168},"30D":{start:"-30d",interval:"6h",limit:120,requiredPlan:"Dev"},"90D":{start:"-90d",interval:"24h",limit:90,requiredPlan:"Pro"}};
  const config=ranges[range];if(!config)return Response.json({error:"Unsupported chart range."},{status:422,headers:commonHeaders});
  const apiKey=typeof env.DEXPAPRIKA_API_KEY==="string"?env.DEXPAPRIKA_API_KEY.trim():"";
  if(!apiKey)return Response.json({error:"Add a free DexPaprika API key as the DEXPAPRIKA_API_KEY Worker secret to enable historical OHLCV charts."},{status:503,headers:commonHeaders});
  const cache=caches.default;
  const metaKey=new Request(url.origin+"/__vs-cache/v1/pool-meta?chain="+chain+"&pool="+encodeURIComponent(pool));
  let poolInfoResponse=await cache.match(metaKey);
  if(!poolInfoResponse){
   const poolEndpoint="https://api.dexpaprika.com/networks/"+network+"/pools/"+encodeURIComponent(pool);
   const poolResponse=await fetch(poolEndpoint,{headers:{accept:"application/json",Authorization:apiKey},signal:AbortSignal.timeout(10000)});
   if(!poolResponse.ok)return Response.json({error:"Could not resolve pool metadata from DexPaprika.",providerStatus:poolResponse.status},{status:502,headers:commonHeaders});
   const poolInfo=await poolResponse.json();
   if(!poolInfo?.base_token_id||!poolInfo?.quote_token_id)return Response.json({error:"DexPaprika returned incomplete pool metadata; cannot identify the requested token price side."},{status:502,headers:commonHeaders});
   poolInfoResponse=Response.json({baseTokenId:String(poolInfo.base_token_id),quoteTokenId:String(poolInfo.quote_token_id),tokens:Array.isArray(poolInfo.tokens)?poolInfo.tokens.map(t=>({id:String(t.id||""),name:String(t.name||""),symbol:String(t.symbol||"")})):[]},{headers:{"Cache-Control":"public, max-age=3600"}});
   ctx.waitUntil(cache.put(metaKey,poolInfoResponse.clone()));
  }
  const poolInfo=await poolInfoResponse.json();
  const sameAddress=(candidate)=>chain==="SOLANA"?String(candidate)===address:String(candidate).toLowerCase()===address.toLowerCase();
  let inversed=false;
  if(sameAddress(poolInfo.baseTokenId))inversed=false;
  else if(sameAddress(poolInfo.quoteTokenId))inversed=true;
  else return Response.json({error:"The requested token address is not one of the two tokens in the selected liquidity pool.",pool,tokenAddress:address,baseTokenId:poolInfo.baseTokenId,quoteTokenId:poolInfo.quoteTokenId},{status:422,headers:commonHeaders});
  const token=poolInfo.tokens.find(t=>sameAddress(t.id))||{};
  const cacheKey=new Request(url.origin+"/__vs-cache/v3/chart?chain="+chain+"&pool="+encodeURIComponent(pool)+"&address="+encodeURIComponent(address)+"&range="+range),cached=await cache.match(cacheKey);
  if(cached){const h=new Headers(cached.headers);h.set("X-Chart-Cache","HIT");return new Response(cached.body,{status:cached.status,headers:h});}
  const endpoint="https://api.dexpaprika.com/networks/"+network+"/pools/"+encodeURIComponent(pool)+"/ohlcv?start="+encodeURIComponent(config.start)+"&interval="+config.interval+"&limit="+config.limit+(inversed?"&inversed=true":"");
  const response=await fetch(endpoint,{headers:{accept:"application/json",Authorization:apiKey},signal:AbortSignal.timeout(12000)});
  if(!response.ok){
   const details=await response.text().catch(()=>"");
   const status=response.status===429?429:response.status===403?403:502;
   const planMessage=response.status===403?(config.requiredPlan?range+" history requires the DexPaprika "+config.requiredPlan+" plan. Your current API key does not include that history window.":"Your DexPaprika key does not include the requested candle interval or history window."):"";
   return Response.json({error:response.status===429?"DexPaprika rate limit reached. Try again shortly.":response.status===403?planMessage:"Historical data provider returned "+response.status+".",providerStatus:response.status,requiredPlan:response.status===403?(config.requiredPlan||"higher plan"):null,range,details:details.slice(0,300)},{status,headers:commonHeaders});
  }
  const raw=await response.json();
  if(!Array.isArray(raw))return Response.json({error:"Unexpected historical candle response."},{status:502,headers:commonHeaders});
  const candles=raw.map(c=>({time:Math.floor(Date.parse(c.time_open)/1000),open:Number(c.open),high:Number(c.high),low:Number(c.low),close:Number(c.close),volume:Number(c.volume)})).filter(c=>[c.time,c.open,c.high,c.low,c.close,c.volume].every(Number.isFinite));
  if(!candles.length)return Response.json({error:"No historical candles are available for this pool in the selected range."},{status:404,headers:commonHeaders});
  const output={chain,pool,tokenAddress:address,tokenName:token.name||"",tokenSymbol:token.symbol||"",priceUnit:"USD",poolPriceSide:inversed?"quote":"base",range,source:"DexPaprika OHLCV",updatedAt:new Date().toISOString(),candles};
  const result=Response.json(output,{headers:{...commonHeaders,"Cache-Control":"public, max-age=120, stale-while-revalidate=300","X-Chart-Cache":"MISS"}});
  ctx.waitUntil(cache.put(cacheKey,result.clone()));return result;
 }catch(error){const message=error instanceof Error?error.message:"Unknown chart data error";return Response.json({error:"Could not load historical market data: "+message},{status:502,headers:commonHeaders});}
}