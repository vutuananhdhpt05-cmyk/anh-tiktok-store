import { waitUntil, ipAddress } from '@vercel/functions';
import { createVercelRuntime } from '../backend/vercel-runtime.mjs';
import { json } from '../backend/api.mjs';

let runtime;
export default async function handler(req,res){
  try{
    runtime ||= createVercelRuntime({backgroundTask:waitUntil,clientAddress:request=>ipAddress({headers:new Headers(request.headers)})||'unknown'}).catch(error=>{runtime=null;throw error;});
    await (await runtime).handler(req,res);
  }catch{
    if(!res.headersSent)json(res,503,{error:'Cửa hàng đang được cấu hình hoặc tạm gián đoạn. Vui lòng thử lại sau.'});
    else if(!res.writableEnded)res.end();
  }
}
