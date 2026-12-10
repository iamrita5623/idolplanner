/* Production cover helper: local image conversion only. No network or credentials. */
(function(root){
'use strict';
const MAX_DATA_LENGTH=900000, MAX_FILE_BYTES=20*1024*1024, MAX_PIXELS=80000000, MAX_EDGE=1600;
const allowedKinds=new Set(['event','fandom']);
const jpegData=value=>typeof value==='string'&&value.length<=MAX_DATA_LENGTH&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(value)&&value.slice(23).length%4===0;
const isHeifFile=file=>/\.(heic|heif|hif)$/i.test(file?.name||'')||/^image\/(heic|heif)(-sequence)?$/i.test(file?.type||'');
const validateFile=file=>{if(!file||!Number.isFinite(file.size)||file.size<=0)return '圖片檔案沒有內容，原圖片保留。';if(file.type&&!file.type.startsWith('image/')&&!(isHeifFile(file)&&file.type==='application/octet-stream'))return '請選擇圖片檔案，原圖片保留。';if(file.size>MAX_FILE_BYTES)return '圖片超過 20 MB，請先縮小後再試。原圖片保留。';return '';};
// Some iPhone exports supply no MIME type or application/octet-stream. Retag only
// for native decoding; the decoded pixels still must pass encodeCover checks.
const nativeDecodeFile=file=>isHeifFile(file)&&(!file.type||file.type==='application/octet-stream')?file.slice(0,file.size,/\.(heif|hif)$/i.test(file.name||'')?'image/heif':'image/heic'):file;
const decodeErrorMessage=file=>isHeifFile(file)?'目前瀏覽器無法讀取這張 iPhone 照片，原圖片保留。可先改用 Safari 再試。':'圖片處理失敗，請重新選取照片後重試。原圖片保留。';
const encodeCover=(img,makeCanvas)=>{
 const w=img.naturalWidth,h=img.naturalHeight;
 if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0||w*h>MAX_PIXELS)throw Error('圖片尺寸過大或無效');
 const ratio=Math.min(1,MAX_EDGE/Math.max(w,h));
 const canvas=makeCanvas();const ctx=canvas.getContext('2d');if(!ctx)throw Error('無法處理圖片');
 const draw=(width,height)=>{canvas.width=width;canvas.height=height;ctx.fillStyle='#ffffff';ctx.fillRect(0,0,width,height);ctx.drawImage(img,0,0,width,height);};
 draw(Math.max(1,Math.round(w*ratio)),Math.max(1,Math.round(h*ratio)));
 let data=canvas.toDataURL('image/jpeg',0.85);
 for(let q=0.75;data.length>MAX_DATA_LENGTH&&q>=0.35;q-=0.1)data=canvas.toDataURL('image/jpeg',q);
 while(data.length>MAX_DATA_LENGTH&&Math.max(canvas.width,canvas.height)>320){draw(Math.max(1,Math.round(canvas.width*0.75)),Math.max(1,Math.round(canvas.height*0.75)));data=canvas.toDataURL('image/jpeg',0.65);}
 if(!jpegData(data))throw Error('圖片壓縮失敗');return data;
};
const summarizeCovers=(events,fandoms)=>{const result={localCount:0,localBytes:0,externalCount:0,otherCount:0};for(const row of [...(Array.isArray(events)?events:[]),...(Array.isArray(fandoms)?fandoms:[])]){const value=row?.coverUrl;if(typeof value!=='string'||!value)continue;const match=value.match(/^data:image\/[^;,]+;base64,([A-Za-z0-9+/]*={0,2})$/i);if(match){const raw=match[1];result.localCount++;result.localBytes+=Math.max(0,Math.floor(raw.length*3/4)-(raw.endsWith('==')?2:raw.endsWith('=')?1:0));}else if(/^https?:\/\//i.test(value))result.externalCount++;else result.otherCount++;}return result;};
root.IdolPlannerCoverMedia=Object.freeze({validateFile,isHeifFile,nativeDecodeFile,decodeErrorMessage,encodeCover,summarizeCovers});
})(typeof window!=='undefined'?window:globalThis);
