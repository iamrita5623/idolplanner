// V105: pure reference model, NOT a persistent or deployed quota service.
// A production adapter must serialize every mutation in a database transaction.
export function createQuotaLedger({limitBytes,headroomBytes,enabled=false,usageKnown=false,baselineBytes=0,maxPendingPerOwner=3}={}){
 const safe=n=>Number.isSafeInteger(n)&&n>=0;
 const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
 const records=new Map(),requests=new Map();
 const configured=[limitBytes,headroomBytes,baselineBytes,maxPendingPerOwner].every(safe)&&limitBytes>0&&maxPendingPerOwner>0;
 let reserved=0,stored=0;
 const deny=reason=>({ok:false,reason});
 const copy=r=>({ok:true,id:r.id,path:r.path,state:r.state,bytes:r.bytes});
 // owner must come from verified server auth, never request JSON.
 function reserve(owner,{id,key,digest,bytes,kind}={}){
  if(!uuid(owner)||!uuid(id)||typeof key!=='string'||!key||key.length>128||typeof digest!=='string'||!/^[0-9a-f]{64}$/.test(digest)||!safe(bytes)||bytes===0||bytes>1000000||!['event','fandom'].includes(kind))return deny('invalid');
  const request=owner+':'+key,previous=requests.get(request);
  if(previous){const r=records.get(previous);return r.digest===digest&&r.bytes===bytes&&r.kind===kind?copy(r):deny('idempotency-conflict');}
  if(!configured||enabled!==true||usageKnown!==true)return deny('unavailable');
  if(records.has(id))return deny('id-conflict');
  if([...records.values()].filter(r=>r.owner===owner&&['reserved','uploading','uncertain'].includes(r.state)).length>=maxPendingPerOwner)return deny('pending-limit');
  const available=limitBytes-headroomBytes-baselineBytes-stored-reserved;
  if(bytes>available)return deny('quota-full');
  const r={owner,id,key,digest,kind,bytes,path:owner+'/'+id+'.jpg',state:'reserved'};
  records.set(id,r);requests.set(request,id);reserved+=bytes;return copy(r);
 }
 function transition(owner,id,action,evidence={}){
  const r=records.get(id);if(!r||r.owner!==owner)return deny('not-found');
  if(action==='begin'&&r.state==='reserved'){r.state='uploading';return copy(r);}
  if(action==='uncertain'&&r.state==='uploading'){r.state='uncertain';return copy(r);}
  if(action==='confirm'&&['uploading','uncertain'].includes(r.state)){
   if(evidence.verified!==true||evidence.actualBytes!==r.bytes||evidence.digest!==r.digest)return deny('verification-required');
   reserved-=r.bytes;stored+=r.bytes;r.state='stored';return copy(r);
  }
  if(action==='confirm'&&r.state==='stored'&&evidence.verified===true&&evidence.actualBytes===r.bytes&&evidence.digest===r.digest)return copy(r);
  if(action==='release'&&r.state==='reserved'){reserved-=r.bytes;r.state='released';return copy(r);}
  // Evidence is trusted server reconciliation, not a client boolean or expiry.
  if(action==='release'&&['uploading','uncertain'].includes(r.state)&&evidence.verifiedMissing===true&&evidence.noOutstandingWrite===true){reserved-=r.bytes;r.state='released';return copy(r);}
  return deny('invalid-transition');
 }
 const lookup=(owner,id)=>{const row=records.get(id);return row&&row.owner===owner?{...copy(row),digest:row.digest}:deny('not-found');};
 return Object.freeze({reserve,transition,lookup,usage:()=>({reservedBytes:reserved,storedBytes:stored,baselineBytes})});
}
