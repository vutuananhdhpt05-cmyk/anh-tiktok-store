import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { createClient } from '@libsql/client';
import { openCloudStore } from '../backend/cloud-store.mjs';
import { createVercelRuntime, vercelOrigin } from '../backend/vercel-runtime.mjs';
import { hashPassword } from '../backend/api.mjs';
import { createMailer } from '../backend/mail.mjs';
import { createStoreServer } from '../server.mjs';
import { migrateToCloud } from '../backend/cloud-migration.mjs';

test('cloud APIs share sessions, serialize stock, persist profiles and upload to object storage',async t=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'anh-cloud-test-'));
  const url=pathToFileURL(path.join(directory,'cloud.sqlite')).href;
  const storeA=await openCloudStore({client:createClient({url}),initialize:true});
  await storeA.createAdmin({name:'Cloud Admin',email:'admin@example.test',passwordHash:await hashPassword('Cloud-Admin-4821')});
  const storeB=await openCloudStore({client:createClient({url})});
  const uploads=[],sent=[],background=[];
  const env={APP_ORIGIN:'https://shop.example.test',CRON_SECRET:'test-cron-secret-only'};
  const make=store=>createVercelRuntime({store,env,send:async message=>sent.push(message),saveUpload:async(name,bytes,type)=>{uploads.push({name,bytes,type});return `https://images.example.test/${name}`;},backgroundTask:task=>background.push(task)});
  const instances=await Promise.all([make(storeA),make(storeB)]),servers=[];
  for(const [index,instance] of instances.entries()){
    const server=http.createServer(async(req,res)=>{
      try{
        // Model Vercel's parsed request body on one instance and raw Node streams on the other.
        if(index===0 && req.headers['content-type']==='application/json'){
          const chunks=[];for await(const chunk of req)chunks.push(chunk);
          req.body=JSON.parse(Buffer.concat(chunks).toString());
        }
        await instance.handler(req,res);
      }catch{res.writeHead(500);res.end('{}');}
    });
    await new Promise(r=>server.listen(0,'127.0.0.1',r));servers.push(server);
  }
  async function request(index,route,body,cookie='',method=body===undefined?'GET':'POST',extra={}){
    return new Promise((resolve,reject)=>{
      const req=http.request({hostname:'127.0.0.1',port:servers[index].address().port,path:route,method,headers:{Host:'shop.example.test',Origin:env.APP_ORIGIN,Cookie:cookie,...(body===undefined?{}:{'Content-Type':'application/json'}),...extra}},res=>{
        const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>{const headers=new Headers(Object.entries(res.headers).map(([key,value])=>[key,Array.isArray(value)?value.join(','):value]));resolve({status:res.statusCode,body:JSON.parse(Buffer.concat(chunks).toString()),cookie:res.headers['set-cookie']?.[0]?.split(';')[0],headers});});
      });req.on('error',reject);req.end(body===undefined?undefined:JSON.stringify(body));
    });
  }
  let admin,customer,order;
  try{
    await t.test('sessions work across instances, remain separated and logout revokes everywhere',async()=>{
      admin=await request(0,'/api/admin/login',{email:'admin@example.test',password:'Cloud-Admin-4821'});assert.equal(admin.status,200);assert.match(admin.headers.get('set-cookie'),/Secure/);
      assert.equal((await request(1,'/api/admin/products',undefined,admin.cookie)).status,200);
      customer=await request(0,'/api/account/register',{name:'Cloud Customer',email:'customer@example.test',password:'Cloud-Customer-4821'});assert.equal(customer.status,201);
      assert.equal((await request(1,'/api/account/session',undefined,customer.cookie)).body.authenticated,true);
      assert.equal((await request(1,'/api/admin/products',undefined,customer.cookie)).status,401);
      const p=await storeB.db.prepare('SELECT hash FROM auth_sessions WHERE role=?').get('customer');assert.ok(!customer.cookie.includes(p.hash));
    });
    await t.test('both cloud instances reject new orders without a live customer session',async()=>{
      const p=await storeA.get('tee-essential');
      const draft={requestKey:randomUUID(),customer:{name:'Cloud QA',phone:'0912345678',address:'123 Đường kiểm thử, Thành phố mẫu'},payment:'cod',items:[{id:p.id,color:'black',size:'M',quantity:1}],expectedTotal:p.price+30000};
      const expired=await request(0,'/api/account/register',{name:'Expired QA',email:'expired@example.test',password:'Cloud-Customer-4821'});
      await request(1,'/api/account/logout',{},expired.cookie);
      for(const index of [0,1])for(const cookie of ['',admin.cookie,expired.cookie])assert.equal((await request(index,'/api/orders',draft,cookie)).status,401);
      assert.equal((await storeB.get(p.id)).stock.black.M,p.stock.black.M);
      assert.equal(Number((await storeA.db.prepare('SELECT COUNT(*) n FROM orders').get()).n),0);
    });
    await t.test('two customers cannot buy the same last item across separate instances',async()=>{
      const product=await storeA.get('tee-essential');product.stock.black.M=1;await storeA.save(product,product.version);
      const draft=()=>({requestKey:randomUUID(),customer:{name:'Cloud Customer',phone:'0912345678',address:'123 Đường kiểm thử, Thành phố thử',email:'customer@example.test'},payment:'cod',items:[{id:product.id,color:'black',size:'M',quantity:1}],expectedTotal:product.price+30000});
      const drafts=[draft(),draft()];const results=await Promise.all(drafts.map((body,index)=>request(index,'/api/orders',body,customer.cookie)));
      assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);const index=results.findIndex(r=>r.status===201);order=results[index].body.order;
      const replay=await request(1-index,'/api/orders',drafts[index],customer.cookie);assert.equal(replay.status,200);assert.equal(replay.body.order.id,order.id);
      assert.equal((await storeB.get(product.id)).stock.black.M,0);
      const saved=(await request(1,'/api/account/profile',undefined,customer.cookie)).body.profile;
      assert.equal(saved.addresses.length,1);assert.equal(saved.addresses[0].address,drafts[index].customer.address);assert.equal(saved.addresses[0].isDefault,true);
      const cancellations=await Promise.all([
        request(0,`/api/orders/${order.id}/cancel`,{version:order.version},customer.cookie),
        request(1,`/api/orders/${order.id}/cancel`,{version:order.version},customer.cookie),
        request(1,'/api/admin/orders/'+order.id,{status:'cancelled',version:order.version},admin.cookie,'PATCH'),
      ]);
      assert.deepEqual(cancellations.map(r=>r.status).sort(),[200,409,409]);
      assert.equal((await storeA.get(product.id)).stock.black.M,1);
    });
    await t.test('concurrent address edits preserve both changes and exactly one default',async()=>{
      const address=label=>({label,name:'Cloud Customer',phone:'0912345678',address:'123 Đường kiểm thử, Thành phố thử',isDefault:true});
      const replies=await Promise.all([request(0,'/api/account/addresses',address('Nhà'),customer.cookie),request(1,'/api/account/addresses',address('Công ty'),customer.cookie)]);
      assert.deepEqual(replies.map(r=>r.status),[200,200]);
      const profile=(await request(1,'/api/account/profile',undefined,customer.cookie)).body.profile;
      assert.equal(profile.addresses.length,3);assert.equal(profile.addresses.filter(a=>a.isDefault).length,1);
    });
    await t.test('uploads require administrator, retain content checks and return durable HTTPS URLs',async()=>{
      const data='data:image/png;base64,'+Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]).toString('base64');
      assert.equal((await request(0,'/api/admin/uploads',{data},customer.cookie)).status,401);
      const uploaded=await request(1,'/api/admin/uploads',{data},admin.cookie);assert.equal(uploaded.status,201);assert.match(uploaded.body.url,/^https:\/\/images.example.test\//);assert.equal(uploads.length,1);
      assert.equal((await request(0,'/api/admin/uploads',{data:'data:image/png;base64,'+Buffer.alloc(20).toString('base64')},admin.cookie)).status,400);
      assert.equal((await request(0,'/api/store/config')).body.maxUploadBytes,3*1024*1024);
    });
    await t.test('Vercel rewrites preserve API routes and parsed bodies retain validation',async()=>{
      assert.equal((await request(0,'/api/index?__path=store/config')).status,200);
      assert.equal((await request(0,'/api/index?__path=health')).body.ok,true);
      assert.equal((await request(0,'/api/chat',[])).status,400);
      assert.equal((await request(0,'/api/chat',{message:'x'.repeat(5000)})).status,413);
      const reply=await request(0,'/api/index?__path=chat',{message:'áo thun nam'});
      assert.equal(reply.status,200);
    });
    await t.test('demo mode disables real email and bank instructions even when configured',async()=>{
      const demo=await createVercelRuntime({store:storeA,env:{...env,STORE_DEMO_MODE:'true',BANK_NAME:'Test bank',BANK_ACCOUNT:'12345',BANK_HOLDER:'Test owner',SMTP_HOST:'smtp.example.test',SMTP_USER:'test',SMTP_PASSWORD:'test',MAIL_FROM:'test@example.test'},send:()=>{throw new Error('Demo must never deliver mail');},saveUpload:async()=>''});
      try{
        let status,body;
        const res={setHeader(){},writeHead(value){status=value;},end(value){body=JSON.parse(value);}};
        await demo.handler({url:'/api/store/config',method:'GET',headers:{host:'shop.example.test'}},res);
        assert.equal(status,200);assert.equal(body.demoMode,true);assert.equal(body.bankTransfer,null);
        assert.equal(demo.mail.configured,false);
        assert.equal(await demo.mail.enqueue('demo-test','test@example.test','Test','Must not send'),false);
      }finally{await demo.mail.close();}
    });
    await t.test('concurrent return receipts and refunds across instances commit exactly once',async()=>{
      const product=await storeA.get('tee-essential');
      const created=await request(0,'/api/orders',{requestKey:randomUUID(),customer:{name:'Return QA',phone:'0912345678',address:'123 Đường kiểm thử, Thành phố thử'},payment:'cod',items:[{id:product.id,color:'black',size:'M',quantity:1}],expectedTotal:product.price+30000},customer.cookie);
      assert.equal(created.status,201);order=created.body.order;
      async function change(body,method='POST'){
        const route=`/api/admin/orders/${order.id}${method==='POST'?'/operations':''}`;
        const result=await request(0,route,{...body,version:order.version},admin.cookie,method);
        assert.equal(result.status,200,JSON.stringify(result.body));order=result.body.order;
      }
      await change({status:'confirmed'},'PATCH');
      await change({kind:'shipping',carrier:'QA',trackingCode:'QA-RETURN',actualCost:0});
      await change({status:'shipping'},'PATCH');await change({status:'delivered'},'PATCH');
      await change({kind:'payment',amount:order.total});
      await change({kind:'return-request',reason:'Kiểm tra trả hàng đồng thời'});
      await change({kind:'return-review',decision:'approved'});
      const item=order.items[0],before=(await storeB.get(item.id)).stock[item.color][item.size];
      const route=`/api/admin/orders/${order.id}/operations`;
      const receipts=await Promise.all([0,1,0,1].map(index=>request(index,route,{kind:'return-received',restock:true,version:order.version},admin.cookie)));
      assert.deepEqual(receipts.map(r=>r.status).sort(),[200,409,409,409]);
      order=receipts.find(r=>r.status===200).body.order;
      assert.equal((await storeB.get(item.id)).stock[item.color][item.size],before+item.quantity);
      assert.equal(order.history.filter(h=>h.type==='return-received').length,1);
      const refunds=await Promise.all([0,1,0,1].map(index=>request(index,route,{kind:'refund',amount:order.total,version:order.version},admin.cookie)));
      assert.deepEqual(refunds.map(r=>r.status).sort(),[200,409,409,409]);
      order=refunds.find(r=>r.status===200).body.order;
      assert.equal(order.refunds.length,1);assert.equal(order.refunds[0].amount,order.total);
      assert.equal((await request(1,route,{kind:'refund',amount:1,version:order.version},admin.cookie)).status,409);
      assert.equal((await request(1,route,{kind:'return-received',restock:true,version:order.version},admin.cookie)).status,409);
      assert.equal((await storeA.get(item.id)).stock[item.color][item.size],before+item.quantity);
    });
    await t.test('verification expiry, purpose binding, replacement and simultaneous consumption across instances',async()=>{
      const sendVerification=async()=>{
        assert.equal((await request(0,'/api/account/verify-request',{},customer.cookie)).status,200);
        await Promise.all(background);await instances[0].mail.flush();
        const token=sent.findLast(m=>m.text.includes('#verify='))?.text.match(/#verify=([a-f0-9]+)/)?.[1];assert.ok(token);return token;
      };
      const expired=await sendVerification();
      await storeA.db.prepare("UPDATE account_tokens SET expires=0 WHERE purpose='verify'").run();
      assert.equal((await request(1,'/api/auth/complete',{purpose:'verify',token:expired})).status,400);
      const old=await sendVerification(),fresh=await sendVerification();
      assert.equal((await request(1,'/api/auth/complete',{purpose:'verify',token:old})).status,400);
      assert.equal((await request(1,'/api/auth/complete',{purpose:'reset',token:fresh,password:'Wrong-Purpose-4821'})).status,400);
      const replies=await Promise.all([0,1].map(index=>request(index,'/api/auth/complete',{purpose:'verify',token:fresh})));
      assert.deepEqual(replies.map(r=>r.status).sort(),[200,400]);
      assert.equal((await request(1,'/api/account/profile',undefined,customer.cookie)).body.profile.verified,true);
      assert.equal((await request(0,'/api/auth/complete',{purpose:'verify',token:fresh})).status,400);
    });
    await t.test('reports, cron authorization and password reset function across instances',async()=>{
      const day=new Date(Date.parse(order.createdAt)+7*60*60*1000).toISOString().slice(0,10);
      const report=await request(1,`/api/admin/reports?from=${day}&to=${day}`,undefined,admin.cookie);assert.equal(report.status,200);assert.equal(report.body.totals.orders,2);
      assert.equal((await request(0,'/api/mail-worker')).status,401);
      assert.equal((await request(0,'/api/mail-worker',undefined,'','GET',{Authorization:`Bearer ${env.CRON_SECRET}`})).status,200);
      assert.equal((await request(0,'/api/auth/forgot',{email:'customer@example.test'})).status,200);
      await Promise.all(background);await instances[0].mail.flush();
      const token=sent.findLast(message=>message.text.includes('#reset='))?.text.match(/#reset=([a-f0-9]{64})/)?.[1];assert.ok(token);
      const resets=await Promise.all([0,1].map(index=>request(index,'/api/auth/complete',{purpose:'reset',token,password:'New-Cloud-4821'})));
      assert.deepEqual(resets.map(r=>r.status).sort(),[200,400]);
      assert.equal((await request(0,'/api/account/session',undefined,customer.cookie)).body.authenticated,false);
      assert.equal((await request(0,'/api/account/login',{email:'customer@example.test',password:'New-Cloud-4821'})).status,200);
      assert.equal((await request(1,'/api/auth/complete',{purpose:'reset',token,password:'New-Cloud-4821'})).status,400);
      await request(1,'/api/admin/logout',{},admin.cookie);assert.equal((await request(0,'/api/admin/products',undefined,admin.cookie)).status,401);
    });
    await t.test('mail claims prevent two workers from sending the same queued message concurrently',async()=>{
      await Promise.all(background);
      const delivered=[];
      const mailA=createMailer(storeA.db,{background:false,send:async message=>{await new Promise(r=>setTimeout(r,15));delivered.push(message);}});
      const mailB=createMailer(storeB.db,{background:false,send:async message=>delivered.push(message)});
      try{await mailA.enqueue('worker-test','test@example.test','Worker test','Test message');await Promise.all([mailA.flush(),mailB.flush()]);assert.equal(delivered.filter(m=>m.subject==='Worker test').length,1);}finally{await mailA.close();await mailB.close();}
    });
  }finally{
    await Promise.all(background);for(const server of servers)await new Promise(r=>server.close(r));for(const instance of instances)await instance.close();
    assert.equal(path.dirname(directory),path.resolve(os.tmpdir()));assert.ok(path.basename(directory).startsWith('anh-cloud-test-'));await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:100});
  }
});

test('cloud migration copies records and referenced images, refuses overwrite and omits session secrets',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'anh-migrate-test-'));
  const local=createStoreServer({dataDir:path.join(directory,'source'),mailOptions:{env:{}}});
  const client=createClient({url:pathToFileURL(path.join(directory,'target.sqlite')).href});
  try{
    local.store.createAdmin({name:'Local owner',email:'local@example.test',passwordHash:await hashPassword('Local-Admin-4821')});
    const product=local.store.get('tee-essential');product.image='uploads/test-image.png';product.imageVariants.black.front=product.image;local.store.save(product,product.version);
    await mkdir(path.join(directory,'source','uploads'),{recursive:true});await writeFile(path.join(directory,'source','uploads','test-image.png'),Buffer.from('fixture-image'));
    const uploads=[];
    const migrate=()=>migrateToCloud({sourceFile:path.join(directory,'source','store.sqlite'),client,uploadImage:async(name,bytes)=>{uploads.push(name);return`https://blob.example.test/${name}`;}});
    const result=await migrate();assert.equal(result.images,1);assert.equal(result.tables.products,20);assert.equal(result.tables.admins,1);
    const migrated=JSON.parse((await client.execute("SELECT body FROM products WHERE id='tee-essential'")).rows[0].body);assert.equal(migrated.image,'https://blob.example.test/test-image.png');assert.equal(migrated.imageVariants.black.front,migrated.image);
    assert.equal((await client.execute('SELECT COUNT(*) n FROM auth_sessions')).rows[0].n,0);
    await assert.rejects(migrate(),/not empty/);assert.equal(uploads.length,1);
  }finally{await local.close();client.close();assert.equal(path.dirname(directory),path.resolve(os.tmpdir()));assert.ok(path.basename(directory).startsWith('anh-migrate-test-'));await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:100});}
});

test('Vercel runtime rejects local databases and requires a valid explicit cloud origin',async()=>{
  assert.equal(vercelOrigin({VERCEL_ENV:'preview',VERCEL_URL:'preview.example.test',APP_ORIGIN:'https://production.example.test'}),'https://preview.example.test');
  assert.throws(()=>vercelOrigin({APP_ORIGIN:'http://localhost:5173'}));
  await assert.rejects(createVercelRuntime({env:{APP_ORIGIN:'https://shop.example.test'}}),/Turso/);
  await assert.rejects(createVercelRuntime({env:{APP_ORIGIN:'https://shop.example.test',TURSO_DATABASE_URL:'file:local.sqlite',TURSO_AUTH_TOKEN:'test',BLOB_READ_WRITE_TOKEN:'test'}}),/Cloud database URL/);
});
