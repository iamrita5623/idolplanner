import { searchTaiwan } from "./taiwan.mjs";
const origin="https://iamrita5623.github.io";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"GET, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin"};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
let cache=null, pending=null, attempted=0;
async function load(){
 if(cache&&Date.now()-cache.at<600000)return cache;
 if(pending)return pending;
 if(Date.now()-attempted<30000)return cache;
 attempted=Date.now();
 pending=(async()=>{
 const results=await Promise.allSettled([1,17].map(async category=>{
 const r=await fetch("https://cloud.culture.tw/frontsite/trans/SearchShowAction.do?method=doFindTypeJ&category="+category,{signal:AbortSignal.timeout(8000),redirect:"error"});
 if(!r.ok)throw Error("upstream");
 const raw=await r.text();if(raw.length>12000000)throw Error("size");
 const items=JSON.parse(raw);if(!Array.isArray(items))throw Error("format");
 return {category,items};
 }));
 const feeds=results.flatMap(x=>x.status==="fulfilled"?[x.value]:[]);
 const warnings=results.flatMap((x,i)=>x.status==="rejected"?["文化部 "+[1,17][i]]:[]);
 if(feeds.length)cache={at:Date.now(),feeds,warnings};
 return feeds.length?cache:null;
 })();
 try{return await pending;}finally{pending=null;}
}
Deno.serve(async req=>{
 if(req.headers.get("origin")&&req.headers.get("origin")!==origin)return reply({error:"origin"},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="GET")return reply({error:"method"},405);
 const u=new URL(req.url),q=(u.searchParams.get("q")||"").trim(),year=u.searchParams.get("year")||"",country=u.searchParams.get("country")||"TW";
 if(q.length<2||q.length>100||(year&&(!/^\d{4}$/.test(year)||+year<1900||+year>new Date().getFullYear()+5)))return reply({error:"invalid query"},400);
 if(country!=="TW"&&country!=="global")return reply({error:"region unavailable"},503);
 const data=await load();if(!data)return reply({error:"source unavailable"},503);
 return reply({results:searchTaiwan(data.feeds,q,year,20),warnings:[...data.warnings,...(country==="global"?["目前僅搜尋台灣資料"]:[])]});
});