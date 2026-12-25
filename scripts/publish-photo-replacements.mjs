import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { createClient } from '@libsql/client/web';
import { validateProduct } from '../backend/validation.mjs';

if(process.env.STORE_DEMO_MODE!=='true')throw new Error('This catalog update is for the demo store.');
if(!/^(libsql|https):\/\//.test(process.env.TURSO_DATABASE_URL||''))throw new Error('Cloud database is not configured.');
const root=new URL('../',import.meta.url);
const {products:manifest}=JSON.parse(await readFile(new URL('./catalog/local-photo-replacements.json',import.meta.url),'utf8'));
const local=new DatabaseSync(new URL('../data/store.sqlite',import.meta.url),{readOnly:true});
let replacements;
try{
  replacements=manifest.map(({product,expectedVersion})=>{
    const row=local.prepare('SELECT body FROM products WHERE id=?').get(product.id);
    if(!row)throw new Error('Missing local product.');
    return{product:JSON.parse(row.body),expectedVersion};
  });
}finally{local.close();}
for(const {product:p}of replacements){
  validateProduct(p,null,p.id);
  if(!p.photo)throw new Error('Expected a photographed product.');
  for(const filename of [p.image,p.hoverImage,...Object.values(p.imageVariants).flatMap(v=>[v.front,v.back])]){
    if(!/^assets\/catalog\/real-photos\/[a-f0-9]+\.jpg$/.test(filename))throw new Error('Unexpected photo path.');
    await stat(new URL(filename,root));
  }
}
const client=createClient({url:process.env.TURSO_DATABASE_URL,authToken:process.env.TURSO_AUTH_TOKEN});
function checkRows(results){
  results.forEach((result,index)=>{
    const row=result.rows[0],entry=replacements[index];
    if(!row||Number(row.version)!==entry.expectedVersion||JSON.parse(row.body).photo)throw new Error(`Cloud product changed; refusing overwrite: ${entry.product.id}`);
  });
}
const queries=replacements.map(({product})=>({sql:'SELECT id,body,version,updated_at FROM products WHERE id=?',args:[product.id]}));
try{
  const before=await client.batch(queries,'read');checkRows(before);
  if(!process.argv.includes('--apply')){console.log(`Ready to publish ${replacements.length} photo replacements; cloud data unchanged.`);}
  else{
    const backup=new URL('../backups/cloud-photo-replacements/',import.meta.url);await mkdir(backup,{recursive:true});
    await writeFile(new URL(`before-${Date.now()}.json`,backup),JSON.stringify(before.map(r=>r.rows[0]),null,2));
    const tx=await client.transaction('write');
    try{
      checkRows(await tx.batch(queries));
      const changes=await tx.batch(replacements.map(({product,expectedVersion})=>({sql:'UPDATE products SET body=?,version=version+1,updated_at=? WHERE id=? AND version=?',args:[JSON.stringify(product),new Date().toISOString(),product.id,expectedVersion]})));
      if(changes.some(result=>result.rowsAffected!==1))throw new Error('Concurrent change detected.');
      await tx.execute("UPDATE metadata SET value=CAST(value AS INTEGER)+1 WHERE key='revision'");
      await tx.commit();
    }catch(error){await tx.rollback();throw error;}finally{tx.close();}
    console.log(`Published ${replacements.length} photographed products. Other products, accounts and orders were not modified.`);
  }
}finally{client.close();}
