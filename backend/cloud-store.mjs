import { AsyncLocalStorage } from 'node:async_hooks';
import { createClient } from '@libsql/client/web';
import { products, stockFor } from '../src/data.js';

export const cloudSchema = `
CREATE TABLE IF NOT EXISTS admins (id INTEGER PRIMARY KEY CHECK(id=1), name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS customers (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, body TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, owner TEXT NOT NULL, request_key TEXT NOT NULL UNIQUE, request_body TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS orders_owner ON orders(owner,created_at);
CREATE TABLE IF NOT EXISTS customer_profiles (id TEXT PRIMARY KEY, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS account_tokens (hash TEXT PRIMARY KEY, subject TEXT NOT NULL, role TEXT NOT NULL, purpose TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS mail_queue (id TEXT PRIMARY KEY, recipient TEXT NOT NULL, subject TEXT NOT NULL, content TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS auth_sessions (hash TEXT PRIMARY KEY, role TEXT NOT NULL, subject TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_subject ON auth_sessions(role,subject);
CREATE INDEX IF NOT EXISTS sessions_expiry ON auth_sessions(expires);
CREATE TABLE IF NOT EXISTS request_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);
`;

export async function openCloudStore({url,authToken,initialize=false,client:injectedClient}={}) {
  const client=injectedClient || createClient({url,authToken});
  const scope=new AsyncLocalStorage();
  const executor=()=>scope.getStore()?.transaction || client;
  async function retryBusy(operation){
    for(let attempt=0;;attempt++){
      try{return await operation();}catch(error){
        if(scope.getStore()?.transaction || !/SQLITE_BUSY|SQLITE_LOCKED/.test(`${error.code||''} ${error.message}`))throw error;
        if(attempt>=6){const unavailable=new Error('Hệ thống đang bận. Vui lòng thử lại sau.');unavailable.status=503;throw unavailable;}
        await new Promise(resolve=>setTimeout(resolve,25*2**attempt));
      }
    }
  }
  const db={
    schemaReady:true,
    prepare(sql) {
      const execute=args=>retryBusy(()=>executor().execute({sql,args}));
      return {async get(...args){return (await execute(args)).rows[0];},async all(...args){return (await execute(args)).rows;},async run(...args){const result=await execute(args);return{changes:result.rowsAffected,lastInsertRowid:result.lastInsertRowid};}};
    },
    async exec(sql) {
      const context=scope.getStore();
      if (sql==='BEGIN IMMEDIATE') {
        if (!context || context.transaction) throw new Error('Transaction requires an isolated request scope.');
        context.transaction=await retryBusy(()=>client.transaction('write'));return;
      }
      if (sql==='COMMIT' || sql==='ROLLBACK') {
        if (!context?.transaction) {if(sql==='ROLLBACK')return;throw new Error('No transaction');}
        const tx=context.transaction;
        try {if(sql==='COMMIT')await tx.commit();else await tx.rollback();}finally{tx.close();context.transaction=null;}
        return;
      }
      await retryBusy(()=>executor().execute(sql));
    },
    async run(fn) {
      if(scope.getStore())return fn();
      return scope.run({transaction:null},async()=>{try{return await fn();}finally{if(scope.getStore().transaction)await db.exec('ROLLBACK');}});
    },
    async transaction(fn) {
      return db.run(async()=>{
        if(scope.getStore().transaction)return fn();
        await db.exec('BEGIN IMMEDIATE');
        try {const result=await fn();await db.exec('COMMIT');return result;}catch(error){await db.exec('ROLLBACK');throw error;}
      });
    },
  };
  try {
    if(initialize) {
      await client.executeMultiple(cloudSchema);
      await db.transaction(async()=>{
        if(await db.prepare("SELECT value FROM metadata WHERE key='seeded'").get())return;
        const statements=products.map(p=>{
          const stock=Object.fromEntries(p.colors.map(c=>[c,Object.fromEntries(p.sizes.map(s=>[s,stockFor(p,s,c)]))]));
          const imageVariants=Object.fromEntries(p.colors.map(c=>[c,p.photo?{front:p.image,back:p.hoverImage}:{front:`assets/products/${p.id}-${c}.svg`,back:`assets/products/${p.id}-${c}-alt.svg`}]));
          return{sql:'INSERT INTO products (id,body,updated_at) VALUES (?,?,?)',args:[p.id,JSON.stringify({...p,stock,imageVariants,active:true}),new Date().toISOString()]};
        });
        statements.push({sql:"INSERT INTO metadata VALUES ('seeded','1')",args:[]},{sql:"INSERT INTO metadata VALUES ('revision','1')",args:[]});
        await executor().batch(statements);
      });
    } else {
      if(!(await db.prepare("SELECT value FROM metadata WHERE key='seeded'").get()))throw new Error('Run cloud database setup before deployment.');
    }
  } catch(error){client.close();throw error;}
  const decode=row=>row?{...JSON.parse(row.body),version:Number(row.version),updatedAt:row.updated_at}:null;
  const store={
    db, persistent:true, run:fn=>db.run(fn),
    admin:()=>db.prepare('SELECT * FROM admins WHERE id=1').get(),
    createAdmin:({name,email,passwordHash})=>db.prepare('INSERT INTO admins VALUES (1,?,?,?,?)').run(name,email,passwordHash,new Date().toISOString()),
    customerByEmail:email=>db.prepare('SELECT * FROM customers WHERE email=?').get(email),
    customerById:id=>db.prepare('SELECT * FROM customers WHERE id=?').get(id),
    async createCustomer({id,name,email,passwordHash}) {
      try {await db.prepare('INSERT INTO customers VALUES (?,?,?,?,?)').run(id,name,email,passwordHash,new Date().toISOString());}
      catch(error){if(await store.customerByEmail(email)){const conflict=new Error('Email này đã được đăng ký. Vui lòng đăng nhập.');conflict.status=409;throw conflict;}throw error;}
      return store.customerById(id);
    },
    async list(includeHidden=false){return(await db.prepare('SELECT * FROM products ORDER BY rowid DESC').all()).map(decode).filter(p=>includeHidden||p.active);},
    async get(id){return decode(await db.prepare('SELECT * FROM products WHERE id=?').get(id));},
    async revision(){return(await db.prepare("SELECT value FROM metadata WHERE key='revision'").get()).value;},
    async save(product,expectedVersion){return db.transaction(async()=>{
      if(expectedVersion===null)await db.prepare('INSERT INTO products (id,body,updated_at) VALUES (?,?,?)').run(product.id,JSON.stringify(product),new Date().toISOString());
      else {
        const result=await db.prepare('UPDATE products SET body=?,version=version+1,updated_at=? WHERE id=? AND version=?').run(JSON.stringify(product),new Date().toISOString(),product.id,expectedVersion);
        if(!result.changes){const error=new Error('Sản phẩm đã được sửa ở nơi khác. Hãy tải lại trước khi lưu.');error.status=409;throw error;}
      }
      await db.exec("UPDATE metadata SET value=CAST(value AS INTEGER)+1 WHERE key='revision'");
      return store.get(product.id);
    });},
    close:()=>client.close(),
  };
  return store;
}
