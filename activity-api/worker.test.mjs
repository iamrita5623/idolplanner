import worker from './worker.js';

async function runSuite(worker,makeRequest,makeResponse,setFetch){
 const origin='https://iamrita5623.github.io';
 const env={SEARCH_LIMITER:{limit:async()=>({success:true})}};
 const rows=[{UID:'demo',title:'Demo Concert',showInfo:[{time:'2025/01/02 18:00:00',locationName:'Arena'},{time:'2025/01/03 18:00:00',locationName:'Arena'},{time:'2025/02/30 18:00:00',locationName:'Arena'},{time:'2026/01/02 18:00:00',locationName:'Arena'}]}];
 let calls=0,mode='ok';
 setFetch(async u=>{calls++;if(String(u).includes('ticketmaster'))return makeResponse({page:{totalElements:1},_embedded:{events:[{id:'tm1',name:'Demo Concert',dates:{start:{localDate:'2025-01-02',localTime:'18:00:00'}},_embedded:{venues:[{name:'Arena',country:{countryCode:'JP'}}]}}]}},mode==='quota'?429:200);return makeResponse(rows,mode==='fail'||(mode==='partial'&&String(u).endsWith('=17'))?503:200);});
 const ask=async(path,options={})=>{const r=await worker.fetch(makeRequest('https://test.invalid'+path,options.origin??origin,options.method||'GET'),options.env??env,{});return {status:r.status,data:r.status===204?null:await r.json()};};
 const checks=[];
 const check=(name,ok)=>{if(!ok)throw Error(name);checks.push(name);};
 let r=await ask('/api/health');check('health',r.status===200&&r.data.configured&&!r.data.ticketmasterConfigured);
 r=await ask('/api/events/search?q=a');check('short query',r.status===400);
 r=await ask('/api/events/search?q=Demo&year=abcd');check('invalid year',r.status===400);
 r=await ask('/api/events/search?q=Demo&country=XX');check('invalid country',r.status===400);
 r=await ask('/api/events/search?q=Demo',{origin:'https://other.invalid'});check('origin guard',r.status===403);
 r=await ask('/api/events/search?q=Demo',{env:{}});check('missing limiter',r.status===503);
 r=await ask('/api/events/search?q=Demo',{env:{SEARCH_LIMITER:{limit:async()=>({success:false})}}});check('rate limit',r.status===429&&calls===0);
 r=await ask('/api/events/search?q=Demo&country=TW&year=2025');check('year and session validation',r.status===200&&r.data.results.length===2&&r.data.results.every(x=>x.date.startsWith('2025')&&x.sources.length===2));
 r=await ask('/api/events/search?q=Demo&country=TW&limit=1');check('limit and descending date',r.data.results.length===1&&r.data.results[0].date==='2026-01-02');
 r=await ask('/api/events/search?q=unknown&country=TW');check('empty result',r.status===200&&r.data.results.length===0);
 mode='partial';r=await ask('/api/events/search?q=Demo&country=TW');check('partial provider failure',r.status===200&&r.data.results.length===3&&r.data.warnings.includes('文化部 17'));
 mode='fail';r=await ask('/api/events/search?q=Demo&country=TW');check('all providers fail',r.status===502);
 mode='ok';r=await ask('/api/events/search?q=Demo&country=global&year=2025',{env:{...env,TICKETMASTER_API_KEY:'fake-test-only'}});check('cross-country distinct',r.status===200&&r.data.results.length===3&&r.data.results.some(x=>x.countryCode==='JP'));
 mode='quota';r=await ask('/api/events/search?q=Demo&country=JP',{env:{...env,TICKETMASTER_API_KEY:'fake-test-only'}});check('provider quota',r.status===429);
 r=await ask('/api/events/search?q=Demo&country=JP');check('optional key missing',r.status===503);
 return checks;
}

const originalFetch=globalThis.fetch;
try{const checks=await runSuite(worker,(url,origin,method)=>new Request(url,{method,headers:{Origin:origin}}),(data,status)=>new Response(JSON.stringify(data),{status}),fn=>{globalThis.fetch=fn});console.log(checks.join('\n'));console.log(checks.length+' checks passed');}finally{globalThis.fetch=originalFetch;}
