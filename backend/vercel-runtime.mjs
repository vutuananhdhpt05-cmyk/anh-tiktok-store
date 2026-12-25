import { timingSafeEqual } from 'node:crypto';
import { openCloudStore } from './cloud-store.mjs';
import { createAPI, json } from './api.mjs';
import { createMailer } from './mail.mjs';

export function vercelOrigin(env) {
  const hostname=env.VERCEL_ENV==='preview'?env.VERCEL_URL:env.VERCEL_PROJECT_PRODUCTION_URL;
  const origin=(env.VERCEL_ENV==='preview' && hostname)?`https://${hostname}`:env.APP_ORIGIN||(hostname?`https://${hostname}`:'');
  let url;try{url=new URL(origin);}catch{throw new Error('Configure a public HTTPS origin.');}
  if(url.protocol!=='https:' || url.origin!==origin || url.username || url.password)throw new Error('Invalid public origin.');
  return origin;
}
export async function createVercelRuntime({env=process.env,store:providedStore,saveUpload,send,backgroundTask=()=>{},clientAddress=req=>req.socket?.remoteAddress||'unknown'}={}) {
  const origin=vercelOrigin(env);
  if(!providedStore && (!env.TURSO_DATABASE_URL || !env.TURSO_AUTH_TOKEN))throw new Error('Turso is not configured.');
  if(!saveUpload && !env.BLOB_READ_WRITE_TOKEN && !env.BLOB_STORE_ID)throw new Error('Blob storage is not configured.');
  if(!providedStore && !/^(libsql|https):\/\//.test(env.TURSO_DATABASE_URL))throw new Error('Cloud database URL must use libsql or HTTPS.');
  const store=providedStore||await openCloudStore({url:env.TURSO_DATABASE_URL,authToken:env.TURSO_AUTH_TOKEN});
  if(!await store.admin()){store.close();throw new Error('Initialize the owner account before publishing.');}
  const demoMode=env.STORE_DEMO_MODE==='true';
  const mail=createMailer(store.db,{origin,env:demoMode?{}:env,send:demoMode?undefined:send,background:false,batchSize:3});
  const upload=saveUpload|| (async(name,bytes,contentType)=>{
    const {put}=await import('@vercel/blob');
    const result=await put(`products/${name}`,bytes,{access:'public',contentType,addRandomSuffix:false,allowOverwrite:false,...(env.BLOB_READ_WRITE_TOKEN?{token:env.BLOB_READ_WRITE_TOKEN}:{})});
    return result.url;
  });
  const bankTransfer=!demoMode&&env.BANK_NAME&&env.BANK_ACCOUNT&&env.BANK_HOLDER?{bank:env.BANK_NAME,account:env.BANK_ACCOUNT,holder:env.BANK_HOLDER}:null;
  const api=createAPI(store,{publicOrigin:origin,secureCookie:true,production:true,mail,bankTransfer,saveUpload:upload,maxUploadBytes:3*1024*1024,clientAddress,demoMode});
  return{
    store,mail,
    async handler(req,res){
      res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');res.setHeader('X-Frame-Options','DENY');
      const url=new URL(req.url,origin);
      const route=url.searchParams.get('__path');
      const pathname=route!==null?`/api/${route}`:url.pathname;
      if(req.headers.host!==new URL(origin).host){json(res,403,{error:'Host không được phép.'});return;}
      if(!/^\/api\/[a-zA-Z0-9_./-]+$/.test(pathname)||pathname.includes('..')){json(res,404,{error:'Không tìm thấy API.'});return;}
      url.searchParams.delete('__path');req.url=pathname+url.search;
      if(pathname==='/api/health' && req.method==='GET'){
        await store.revision();json(res,200,{ok:true});return;
      }
      if(pathname==='/api/mail-worker'){
        const expected=Buffer.from(`Bearer ${env.CRON_SECRET||''}`),actual=Buffer.from(req.headers.authorization||'');
        if(req.method!=='GET'||!env.CRON_SECRET||actual.length!==expected.length||!timingSafeEqual(actual,expected)){json(res,401,{error:'Không được phép.'});return;}
        await mail.flush();json(res,200,{ok:true});return;
      }
      await api(req,res,pathname);
      if(mail.configured)backgroundTask(mail.flush().catch(()=>{console.error('Email queue processing failed; pending messages will be retried.');}));
    },
    async close(){await mail.close();store.close();},
  };
}
