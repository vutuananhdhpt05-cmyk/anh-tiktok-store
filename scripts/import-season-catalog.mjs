import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { put } from '@vercel/blob';
import { createClient } from '@libsql/client/web';
import { openCloudStore } from '../backend/cloud-store.mjs';
import { validateProduct, imagePath } from '../backend/validation.mjs';

const manifest=JSON.parse(await readFile(new URL('./catalog/season-2026-12.json',import.meta.url),'utf8'));
const products=manifest.products;
if(products.length!==24 || new Set(products.map(p=>p.id)).size!==24)throw new Error('Unexpected catalog manifest.');
for(const p of products){
  validateProduct(p,null,p.id);
  for(const variant of Object.values(p.imageVariants))for(const url of Object.values(variant)){
    imagePath(url);
    if(!['cdn.hstatic.net','mcdn.coolmate.me'].includes(new URL(url).hostname))throw new Error('Unexpected image source.');
  }
}
if(!process.argv.includes('--apply')){
  console.log(`Validated ${products.length} products. Use --apply with the linked demo environment to import.`);
}else{
  if(process.env.STORE_DEMO_MODE!=='true')throw new Error('This catalog is for the demo store only.');
  const store=await openCloudStore({url:process.env.TURSO_DATABASE_URL,authToken:process.env.TURSO_AUTH_TOKEN});
  const client=createClient({url:process.env.TURSO_DATABASE_URL,authToken:process.env.TURSO_AUTH_TOKEN});
  const directory=new URL('../backups/catalog-import-2026-12-23/',import.meta.url);
  try{
    const before=await store.list(true);
    if(products.some(p=>before.some(old=>old.id===p.id)))throw new Error('Import IDs already exist; refusing to replace products or stock.');
    await mkdir(directory,{recursive:true});
    await writeFile(new URL(`catalog-before-${Date.now()}.json`,directory),JSON.stringify(before,null,2));
    let images={};
    try{images=JSON.parse(await readFile(new URL('images.json',directory),'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
    const urls=[...new Set(products.flatMap(p=>Object.values(p.imageVariants).flatMap(v=>[v.front,v.back])))];
    for(const [index,url]of urls.entries()){
      if(!images[url]){
        const response=await fetch(url,{signal:AbortSignal.timeout(30000)});
        const type=response.headers.get('content-type')?.split(';')[0];
        if(!response.ok||!['image/jpeg','image/png','image/webp'].includes(type))throw new Error(`Invalid image response at ${index+1}.`);
        const bytes=Buffer.from(await response.arrayBuffer());
        if(bytes.length<1000||bytes.length>3*1024*1024)throw new Error(`Unexpected image size at ${index+1}.`);
        const extension={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[type];
        const key=createHash('sha256').update(url).digest('hex').slice(0,24);
        const blob=await put(`catalog/2026-12/${key}.${extension}`,bytes,{access:'public',contentType:type,addRandomSuffix:false,allowOverwrite:false});
        images[url]=blob.url;
        await writeFile(new URL('images.json',directory),JSON.stringify(images,null,2));
      }
      if((index+1)%8===0)console.log(`Images ready: ${index+1}/${urls.length}`);
    }
    const prepared=products.map(p=>({...p,image:images[p.image],hoverImage:images[p.hoverImage],imageVariants:Object.fromEntries(Object.entries(p.imageVariants).map(([color,v])=>[color,{front:images[v.front],back:images[v.back]}]))}));
    const statements=prepared.map(p=>({sql:'INSERT INTO products (id,body,updated_at) VALUES (?,?,?)',args:[p.id,JSON.stringify(p),new Date().toISOString()]}));
    statements.push({sql:"UPDATE metadata SET value=CAST(value AS INTEGER)+1 WHERE key='revision'",args:[]});
    // One server-side transaction; existing IDs roll back the entire batch.
    await client.batch(statements,'write');
    await writeFile(new URL('imported.json',directory),JSON.stringify(prepared,null,2));
    console.log(JSON.stringify({added:prepared.length,total:(await store.list(true)).length,images:urls.length,colorVariants:prepared.reduce((n,p)=>n+p.colors.length,0)}));
  }finally{client.close();store.close();}
}
