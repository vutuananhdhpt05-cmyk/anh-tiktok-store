import { DatabaseSync, backup } from 'node:sqlite';
import { mkdir, cp, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
const source = path.resolve(process.env.STORE_DATA_DIR || 'data');
const root = path.resolve(process.env.BACKUP_DIR || 'backups');
const destination = path.join(root, new Date().toISOString().replace(/[:.]/g,'-'));
await stat(path.join(source, 'store.sqlite'));
await mkdir(destination, { recursive:true });
const db = new DatabaseSync(path.join(source,'store.sqlite'), { readOnly:true });
try { await backup(db,path.join(destination,'store.sqlite')); } finally { db.close(); }
try { await stat(path.join(source,'uploads')); await cp(path.join(source,'uploads'),path.join(destination,'uploads'),{recursive:true,errorOnExist:true,force:false}); }
catch(error) { if(error.code!=='ENOENT')throw error; }
await writeFile(path.join(destination,'manifest.json'),JSON.stringify({createdAt:new Date().toISOString(),includes:['store.sqlite','uploads (if present)']},null,2));
console.log(`Backup created: ${destination}`);
