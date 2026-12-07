// V113 server-only adapters; no credentials, deployment or activation.
const REF='wyghdwjloncxlgynbzhv', BUCKET='rita-test-covers';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const pathOK=p=>typeof p==='string'&&p.endsWith('.jpg')&&p.split('/').length===2&&uuid(p.split('/')[0])&&uuid(p.split('/')[1].slice(0,-4));
export function createSupabaseCoverAdapters({projectUrl,authClient,storageClient,query}){
 if(projectUrl!=='https://'+REF+'.supabase.co'||typeof query!=='function')throw Error('test project required');
 // Clients must be constructed server-side against the exact project URL.
 const bucket=storageClient.storage.from(BUCKET);
 const call=async(sql,args)=>{const result=await query(sql,args);const row=result?.rows?.[0]?.result;if(!row||typeof row.ok!=='boolean')throw Error('invalid ledger response');return row;};
 return Object.freeze({
 authenticate:async token=>{
  if(typeof token!=='string'||!token||token.length>8192)return null;
  const {data,error}=await authClient.auth.getUser(token);
  const u=data?.user;
  return !error&&uuid(u?.id)&&u.is_anonymous===false?{id:u.id,verified:true,anonymous:false}:null;
 },
 // Owner is verified by HTTP runtime. Deny on malformed response or DB failure.
 rateLimit:async (owner,action)=>{
  if(!uuid(owner)||!['upload','download'].includes(action))return false;
  try{const result=await query('select rita_cover_test_private.take_rate($1::uuid,$2::text) as allowed',[owner,action]);return result?.rows?.[0]?.allowed===true;}catch{return false;}
 },
 ledger:{
  reserve:(owner,r)=>call('select rita_cover_test_private.reserve_cover($1::uuid,$2::uuid,$3::text,$4::text,$5::text,$6::integer) as result',[owner,r.id,r.key,r.digest,r.kind,r.bytes]),
  lookup:(owner,id)=>call('select rita_cover_test_private.lookup_cover($1::uuid,$2::uuid) as result',[owner,id]),
  transition:(owner,id,action,e={})=>call('select rita_cover_test_private.transition_cover($1::uuid,$2::uuid,$3::text,$4::boolean,$5::integer,$6::text,$7::boolean,$8::boolean) as result',[owner,id,action,e.verified===true,e.actualBytes??null,e.digest??null,e.verifiedMissing===true,e.noOutstandingWrite===true])
 },
 storage:{
  async putImmutable(path,bytes){
   if(!pathOK(path)||!(bytes instanceof Uint8Array)||bytes.length<1||bytes.length>1000000)throw Error('invalid object');
   const {error}=await bucket.upload(path,bytes.slice(),{contentType:'image/jpeg',upsert:false,cacheControl:'0'});
   if(error)throw Error('storage write failed');
  },
  async read(path){
   if(!pathOK(path))throw Error('invalid path');
   const {data,error}=await bucket.download(path);
   if(error||!data||!Number.isSafeInteger(data.size)||data.size<1||data.size>1000000)throw Error('storage read failed');
   const bytes=new Uint8Array(await data.arrayBuffer());
   if(bytes.length!==data.size)throw Error('storage size mismatch');
   return bytes;
  }
 }
 });
}
