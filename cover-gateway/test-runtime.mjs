// V119 composition root. No secrets, network calls at import, or deployment.
import {createCoverGateway} from './gateway-model.mjs';
import {createSupabaseCoverAdapters} from './supabase-adapters.mjs';
import {createCoverHttpHandler,createJpegValidator} from './http-runtime.mjs';
import {createBoundedJpegDecoder} from './jpeg-decoder.mjs';

export function createTestCoverRuntime({enabled=false,projectUrl,authClient,storageClient,query,decode,cryptoProvider,allowedOrigin}={}){
 if(allowedOrigin!=='https://iamrita5623.github.io')throw Error('test origin required');
 if(typeof cryptoProvider?.subtle?.digest!=='function'||typeof cryptoProvider?.randomUUID!=='function')throw Error('crypto required');
 const adapters=createSupabaseCoverAdapters({projectUrl,authClient,storageClient,query});
 const validateJpeg=createJpegValidator(createBoundedJpegDecoder(decode));
 const digest=async bytes=>Array.from(new Uint8Array(await cryptoProvider.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
 const gateway=createCoverGateway({...adapters,enabled:enabled===true,validateJpeg,digest,newId:()=>cryptoProvider.randomUUID()});
 return createCoverHttpHandler({enabled:enabled===true,gateway,authenticate:adapters.authenticate,rateLimit:adapters.rateLimit,allowedOrigin});
}
