// V118: bounded JPEG preflight plus injected full decoder. Not deployed.
// Accept only single-frame, 8-bit baseline/progressive JPEG covers.
export function jpegDimensions(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<4||bytes.length>1000000||bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217)return null;
 let p=2,frame=null;
 while(p<bytes.length-2){
  if(bytes[p++]!==255)return null;
  while(bytes[p]===255)p++;
  const m=bytes[p++];
  if(m===218)return frame; // decoder must validate entropy and all subsequent scans
  if(m===217||m===216||m===0||m===1||(m>=208&&m<=215))return null;
  if(p+2>bytes.length)return null;
  const n=bytes[p]*256+bytes[p+1];
  if(n<2||p+n>bytes.length-2)return null;
  if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(m)){
   if(frame||![192,194].includes(m)||n<11||bytes[p+2]!==8)return null;
   const height=bytes[p+3]*256+bytes[p+4],width=bytes[p+5]*256+bytes[p+6],components=bytes[p+7];
   if(![1,3].includes(components)||n!==8+3*components||!width||!height||width>1600||height>1600)return null;
   frame={width,height};
  }
  p+=n;
 }
 return null;
}
export function createBoundedJpegDecoder(decode){
 if(typeof decode!=='function')throw Error('full decoder required');
 return async (bytes,limits)=>{
  const frame=jpegDimensions(bytes);
  if(!frame||!limits||frame.width>limits.maxWidth||frame.height>limits.maxHeight||frame.width*frame.height>limits.maxPixels)throw Error('invalid JPEG dimensions');
  // Compatible with jpeg-js decode options. Never use tolerant decoding.
  const image=await decode(bytes,{useTArray:true,formatAsRGBA:true,tolerantDecoding:false,maxResolutionInMP:2.56,maxMemoryUsageInMB:64});
  if(image?.width!==frame.width||image?.height!==frame.height||!(image.data instanceof Uint8Array)||image.data.length!==frame.width*frame.height*4)throw Error('incomplete JPEG decode');
  return {...frame,complete:true};
 };
}
