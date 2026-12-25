import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { openDatabase } from '../backend/database.mjs';
import { validateProduct } from '../backend/validation.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const manifest=JSON.parse(await readFile(new URL('./catalog/season-2026-12.json',import.meta.url),'utf8'));
let mirrors={};
try { mirrors=JSON.parse(await readFile(path.join(root,'backups/catalog-import-2026-12-23/images.json'),'utf8')); }
catch(error) { if(error.code!=='ENOENT')throw error; }
const store=openDatabase(path.join(process.env.STORE_DATA_DIR||path.join(root,'data'),'store.sqlite'));
try {
  const incoming=manifest.products.filter(p=>!store.get(p.id));
  for(const p of incoming)validateProduct(p,null,p.id);
  const directory=path.join(root,'assets/catalog/season-2026-12');
  await mkdir(directory,{recursive:true});
  const urls=[...new Set(incoming.flatMap(p=>Object.values(p.imageVariants).flatMap(v=>[v.front,v.back])))];
  const localImages={};
  for(const [index,url]of urls.entries()){
    const source=mirrors[url]||url;
    const filename=createHash('sha256').update(url).digest('hex').slice(0,24)+'.jpg';
    const destination=path.join(directory,filename);
    let exists=false;try{exists=(await stat(destination)).size>1000;}catch(error){if(error.code!=='ENOENT')throw error;}
    if(!exists){
      const response=await fetch(source,{signal:AbortSignal.timeout(30000)});
      if(!response.ok||!response.headers.get('content-type')?.startsWith('image/'))throw new Error(`Image download failed: ${index+1}`);
      const bytes=Buffer.from(await response.arrayBuffer());
      if(bytes.length<1000||bytes.length>3*1024*1024)throw new Error(`Invalid image size: ${index+1}`);
      // Source photos in this curated manifest are JPEGs; fail rather than mislabel other formats.
      if(bytes[0]!==0xff||bytes[1]!==0xd8)throw new Error(`Expected JPEG image: ${index+1}`);
      await writeFile(destination,bytes);
    }
    localImages[url]=`assets/catalog/season-2026-12/${filename}`;
    if((index+1)%8===0)console.log(`Local images ready: ${index+1}/${urls.length}`);
  }
  const prepared=incoming.map(p=>({...p,image:localImages[p.image],hoverImage:localImages[p.hoverImage],imageVariants:Object.fromEntries(Object.entries(p.imageVariants).map(([color,v])=>[color,{front:localImages[v.front],back:localImages[v.back]}]))}));
  store.db.exec('BEGIN IMMEDIATE');
  try{
    const insert=store.db.prepare('INSERT INTO products (id,body,updated_at) VALUES (?,?,?)');
    for(const p of prepared)insert.run(p.id,JSON.stringify(p),new Date().toISOString());
    if(prepared.length)store.db.exec("UPDATE metadata SET value=CAST(value AS INTEGER)+1 WHERE key='revision'");
    store.db.exec('COMMIT');
  }catch(error){store.db.exec('ROLLBACK');throw error;}
  console.log(JSON.stringify({added:prepared.length,total:store.list(true).length,localImages:urls.length}));
}finally{store.close();}
