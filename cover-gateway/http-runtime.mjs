// V114 server runtime, not deployed. Require a real bounded JPEG decoder and durable rate limiter.
export function createCoverHttpHandler({enabled=false,gateway,authenticate,rateLimit,allowedOrigin}={}){
 const max=1000000,uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
 if(typeof authenticate!=='function'||typeof rateLimit!=='function'||!gateway||typeof allowedOrigin!=='string'||!allowedOrigin.startsWith('https://'))throw Error('missing runtime dependencies');
 return async function handle(req){
  const origin=req.headers.get('origin'),cors=origin===allowedOrigin?{'Access-Control-Allow-Origin':allowedOrigin,'Vary':'Origin'}:{};
  const headers={...cors,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
  const json=(status,data)=>new Response(JSON.stringify(data),{status,headers:{...headers,'Content-Type':'application/json'}});
  if(origin&&origin!==allowedOrigin)return json(403,{reason:'origin'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'POST, GET, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type, X-Cover-Kind, X-Request-Key'}});
  if(enabled!==true)return json(503,{reason:'disabled'});
  try{
   const auth=req.headers.get('authorization')||'';
   if(!auth.startsWith('Bearer ')||auth.length>8200)return json(401,{reason:'unauthorized'});
   const token=auth.slice(7),user=await authenticate(token);
   if(!user||user.verified!==true||user.anonymous!==false||!uuid.test(user.id))return json(401,{reason:'unauthorized'});
   const url=new URL(req.url),upload=req.method==='POST'&&url.pathname.endsWith('/upload'),download=req.method==='GET'&&url.pathname.endsWith('/download');
   if(!upload&&!download)return json(404,{reason:'not-found'});
   if(await rateLimit(user.id,upload?'upload':'download')!==true)return json(429,{reason:'rate-limit'});
   if(download){
    const id=url.searchParams.get('id')||'';if(!uuid.test(id))return json(400,{reason:'invalid'});
    const result=await gateway.download(token,id);
    if(result.status==='available')return new Response(result.bytes,{headers:{...headers,'Content-Type':'image/jpeg'}});
    return json(result.reason==='not-found'?404:503,{reason:result.reason});
   }
   const kind=req.headers.get('x-cover-kind'),key=req.headers.get('x-request-key'),length=req.headers.get('content-length');
   if(req.headers.get('content-type')!=='image/jpeg'||!['event','fandom'].includes(kind)||!key||key.length>128)return json(400,{reason:'invalid'});
   if(length!==null&&(!/^\d+$/.test(length)||Number(length)>max))return json(413,{reason:'too-large'});
   const reader=req.body?.getReader();if(!reader)return json(400,{reason:'empty'});
   const chunks=[];let total=0;
   try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>max){await reader.cancel();return json(413,{reason:'too-large'});}chunks.push(value);}}finally{reader.releaseLock();}
   if(!total||(length!==null&&Number(length)!==total))return json(400,{reason:'invalid-length'});
   const bytes=new Uint8Array(total);let pos=0;for(const c of chunks){bytes.set(c,pos);pos+=c.byteLength;}
   const result=await gateway.upload(token,{kind,key,bytes});
   return json(result.status==='stored'?200:result.status==='pending'?202:result.reason==='invalid-image'?400:409,result);
  }catch{return json(503,{reason:'unavailable'});}
 };
}
// Decoder must enforce pixel limits before allocation and fully decode, not just inspect headers.
export function createJpegValidator(decodeBounded){
 if(typeof decodeBounded!=='function')throw Error('decoder required');
 return async bytes=>{
  if(!(bytes instanceof Uint8Array)||bytes.length<4||bytes.length>1000000||bytes[0]!==255||bytes[1]!==216||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)return false;
  try{const r=await decodeBounded(bytes,{maxPixels:2560000,maxWidth:1600,maxHeight:1600});
   return r?.complete===true&&Number.isSafeInteger(r.width)&&Number.isSafeInteger(r.height)&&r.width>0&&r.height>0&&r.width<=1600&&r.height<=1600;
  }catch{return false;}
 };
}
