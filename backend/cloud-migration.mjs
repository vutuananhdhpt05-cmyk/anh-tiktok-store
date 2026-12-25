import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { cloudSchema } from './cloud-store.mjs';

const tables={
  admins:['id','name','email','password_hash','created_at'],
  customers:['id','name','email','password_hash','created_at'],
  products:['id','body','version','updated_at'],
  metadata:['key','value'],
  orders:['id','owner','request_key','request_body','body','created_at'],
  customer_profiles:['id','body'],
};
function transform(value,images){
  if(typeof value==='string')return images.get(value.replace(/^\//,''))||value;
  if(Array.isArray(value))return value.map(item=>transform(item,images));
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,transform(item,images)]));
  return value;
}
function referencedImages(value,result){
  if(typeof value==='string' && /^\/?uploads\/[a-z0-9-]+\.(jpg|png|webp)$/.test(value))result.add(value.replace(/^\//,''));
  else if(Array.isArray(value))for(const item of value)referencedImages(item,result);
  else if(value&&typeof value==='object')for(const item of Object.values(value))referencedImages(item,result);
}
async function assertEmpty(client){
  for(const table of Object.keys(tables))if(Number((await client.execute(`SELECT COUNT(*) n FROM ${table}`)).rows[0].n)>0)throw new Error('Destination is not empty. Existing cloud data will not be overwritten.');
}
export async function migrateToCloud({sourceFile,client,uploadImage}){
  const db=new DatabaseSync(sourceFile,{readOnly:true});
  const snapshot={};
  try{
    db.exec('BEGIN');
    for(const[table,columns]of Object.entries(tables)){
      const exists=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table);
      snapshot[table]=exists?db.prepare(`SELECT ${columns.join(',')} FROM ${table} ORDER BY rowid`).all():[];
    }
    db.exec('COMMIT');
  }finally{db.close();}
  if(snapshot.admins.length!==1 || !snapshot.metadata.some(row=>row.key==='seeded'))throw new Error('Source must be an initialized store with an owner account.');
  await client.executeMultiple(cloudSchema);
  await assertEmpty(client);
  const images=new Map(),references=new Set();
  for(const table of ['products','orders'])for(const row of snapshot[table])referencedImages(JSON.parse(row.body),references);
  for(const reference of references){
    const filename=path.resolve(path.dirname(sourceFile),reference);
    const bytes=await readFile(filename);
    const url=await uploadImage(path.basename(reference),bytes,reference.endsWith('.jpg')?'image/jpeg':reference.endsWith('.png')?'image/png':'image/webp');
    if(!url.startsWith('https://'))throw new Error('Image storage must return an HTTPS URL.');
    images.set(reference,url);
  }
  const statements=[];
  for(const[table,columns]of Object.entries(tables))for(const row of snapshot[table]){
    if(row.body && ['products','orders'].includes(table))row.body=JSON.stringify(transform(JSON.parse(row.body),images));
    statements.push({sql:`INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map(()=>'?').join(',')})`,args:columns.map(column=>row[column])});
  }
  const tx=await client.transaction('write');
  try{await assertEmpty(tx);await tx.batch(statements);await tx.commit();}
  catch(error){await tx.rollback();throw error;}finally{tx.close();}
  return{tables:Object.fromEntries(Object.entries(snapshot).map(([name,rows])=>[name,rows.length])),images:images.size};
}
