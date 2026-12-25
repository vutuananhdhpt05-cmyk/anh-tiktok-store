import { mkdir, cp, readdir, lstat } from 'node:fs/promises';
import path from 'node:path';
const root=process.cwd(),destination=path.join(root,'public-build');
await mkdir(destination,{recursive:true});
const allowed=['index.html','styles.css','storefront.css','src','assets','account','admin'];
for(const item of await readdir(destination))if(!allowed.includes(item))throw new Error('Unexpected file in public-build. Use a clean build directory.');
for(const name of allowed)await cp(path.join(root,name),path.join(destination,name),{recursive:true});
async function inspect(directory){
  for(const name of await readdir(directory)){
    if(name.startsWith('.')||/\.(?:sqlite|db|zip|env|pem|key)$/i.test(name))throw new Error('Unexpected private file in public build.');
    const filename=path.join(directory,name),info=await lstat(filename);
    if(info.isSymbolicLink())throw new Error('Symlinks are not allowed in the public build.');
    if(info.isDirectory())await inspect(filename);
  }
}
await inspect(destination);
console.log('Vercel public assets built; server source and runtime data are excluded.');
