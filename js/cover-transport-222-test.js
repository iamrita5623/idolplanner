/* V126 test-only cloud transport. Not wired into the app. */
(function(root){
'use strict';
const BASE='https://wyghdwjloncxlgynbzhv.supabase.co/functions/v1/rita-cover-test';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX=1000000;
const fail=reason=>({status:'local-only',reason});
const jpeg=b=>b instanceof Uint8Array&&b.length>=4&&b.length<=MAX&&b[0]===255&&b[1]===216&&b.at(-2)===255&&b.at(-1)===217;
function createTransport({enabled=false,fetcher=root.fetch?.bind(root),getToken,decode64=root.atob?.bind(root),getController=()=>new AbortController(),timeoutMs=15000}={}){
 async function request(path,options,consume){
  if(enabled!==true)return fail('disabled');
  let controller,timer;
  try{
   if(typeof fetcher!=='function'||typeof getToken!=='function')return fail('unavailable');
   controller=getController();
   const task=async()=>{
    const token=await getToken();
    if(typeof token!=='string'||!token||token.length>8192||/\s/.test(token))return fail('unauthorized');
    if(controller.signal.aborted)return fail('timeout');
    const response=await fetcher(BASE+path,{...options,headers:{...options.headers,Authorization:'Bearer '+token},signal:controller.signal,credentials:'omit',redirect:'error',cache:'no-store'});
    return consume(response);
   };
   return await Promise.race([task(),new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(fail('timeout'));},timeoutMs);})]);
  }catch{return fail('unavailable');}finally{clearTimeout(timer);}
 }
 async function upload({kind,key,data}={}){
  if(enabled!==true)return fail('disabled');
  if(!['event','fandom'].includes(kind)||typeof key!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(key)||typeof data!=='string'||data.length>900000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(data))return fail('invalid');
  let bytes;try{bytes=Uint8Array.from(decode64(data.slice(23)),c=>c.charCodeAt(0));}catch{return fail('invalid');}
  if(!jpeg(bytes))return fail('invalid');
  return request('/upload',{method:'POST',headers:{'Content-Type':'image/jpeg','X-Cover-Kind':kind,'X-Request-Key':key},body:bytes},async res=>{
   if(![200,202].includes(res.status))return fail('http-'+res.status);
   const value=await res.json();
   if(!UUID.test(value?.id||'')||value.status!==(res.status===200?'stored':'pending'))return fail('invalid-response');
   return {status:value.status,id:value.id};
  });
 }
 async function download(id){
  if(enabled!==true)return fail('disabled');
  if(typeof id!=='string'||!UUID.test(id))return fail('invalid');
  return request('/download?id='+id,{method:'GET',headers:{}},async res=>{
   if(res.status!==200)return fail('http-'+res.status);
   if(res.headers.get('content-type')!=='image/jpeg')return fail('invalid-response');
   const length=res.headers.get('content-length');
   if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX))return fail('invalid-response');
   const reader=res.body?.getReader();if(!reader)return fail('invalid-response');
   let total=0;const chunks=[];
   try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX){await reader.cancel();return fail('invalid-response');}chunks.push(value);}}finally{reader.releaseLock();}
   const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
   if(!jpeg(bytes)||(length!==null&&Number(length)!==total))return fail('invalid-response');
   return {status:'available',bytes};
  });
 }
 return Object.freeze({upload,download});
}
root.IdolPlannerCoverTransport=Object.freeze({createTransport});
})(typeof window!=='undefined'?window:globalThis);
