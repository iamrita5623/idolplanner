/* Test-only snapshot and cover queue preparation. No automatic networking. */
(function(root){
'use strict';
const fields=['events','fandoms','customTitle','themeColor','yearlyBudget','yearlyBudgets','expenseRules','expenseCategories','commonChecklist','favoriteVenues','recapHomeCity','recapHomePoint','activityCategories','confirmedSeries','rejectedSeries'];
const copy=v=>JSON.parse(JSON.stringify(v));
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const validSnapshot=s=>obj(s)&&s.schemaVersion===4&&fields.every(k=>Object.prototype.hasOwnProperty.call(s,k))&&['events','fandoms','expenseCategories','commonChecklist','favoriteVenues'].every(k=>Array.isArray(s[k]))&&s.events.every(v=>obj(v)&&typeof v.title==='string'&&typeof v.date==='string')&&s.fandoms.every(obj)&&['yearlyBudgets','expenseRules','activityCategories','confirmedSeries','rejectedSeries'].every(k=>obj(s[k]))&&typeof s.customTitle==='string'&&/^#[0-9a-f]{6}$/i.test(s.themeColor)&&Number.isFinite(s.yearlyBudget)&&typeof s.recapHomeCity==='string'&&(s.recapHomePoint===null||obj(s.recapHomePoint));
function snapshot(data){
 const result={schemaVersion:4};
 for(const k of fields){if(!Object.prototype.hasOwnProperty.call(data,k))throw Error('missing '+k);result[k]=copy(data[k]);}
 if(!validSnapshot(result))throw Error('invalid snapshot');
 return result;
}
const canonical=v=>JSON.stringify(v,(k,x)=>obj(x)?Object.fromEntries(Object.keys(x).sort().map(key=>[key,x[key]])):x);
function classify(local,remote,revision){
 if(!validSnapshot(local))return 'invalid-local';
 if(remote===null)return revision===null?'first-backup-confirmation':'invalid-remote';
 if(!validSnapshot(remote)||!Number.isSafeInteger(revision)||revision<1)return 'invalid-remote';
 return canonical(local)===canonical(remote)?'identical':'conflict-confirmation';
}
// Keep local JPEG bytes unchanged; never place token or photo bytes in the queue metadata.
async function planCovers({owner,data,describe,digest,previous=[]}){
 if(!uuid.test(owner||'')||!validSnapshot(data)||typeof describe!=='function'||typeof digest!=='function'||!Array.isArray(previous))throw Error('invalid plan');
 const plan=new Map();
 for(const [kind,rows] of [['event',data.events],['fandom',data.fandoms]]){
  for(const row of rows){
   if(describe(kind,row.coverUrl).kind!=='local-jpeg')continue;
   const hash=await digest(row.coverUrl);
   if(!/^[a-f0-9]{64}$/.test(hash))throw Error('invalid digest');
   const key=kind+'-'+hash;
   if(plan.has(key))continue;
   const old=previous.find(x=>x?.owner===owner&&x.key===key&&x.kind===kind&&x.hash===hash&&['pending','stored','queued'].includes(x.status));
   plan.set(key,{owner,key,kind,hash,status:old?.status==='stored'&&uuid.test(old.id||'')?'stored':old?.status==='pending'?'pending':'queued',id:uuid.test(old?.id||'')?old.id:null});
  }
 }
 return [...plan.values()];
}
root.IdolPlannerSyncPlan=Object.freeze({fields:Object.freeze(fields),snapshot,validSnapshot,classify,planCovers});
})(typeof window!=='undefined'?window:globalThis);
