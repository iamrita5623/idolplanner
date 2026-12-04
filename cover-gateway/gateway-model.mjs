// V106 reference orchestration. No network, credentials, HTTP route, or production adapter.
// Dependencies MUST be server-side: verified identity, bounded JPEG decoder, SHA-256,
// durable transactional ledger and immutable private object storage.
export function createCoverGateway({enabled=false,authenticate,validateJpeg,digest,newId,ledger,storage}){
 const fail=reason=>({status:'local-only',reason});
 const pending=id=>({status:'pending',id});
 const ownerFor=async token=>{try{const u=await authenticate(token);return u?.verified===true&&u.anonymous!==true?u.id:null;}catch{return null;}};
 const evidence=async row=>{
  const object=await storage.read(row.path);
  if(!(object instanceof Uint8Array)||object.byteLength!==row.bytes||await digest(object)!==row.digest)return null;
  return {object,proof:{verified:true,actualBytes:row.bytes,digest:row.digest}};
 };
 async function reconcile(owner,row){
  try{const current=await ledger.lookup(owner,row.id);if(!current.ok)return pending(row.id);
   if(!['uploading','uncertain','stored'].includes(current.state))return pending(row.id);
   const verified=await evidence(current);if(!verified)return pending(row.id);
   const result=await ledger.transition(owner,row.id,'confirm',verified.proof);
   return result.ok&&result.state==='stored'?{status:'stored',id:row.id}:pending(row.id);
  }catch{return pending(row.id);}
 }
 async function upload(token,{kind,key,bytes}={}){
  if(enabled!==true)return fail('disabled');
  const owner=await ownerFor(token);if(!owner)return fail('unauthorized');
  if(!['event','fandom'].includes(kind)||typeof key!=='string'||!key||key.length>128||!(bytes instanceof Uint8Array)||bytes.byteLength===0||bytes.byteLength>1000000)return fail('invalid');
  const body=bytes.slice();let row;
  try{
   if(await validateJpeg(body)!==true)return fail('invalid-image');
   row=await ledger.reserve(owner,{kind,key,id:newId(),bytes:body.byteLength,digest:await digest(body)});
   if(!row.ok)return fail(row.reason);
   if(row.state==='released')return fail('released-use-new-key');
   if(row.state!=='reserved')return reconcile(owner,row);
   const claim=await ledger.transition(owner,row.id,'begin');
   if(!claim.ok)return reconcile(owner,row);
   try{await storage.putImmutable(claim.path,body);}catch{try{await ledger.transition(owner,row.id,'uncertain');}catch{}}
   return reconcile(owner,row);
  }catch{return row?.ok?pending(row.id):fail('unavailable');}
 }
 async function download(token,id){
  if(enabled!==true)return fail('disabled');
  const owner=await ownerFor(token);if(!owner)return fail('unauthorized');
  try{const row=await ledger.lookup(owner,id);if(!row.ok||row.state!=='stored')return fail('not-found');
   const verified=await evidence(row);return verified?{status:'available',bytes:verified.object.slice()}:fail('unavailable');
  }catch{return fail('unavailable');}
 }
 return Object.freeze({upload,download});
}
