import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createClient } from '@libsql/client/web';
import { put } from '@vercel/blob';
import { migrateToCloud } from '../backend/cloud-migration.mjs';
if(!process.env.TURSO_DATABASE_URL||!process.env.TURSO_AUTH_TOKEN)throw new Error('Configure Turso environment variables first.');
if(!process.env.BLOB_READ_WRITE_TOKEN&&!process.env.BLOB_STORE_ID)throw new Error('Configure Vercel Blob first.');
const sourceFile=path.resolve(process.env.MIGRATION_SOURCE_FILE||path.join(process.env.STORE_DATA_DIR||'data','store.sqlite'));
const client=createClient({url:process.env.TURSO_DATABASE_URL,authToken:process.env.TURSO_AUTH_TOKEN});
try{
  const result=await migrateToCloud({sourceFile,client,uploadImage:async(name,bytes,contentType)=>{
    const result=await put(`products/migrated-${randomUUID()}-${name}`,bytes,{access:'public',contentType,addRandomSuffix:false,allowOverwrite:false});return result.url;
  }});
  console.log('Migration completed:',JSON.stringify(result));
}finally{client.close();}
