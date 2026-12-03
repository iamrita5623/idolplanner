// Cloudflare Worker: multi-source activity search for 222-test.html only.
// Configure TICKETMASTER_API_KEY as a Worker secret. Never commit a real key.
const ORIGIN='https://iamrita5623.github.io';
const json=(value,status=200,extra={})=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json; charset=utf-8','access-control-allow-origin':ORIGIN,'vary':'Origin','cache-control':'no-store',...extra}});

// Only merge exact normalized title/date/time/venue matches with complete fields.
const norm=v=>String(v??'').normalize('NFKC').toLowerCase().replace(/臺/g,'台').replace(/\s+/g,'').trim();
const safeUrl=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}};
const deduplicate=rows=>{const out=[],seen=new Map();for(const r of rows){const parts=[r.title,r.date,r.startTime,r.venue?.name,r.countryCode].map(norm);const key=parts.every(Boolean)?JSON.stringify(parts):null;if(key&&seen.has(key)){const old=seen.get(key);old.sources.push(r.source);continue;}const item={...r,sources:[r.source]};out.push(item);if(key)seen.set(key,item);}return out;};
const cultureRows=(data,q,category)=>{
 if(!Array.isArray(data))throw Error('invalid_culture_response');
 const terms=norm(q);const rows=[];
 for(const e of data){if(!e||!String(e.title||'').trim()||!norm([e.title,e.showUnit].filter(Boolean).join(' ')).includes(terms))continue;
 for(const [i,show] of (Array.isArray(e.showInfo)?e.showInfo:[]).entries()){
 if(!show)continue;const m=String(show.time||'').match(/^(\d{4})[\/-](\d{2})[\/-](\d{2})(?:\s+([01]\d|2[0-3]):([0-5]\d))?/);if(!m)continue;
 const date=m[1]+'-'+m[2]+'-'+m[3];const d=new Date(date+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==date)continue;
 rows.push({id:'moc:'+category+':'+String(e.UID||e.title)+':'+i,title:String(e.title).trim(),date,startTime:m[4]?m[4]+':'+m[5]:null,timezone:'Asia/Taipei',countryCode:'TW',city:null,venue:{name:String(show.locationName||show.location||'').trim()||null,address:show.location||null,lat:null,lng:null},artists:[],poster:null,source:{provider:'文化部開放資料',url:safeUrl(e.sourceWebPromote)||safeUrl(e.webSales)||'https://data.gov.tw/dataset/'+(category===17?'6013':'6017')},verification:'aggregated'});
 }}return rows;
};
async function cultureSearch(category,q){
 const u='https://cloud.culture.tw/frontsite/trans/SearchShowAction.do?method=doFindTypeJ&category='+category;
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),8000);
 try{const response=await fetch(u,{signal:controller.signal,cf:{cacheEverything:true,cacheTtl:1800}});if(!response.ok)throw Error('culture_unavailable');return cultureRows(await response.json(),q,category);}finally{clearTimeout(timer);}
}
async function ticketSearch(q,country,limit,env,year){
  const endpoint=new URL('https://app.ticketmaster.com/discovery/v2/events.json');
  endpoint.searchParams.set('apikey',env.TICKETMASTER_API_KEY);
  endpoint.searchParams.set('keyword',q);
  endpoint.searchParams.set('size',String(limit));
  endpoint.searchParams.set('sort','date,desc');
  if(country!=='global')endpoint.searchParams.set('countryCode',country);
  if(year){endpoint.searchParams.set('localStartEndDateTime',year+'-01-01T00:00:00,'+year+'-12-31T23:59:59');}
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),8000);
  try{
   const response=await fetch(endpoint.toString(),{headers:{accept:'application/json'},signal:controller.signal});
   if(response.status===429)throw Object.assign(Error('provider_rate_limited'),{status:429});
   if(!response.ok)throw Error('provider_error');
   const data=await response.json();
   if(!data||typeof data!=='object'||!data.page)throw Error('invalid_ticketmaster_response');
   const events=Array.isArray(data._embedded?.events)?data._embedded.events:[];
   const results=events.map(e=>{
    const v=e._embedded?.venues?.[0]||{};
    const artists=(e._embedded?.attractions||[]).map(a=>({name:a.name})).filter(a=>a.name);
    const image=(e.images||[]).find(i=>i.ratio==='3_2')||e.images?.[0];
    return {id:'ticketmaster:'+e.id,title:e.name||'',date:e.dates?.start?.localDate||null,startTime:e.dates?.start?.localTime?.slice(0,5)||null,timezone:e.dates?.timezone||v.timezone||null,countryCode:v.country?.countryCode||null,city:v.city?.name||null,venue:{name:v.name||null,address:v.address?.line1||null,lat:v.location?.latitude?Number(v.location.latitude):null,lng:v.location?.longitude?Number(v.location.longitude):null},artists,poster:image?{url:image.url,usageAllowed:false}:null,source:{provider:'Ticketmaster',url:e.url||null},verification:'aggregated'};
   });
   return results;
  }finally{clearTimeout(timeout);}
}

export default {
 async fetch(request,env,ctx){
  const u=new URL(request.url);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{'access-control-allow-origin':ORIGIN,'access-control-allow-methods':'GET, OPTIONS','access-control-allow-headers':'Content-Type','access-control-max-age':'3600'}});
  if(request.method!=='GET')return json({error:'method_not_allowed'},405);
  if(u.pathname==='/api/health')return json({ok:true,provider:'multi',configured:!!env.SEARCH_LIMITER, ticketmasterConfigured:!!env.TICKETMASTER_API_KEY});
  if(u.pathname!=='/api/events/search')return json({error:'not_found'},404);
  const q=(u.searchParams.get('q')||'').trim();
  if(q.length>100)return json({error:'query_too_long'},400);
  if(request.headers.get('Origin')!==ORIGIN)return json({error:'origin_not_allowed'},403);
  const country=u.searchParams.get('country')||'global';
  const year=u.searchParams.get('year')||'';
  if(year&&(!/^\d{4}$/.test(year)||Number(year)<1900||Number(year)>new Date().getUTCFullYear()+5))return json({error:'invalid_year'},400);
  const limit=Math.min(20,Math.max(1,Math.floor(Number(u.searchParams.get('limit'))||20)));
  if(q.length<2)return json({error:'query_too_short'},400);
  if(!['global','KR','JP','TW'].includes(country))return json({error:'invalid_country'},400);
  if(!env.SEARCH_LIMITER)return json({error:'rate_limit_not_configured'},503);
  try{const result=await env.SEARCH_LIMITER.limit({key:request.headers.get('CF-Connecting-IP')||'unknown'});if(!result.success)return json({error:'rate_limited'},429,{'retry-after':'60'});}catch{return json({error:'rate_limit_unavailable'},503);}
  const sources=[];
  if(country==='TW'||country==='global')for(const category of [17,1])sources.push({name:'文化部 '+category,run:()=>cultureSearch(category,q)});
  if(env.TICKETMASTER_API_KEY)sources.push({name:'Ticketmaster',run:()=>ticketSearch(q,country,limit,env,year)});
  if(!sources.length)return json({error:'api_key_not_configured'},503);
  const settled=await Promise.allSettled(sources.map(x=>x.run()));
  const warnings=settled.flatMap((r,i)=>r.status==='rejected'?[sources[i].name]:[]);
  if(!env.TICKETMASTER_API_KEY)warnings.push('Ticketmaster 尚未設定');
  if(settled.every(r=>r.status==='rejected'))return json({error:'sources_unavailable'},settled.some(r=>r.reason?.status===429)?429:502);
  const results=deduplicate(settled.flatMap(r=>r.status==='fulfilled'?r.value:[]).filter(r=>r&&typeof r.title==='string'&&r.title.trim()&&(!year||String(r.date||'').slice(0,4)===year))).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))).slice(0,limit);
  return json({query:{q,country,year:year||null},results,nextCursor:null,warnings,provider:'multi'});

 }
};
