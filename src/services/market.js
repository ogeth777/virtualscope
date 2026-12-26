export async function getVirtualUsd(){
 const coinbase=await fetch("https://api.coinbase.com/v2/prices/VIRTUAL-USD/spot",{headers:{accept:"application/json"},signal:AbortSignal.timeout(7000)}).catch(()=>null);
 if(coinbase?.ok){const p=await coinbase.json();const n=Number(p?.data?.amount);if(n>0)return {price:n,source:"Coinbase"};}
 const kraken=await fetch("https://api.kraken.com/0/public/Ticker?pair=VIRTUALUSD",{headers:{accept:"application/json"},signal:AbortSignal.timeout(7000)}).catch(()=>null);
 if(kraken?.ok){const p=await kraken.json();const q=p?.result?.VIRTUALUSD;const n=Number(q?.c?.[0]||0);if(n>0)return {price:n,source:"Kraken"};}
 return {price:0,source:"unavailable"};
}

export async function markets(url,ctx,commonHeaders){
 try{
  const chain=(url.searchParams.get("chain")||"BASE").toUpperCase(),page=Math.max(1,Math.min(871,Number(url.searchParams.get("page")||1))),address=(url.searchParams.get("address")||"").trim(),uid=(url.searchParams.get("uid")||"").trim();
  if(!["BASE","SOLANA","ROBINHOOD"].includes(chain))return Response.json({error:"Unsupported network."},{status:400,headers:commonHeaders});
  if(address&&uid)return Response.json({error:"Provide either address or uid, not both."},{status:400,headers:commonHeaders});
  if(address&&!/^[a-zA-Z0-9]{20,64}$/.test(address))return Response.json({error:"Invalid token address."},{status:400,headers:commonHeaders});
  if(uid&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(uid))return Response.json({error:"Invalid Virtuals project UID."},{status:400,headers:commonHeaders});
  const cacheKey=new Request(url.origin+"/__vs-cache/v7/markets?chain="+chain+"&page="+page+"&address="+encodeURIComponent(address)+"&uid="+encodeURIComponent(uid)),cache=caches.default,cached=await cache.match(cacheKey);
  if(cached){const h=new Headers(cached.headers);h.set("X-Data-Cache","HIT");return new Response(cached.body,{status:cached.status,headers:h});}
  const query=new URLSearchParams();query.set("filters[chain]",chain);if(address)query.set("filters[tokenAddress]",address);if(uid)query.set("filters[uid]",uid);query.set("pagination[pageSize]",address||uid?"1":"100");query.set("pagination[page]",String(address||uid?1:page));
  const [tokensResponse,priceInfo]=await Promise.all([
   fetch("https://api.virtuals.io/api/virtuals?"+query.toString(),{headers:{accept:"application/json"},signal:AbortSignal.timeout(15000)}),
   getVirtualUsd()
  ]);
  if(!tokensResponse.ok)return Response.json({error:"Virtuals market API returned "+tokensResponse.status+"."},{status:502,headers:commonHeaders});
  const raw=await tokensResponse.json();if(!Array.isArray(raw?.data))return Response.json({error:"Unexpected response from Virtuals market API."},{status:502,headers:commonHeaders});
  const virtualUsd=priceInfo.price,asNumber=value=>{const n=Number(value);return Number.isFinite(n)?n:0;};
  const tokens=raw.data.map((t,index)=>{
   const totalSupply=asNumber(t.totalSupply),circulatingSupply=asNumber(t.circulatingSupply),supply=circulatingSupply||totalSupply,fdvVirtual=asNumber(t.fdvInVirtual),mcapVirtual=asNumber(t.mcapInVirtual||t.fdvInVirtual),fdvUsd=fdvVirtual*virtualUsd,marketCapUsd=mcapVirtual*virtualUsd,priceVirtual=totalSupply>0&&fdvVirtual>0?fdvVirtual/totalSupply:circulatingSupply>0&&mcapVirtual>0?mcapVirtual/circulatingSupply:0,priceUsd=priceVirtual*virtualUsd;
   const image=typeof t.image?.url==="string"?(t.image.url.startsWith("http")?t.image.url:"https://api.virtuals.io"+t.image.url):"";
   const socials=t.socials||{},verifiedLinks=socials.VERIFIED_LINKS||{},userLinks=socials.USER_LINKS||{};
   const link=(...values)=>{const found=values.find(v=>typeof v==="string"&&/^https?:\/\//i.test(v.trim()));return found?String(found).trim():"";};
   return {id:String(t.uid||t.id||index),uid:String(t.uid||""),walletAddress:String(t.walletAddress||""),preToken:String(t.preToken||""),totalSupply,circulatingSupply,name:String(t.name||"Unknown agent"),symbol:String(t.symbol||"—"),rank:(page-1)*100+index+1,chain:String(t.chain||chain),status:String(t.status||"UNKNOWN"),price:priceUsd,change:asNumber(t.priceChangePercent24h),marketCap:marketCapUsd,fdv:fdvUsd,volume:asNumber(t.volume24h),liquidity:asNumber(t.liquidityUsd),holders:asNumber(t.holderCount),supply,address:String(t.tokenAddress||""),poolAddress:String(t.lpAddress||""),createdAt:String(t.createdAt||""),image,description:String(t.description||""),symbolAddress:String(t.tokenAddress||""),volumeVirtual:asNumber(t.volume24h),fdvVirtual,netVolume:asNumber(t.netVolume24h),price5m:asNumber(t.priceChangePercent5m),price1h:asNumber(t.priceChangePercent1h),price6h:asNumber(t.priceChangePercent6h),website:link(userLinks.WEBSITE,socials.WEBSITE,verifiedLinks.WEBSITE),twitter:link(verifiedLinks.TWITTER,socials.TWITTER,socials.X),telegram:link(verifiedLinks.TELEGRAM,socials.TELEGRAM),discord:link(verifiedLinks.DISCORD,socials.DISCORD),youtube:link(verifiedLinks.YOUTUBE,socials.YOUTUBE),category:String(t.category||""),role:String(t.role||""),level:asNumber(t.level),mindshare:asNumber(t.mindshare),creator:String(t.creator?.displayName||t.creator?.username||""),verified:Boolean(t.isVerified),tokenUtility:String(t.tokenUtility||""),roadmap:typeof t.roadmap==="string"?t.roadmap:t.roadmap?JSON.stringify(t.roadmap):"",additionalDetails:typeof t.additionalDetails==="string"?t.additionalDetails:t.additionalDetails?JSON.stringify(t.additionalDetails):"",agentId:String(t.acpAgentId||t.v3AcpAgentId||"")};
  });
  const pagination=raw.meta?.pagination||{},output={tokens,chain,page,total:asNumber(pagination.total),pageCount:asNumber(pagination.pageCount),virtualUsd,priceSource:priceInfo.source,updatedAt:new Date().toISOString(),source:"Virtuals Protocol API + "+priceInfo.source};
  const response=Response.json(output,{headers:{...commonHeaders,"Cache-Control":"public, max-age=20, stale-while-revalidate=20","X-Data-Cache":"MISS"}});
  ctx.waitUntil(cache.put(cacheKey,response.clone()));return response;
 }catch(error){const message=error instanceof Error?error.message:"Unknown market data error";return Response.json({error:"Could not load Virtuals ecosystem data: "+message},{status:502,headers:commonHeaders});}
}