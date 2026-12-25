import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../backend/database.mjs';
import { validateProduct } from '../backend/validation.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const {products}=JSON.parse(await readFile(new URL('./catalog/local-photo-replacements.json',import.meta.url),'utf8'));
const store=openDatabase(path.join(root,'data/store.sqlite'));
try {
  if(products.length!==12 || new Set(products.map(row=>row.product.id)).size!==12)throw new Error('Expected 12 unique replacements.');
  for(const {product,expectedVersion} of products){
    const old=store.get(product.id);
    if(!old || old.photo || old.version!==expectedVersion)throw new Error(`Product has changed; not overwriting: ${product.id}`);
    validateProduct(product,null,product.id);
    for(const variant of Object.values(product.imageVariants))for(const filename of Object.values(variant)){
      if(!/^assets\/catalog\/real-photos\/[a-f0-9]+\.jpg$/.test(filename))throw new Error('Unexpected local image path.');
      if((await stat(path.join(root,filename))).size<1000)throw new Error('Missing product photo.');
    }
  }
  store.db.exec('BEGIN IMMEDIATE');
  try{
    const update=store.db.prepare('UPDATE products SET body=?,version=version+1,updated_at=? WHERE id=? AND version=?');
    for(const {product,expectedVersion}of products){
      if(!update.run(JSON.stringify(product),new Date().toISOString(),product.id,expectedVersion).changes)throw new Error('Concurrent product edit; replacement cancelled.');
    }
    store.db.exec("UPDATE metadata SET value=CAST(value AS INTEGER)+1 WHERE key='revision'");
    store.db.exec('COMMIT');
  }catch(error){store.db.exec('ROLLBACK');throw error;}
  const catalog=store.list(true);
  console.log(JSON.stringify({replaced:products.length,total:catalog.length,illustratedProducts:catalog.filter(p=>!p.photo).length,images:new Set(products.flatMap(r=>Object.values(r.product.imageVariants).flatMap(v=>[v.front,v.back]))).size}));
}finally{store.close();}
