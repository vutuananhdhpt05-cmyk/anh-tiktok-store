import { openCloudStore } from '../backend/cloud-store.mjs';
import { hashPassword } from '../backend/api.mjs';
import { validateCredentials } from '../backend/validation.mjs';

if(!process.env.TURSO_DATABASE_URL || !process.env.TURSO_AUTH_TOKEN)throw new Error('Configure TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in the environment.');
const store=await openCloudStore({url:process.env.TURSO_DATABASE_URL,authToken:process.env.TURSO_AUTH_TOKEN,initialize:true});
try{
  if(await store.admin())console.log('Cloud schema is ready; the existing administrator was preserved.');
  else{
    const values=validateCredentials({name:process.env.ADMIN_NAME,email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD},true);
    const passwordHash=await hashPassword(values.password);
    await store.db.transaction(async()=>{if(!await store.admin())await store.createAdmin({...values,passwordHash});});
    console.log('Cloud database and administrator initialized. Remove ADMIN_PASSWORD from the environment.');
  }
}finally{delete process.env.ADMIN_PASSWORD;store.close();}
