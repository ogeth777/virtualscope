export async function getVirtualUsd(){
 const coinbase=await fetch("https://api.coinbase.com/v2/prices/VIRTUAL-USD/spot",{headers:{accept:"application/json"},signal:AbortSignal.timeout(7000)}).catch(()=>null);
 if(coinbase?.ok){const p=await coinbase.json();const n=Number(p?.data?.amount);if(n>0)return {price:n,source:"Coinbase"};}
 const kraken=await fetch("https://api.kraken.com/0/public/Ticker?pair=VIRTUALUSD",{headers:{accept:"application/json"},signal:AbortSignal.timeout(7000)}).catch(()=>null);
 if(kraken?.ok){const p=await kraken.json();const q=p?.result?.VIRTUALUSD;const n=Number(q?.c?.[0]||0);if(n>0)return {price:n,source:"Kraken"};}
 return {price:0,source:"unavailable"};
}

const DEX_NETWORK={BASE:"base",SOLANA:"solana",ROBINHOOD:"robinhood"};
const finiteOrNull=value=>{if(value===null||value===undefined||value==="")return null;const n=Number(value);return Number.isFinite(n)&&n>=0?n:null;};

async function getDexTokenMetrics(chain,address,env,ctx,cache,origin){
 const network=DEX_NETWORK[chain];
 if(!network||!address)return null;
 const normalized=chain==="SOLANA"?address:address.toLowerCase();
 const cacheKey=new Request(origin+"/__vs-cache/v1/dex-token?chain="+chain+"&address="+encodeURIComponent(normalized));
 const cached=await cache.match(cacheKey);
 if(cached){
  try{return {...await cached.json(),coverage:"full"};}catch{}
 }
 try{
  const headers={accept:"application/json"};
  const apiKey=typeof env.DEXPAPRIKA_API_KEY==="string"?env.DEXPAPRIKA_API_KEY.trim():"";
  if(apiKey)headers.Authorization=apiKey;
  const response=await fetch("https://api.dexpaprika.com/networks/"+network+"/tokens/"+encodeURIComponent(address),{headers,signal:AbortSignal.timeout(9000)});
  if(!response.ok)return null;
  const raw=await response.json();
  const returnedId=String(raw?.id||raw?.summary?.id||"");
  const matches=chain==="SOLANA"?returnedId===address:returnedId.toLowerCase()===address.toLowerCase();
  if(!matches)return null;
  const summary=raw?.summary||{};
  const price=finiteOrNull(summary.price_usd);
  if(price===null||price<=0)return null;
  const periods=summary;
  const volume=periods["24h"]||{};
  const data={
   price,
   coverage:"full",
   fdv:finiteOrNull(summary.fdv),
   liquidity:finiteOrNull(summary.liquidity_usd),
   volume:finiteOrNull(volume.volume_usd),
   change:finiteOrNull(volume.last_price_usd_change),
   price5m:finiteOrNull((periods["5m"]||{}).last_price_usd_change),
   price1h:finiteOrNull((periods["1h"]||{}).last_price_usd_change),
   price6h:finiteOrNull((periods["6h"]||{}).last_price_usd_change)
  };
  const cachedResponse=Response.json(data,{headers:{"Cache-Control":"public, max-age=45"}});
  ctx.waitUntil(cache.put(cacheKey,cachedResponse));
  return data;
 }catch{return null;}
}


async function getDexBatchPrices(chain,addresses,env,ctx,cache,origin){
 const network=DEX_NETWORK[chain];
 const apiKey=typeof env.DEXPAPRIKA_API_KEY==="string"?env.DEXPAPRIKA_API_KEY.trim():"";
 if(!network||!apiKey||!addresses.length)return {prices:new Map(),success:false};
 const normalize=address=>chain==="SOLANA"?address:address.toLowerCase();
 const unique=[...new Set(addresses)].filter(Boolean);
 const cacheKey=new Request(origin+"/__vs-cache/v1/dex-batch-prices?chain="+chain+"&tokens="+encodeURIComponent(unique.join(",")));
 const cached=await cache.match(cacheKey);
 if(cached){
  try{
   const stored=await cached.json();
   return {prices:new Map(Object.entries(stored)),success:true};
  }catch{}
 }
 try{
  const tokens=unique.map(encodeURIComponent).join(",");
  const response=await fetch("https://api.dexpaprika.com/networks/"+network+"/multi/prices?tokens="+tokens,{
   headers:{accept:"application/json",Authorization:apiKey},
   signal:AbortSignal.timeout(9000)
  });
  if(!response.ok)return {prices:new Map(),success:false};
  const rows=await response.json();
  if(!Array.isArray(rows))return {prices:new Map(),success:false};
  const requested=new Set(unique.map(normalize));
  const prices={};
  for(const row of rows){
   const id=String(row?.id||"");
   const key=normalize(id);
   const price=finiteOrNull(row?.price_usd);
   if(requested.has(key)&&price!==null&&price>0)prices[key]=price;
  }
  ctx.waitUntil(cache.put(cacheKey,Response.json(prices,{headers:{"Cache-Control":"public, max-age=45"}})));
  return {prices:new Map(Object.entries(prices)),success:true};
 }catch{
  return {prices:new Map(),success:false};
 }
}

export async function markets(url,ctx,commonHeaders,env={}){
 try{
  const chain=(url.searchParams.get("chain")||"BASE").toUpperCase(),page=Math.max(1,Math.min(871,Number(url.searchParams.get("page")||1))),address=(url.searchParams.get("address")||"").trim(),uid=(url.searchParams.get("uid")||"").trim();
  if(!DEX_NETWORK[chain])return Response.json({error:"Unsupported network."},{status:400,headers:commonHeaders});
  if(address&&uid)return Response.json({error:"Provide either address or uid, not both."},{status:400,headers:commonHeaders});
  if(address&&!/^[a-zA-Z0-9]{20,64}$/.test(address))return Response.json({error:"Invalid token address."},{status:400,headers:commonHeaders});
  if(uid&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(uid))return Response.json({error:"Invalid Virtuals project UID."},{status:400,headers:commonHeaders});
  const cacheKey=new Request(url.origin+"/__vs-cache/v9/markets?chain="+chain+"&page="+page+"&address="+encodeURIComponent(address)+"&uid="+encodeURIComponent(uid)),cache=caches.default,cached=await cache.match(cacheKey);
  if(cached){const h=new Headers(cached.headers);h.set("X-Data-Cache","HIT");return new Response(cached.body,{status:cached.status,headers:h});}
  const query=new URLSearchParams();query.set("filters[chain]",chain);if(address)query.set("filters[tokenAddress]",address);if(uid)query.set("filters[uid]",uid);query.set("pagination[pageSize]",address||uid?"1":"100");query.set("pagination[page]",String(address||uid?1:page));
  const [tokensResponse,priceInfo]=await Promise.all([
   fetch("https://api.virtuals.io/api/virtuals?"+query.toString(),{headers:{accept:"application/json"},signal:AbortSignal.timeout(15000)}),
   getVirtualUsd()
  ]);
  if(!tokensResponse.ok)return Response.json({error:"Virtuals market API returned "+tokensResponse.status+"."},{status:502,headers:commonHeaders});
  const raw=await tokensResponse.json();if(!Array.isArray(raw?.data))return Response.json({error:"Unexpected response from Virtuals market API."},{status:502,headers:commonHeaders});
  const asNumber=value=>{const n=Number(value);return Number.isFinite(n)?n:0;};
  const dexMetrics=new Array(raw.data.length).fill(null);
  const dexLookupComplete=new Array(raw.data.length).fill(false);
  const contractEntries=raw.data.map((token,index)=>({index,address:String(token.tokenAddress||"").trim()}))
   .filter(entry=>/^[a-zA-Z0-9]{20,64}$/.test(entry.address));
  const apiKey=typeof env.DEXPAPRIKA_API_KEY==="string"&&env.DEXPAPRIKA_API_KEY.trim().length>0;
  // Bound full lookups so a 100-token page stays below Workers Free subrequest limits.
  const detailedLimit=apiKey?15:30;
  const detailedEntries=contractEntries.slice(0,detailedLimit);
  let cursor=0;
  const detailWorkers=Array.from({length:Math.min(5,detailedEntries.length)},async()=>{
   while(cursor<detailedEntries.length){
    const entry=detailedEntries[cursor++];
    dexMetrics[entry.index]=await getDexTokenMetrics(chain,entry.address,env,ctx,cache,url.origin);
    dexLookupComplete[entry.index]=true;
   }
  });
  await Promise.all(detailWorkers);

  // The keyed DexPaprika endpoint returns spot prices for up to 10 contracts per request.
  // Non-price metrics remain null on rows covered by batched price lookup only.
  if(apiKey){
   const remainingEntries=contractEntries.slice(detailedEntries.length);
   const batches=[];
   for(let i=0;i<remainingEntries.length;i+=10)batches.push(remainingEntries.slice(i,i+10));
   for(let offset=0;offset<batches.length;offset+=5){
    const wave=batches.slice(offset,offset+5);
    const results=await Promise.all(wave.map(batch=>getDexBatchPrices(chain,batch.map(entry=>entry.address),env,ctx,cache,url.origin)));
    for(let i=0;i<wave.length;i++){
     const batch=wave[i],result=results[i];
     for(const entry of batch){
      const normalize=address=>chain==="SOLANA"?address:address.toLowerCase();
      const priceValue=result.prices.get(normalize(entry.address));
      dexLookupComplete[entry.index]=result.success;
      if(priceValue!==undefined){
       dexMetrics[entry.index]={
        price:priceValue,coverage:"price_only",fdv:null,liquidity:null,volume:null,
        change:null,price5m:null,price1h:null,price6h:null
       };
      }
     }
    }
   }
  }
  const tokens=raw.data.map((t,index)=>{
   const totalSupply=asNumber(t.totalSupply),circulatingSupply=asNumber(t.circulatingSupply);
   const virtualsFdv=asNumber(t.fdvInVirtual),virtualsMcap=asNumber(t.mcapInVirtual||t.fdvInVirtual);
   const virtualsFdvEstimate=virtualsFdv*priceInfo.price,virtualsMarketCapEstimate=virtualsMcap*priceInfo.price;
   const virtualsLiquidityEstimate=asNumber(t.liquidityUsd),virtualsVolumeEstimate=asNumber(t.volume24h);
   const tokenAddress=String(t.tokenAddress||"").trim(),hasContract=/^[a-zA-Z0-9]{20,64}$/.test(tokenAddress);
   const dex=dexMetrics[index];
   const marketDataStatus=dex?"onchain":!hasContract?"prelaunch":dexLookupComplete[index]?"unavailable":"deferred";
   const marketDataCoverage=dex?.coverage||(!hasContract||dexLookupComplete[index]?"none":"not_checked");
   const livePrice=dex?.price??null;
   const liveMarketCap=dex&&circulatingSupply>0?circulatingSupply*dex.price:null;
   const image=typeof t.image?.url==="string"?(t.image.url.startsWith("http")?t.image.url:"https://api.virtuals.io"+t.image.url):"";
   const socials=t.socials||{},verifiedLinks=socials.VERIFIED_LINKS||{},userLinks=socials.USER_LINKS||{};
   const link=(...values)=>{const found=values.find(v=>typeof v==="string"&&/^https?:\/\//i.test(v.trim()));return found?String(found).trim():"";};
   return {
    id:String(t.uid||t.id||index),uid:String(t.uid||""),walletAddress:String(t.walletAddress||""),preToken:String(t.preToken||""),totalSupply,circulatingSupply,
    name:String(t.name||"Unknown agent"),symbol:String(t.symbol||"—"),rank:(page-1)*100+index+1,chain:String(t.chain||chain),status:String(t.status||"UNKNOWN"),
    price:livePrice,change:dex?.change??null,marketCap:liveMarketCap,fdv:dex?.fdv??null,volume:dex?.volume??null,liquidity:dex?.liquidity??null,
    marketDataStatus,marketDataCoverage,marketDataSource:dex?"DexPaprika":"",
    virtualsFdvEstimate,virtualsMarketCapEstimate,virtualsLiquidityEstimate,virtualsVolumeEstimate,
    holders:asNumber(t.holderCount),supply:circulatingSupply||totalSupply,address:tokenAddress,poolAddress:String(t.lpAddress||""),createdAt:String(t.createdAt||""),image,description:String(t.description||""),
    symbolAddress:tokenAddress,volumeVirtual:asNumber(t.volume24h),fdvVirtual:virtualsFdv,netVolume:asNumber(t.netVolume24h),
    price5m:dex?.price5m??null,price1h:dex?.price1h??null,price6h:dex?.price6h??null,
    website:link(userLinks.WEBSITE,socials.WEBSITE,verifiedLinks.WEBSITE),twitter:link(verifiedLinks.TWITTER,socials.TWITTER,socials.X),telegram:link(verifiedLinks.TELEGRAM,socials.TELEGRAM),discord:link(verifiedLinks.DISCORD,socials.DISCORD),youtube:link(verifiedLinks.YOUTUBE,socials.YOUTUBE),
    category:String(t.category||""),role:String(t.role||""),level:asNumber(t.level),mindshare:asNumber(t.mindshare),creator:String(t.creator?.displayName||t.creator?.username||""),verified:Boolean(t.isVerified),tokenUtility:String(t.tokenUtility||""),roadmap:typeof t.roadmap==="string"?t.roadmap:t.roadmap?JSON.stringify(t.roadmap):"",additionalDetails:typeof t.additionalDetails==="string"?t.additionalDetails:t.additionalDetails?JSON.stringify(t.additionalDetails):"",agentId:String(t.acpAgentId||t.v3AcpAgentId||"")
   };
  });
  const pagination=raw.meta?.pagination||{},output={tokens,chain,page,total:asNumber(pagination.total),pageCount:asNumber(pagination.pageCount),virtualUsd:priceInfo.price,priceSource:"DexPaprika for launched tokens; "+priceInfo.source+" for Virtuals reference estimates",updatedAt:new Date().toISOString(),source:"Virtuals Protocol API + DexPaprika + "+priceInfo.source};
  const response=Response.json(output,{headers:{...commonHeaders,"Cache-Control":"public, max-age=20, stale-while-revalidate=20","X-Data-Cache":"MISS"}});
  ctx.waitUntil(cache.put(cacheKey,response.clone()));return response;
 }catch(error){const message=error instanceof Error?error.message:"Unknown market data error";return Response.json({error:"Could not load Virtuals ecosystem data: "+message},{status:502,headers:commonHeaders});}
}
