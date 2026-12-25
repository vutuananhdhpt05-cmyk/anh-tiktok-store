import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createStoreServer} from '../server.mjs';

test('customer cancellation and automatic first delivery address',async t=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'anh-cancel-test-'));
  let app=createStoreServer({dataDir:dir,mailOptions:{env:{}}});
  let base,customer,other,admin,first,firstDraft;
  async function start(){await new Promise(r=>app.server.listen(0,'127.0.0.1',r));base=`http://127.0.0.1:${app.server.address().port}`;}
  async function request(route,body,cookie=customer,method=body===undefined?'GET':'POST',origin=base){
    const r=await fetch(base+route,{method,headers:{Origin:origin,Cookie:cookie||'',...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
  }
  const credentials={name:'Chủ tài khoản',email:'buyer@example.test',password:'Customer-Test-4821'};
  const draft=()=>{const p=app.store.get('tee-essential');return {requestKey:randomUUID(),customer:{name:'Người nhận đầu tiên',phone:'0912345678',address:'123 Đường kiểm thử, Thành phố mẫu',email:'recipient@example.test'},items:[{id:p.id,color:'black',size:'M',quantity:1}],payment:'cod',expectedTotal:p.price+30000};};
  const profile=async cookie=>(await request('/api/account/profile',undefined,cookie)).data.profile;
  const stock=()=>app.store.get('tee-essential').stock.black.M;
  const cancel=(order,cookie=customer,version=order.version)=>request(`/api/orders/${order.id}/cancel`,{version},cookie);
  const transition=(order,status)=>request(`/api/admin/orders/${order.id}`,{status,version:order.version},admin,'PATCH');
  try{
    await start();
    customer=(await request('/api/account/register',credentials,'')).cookie;
    other=(await request('/api/account/register',{...credentials,email:'other@example.test'},'')).cookie;
    admin=(await request('/api/admin/setup',{name:'Admin',email:'admin@example.test',password:'Admin-Test-4821'},'')).cookie;
    await t.test('failed checkout saves neither address nor stock; address write is atomic with order',async()=>{
      const before=stock(),body=draft();
      assert.equal((await request('/api/orders',{...body,expectedTotal:0})).status,409);
      assert.equal((await profile()).addresses.length,0);assert.equal(stock(),before);
      app.store.db.exec("CREATE TRIGGER fail_delivery BEFORE INSERT ON customer_profiles BEGIN SELECT RAISE(ABORT, 'Test delivery write failure'); END");
      try{assert.equal((await request('/api/orders',body)).status,500);}finally{app.store.db.exec('DROP TRIGGER fail_delivery');}
      assert.equal(stock(),before);assert.equal((await profile()).addresses.length,0);
      assert.equal(app.store.db.prepare('SELECT COUNT(*) n FROM orders').get().n,0);
    });
    await t.test('first successful order saves default recipient and phone without changing account identity; retries do not duplicate',async()=>{
      firstDraft=draft();const result=await request('/api/orders',firstDraft);assert.equal(result.status,201);first=result.data.order;
      const saved=await profile();assert.equal(saved.addresses.length,1);assert.equal(saved.addresses[0].isDefault,true);
      for(const key of ['name','phone','address'])assert.equal(saved.addresses[0][key],firstDraft.customer[key]);
      assert.equal(saved.phone,firstDraft.customer.phone);assert.equal(saved.name,credentials.name);assert.equal(saved.email,credentials.email);
      assert.equal((await profile(other)).addresses.length,0);
      assert.equal((await request('/api/orders',firstDraft)).status,200);
      assert.deepEqual((await profile()).addresses,saved.addresses);
    });
    await t.test('later deliveries preserve the saved default and explicit customer changes',async()=>{
      const saved=await profile();
      const changed={...saved.addresses[0],address:'456 Địa chỉ đã sửa, Thành phố mẫu'};
      assert.equal((await request('/api/account/addresses',changed)).status,200);
      const body=draft();body.customer.address='789 Giao đến nơi khác, Thành phố mẫu';
      assert.equal((await request('/api/orders',body)).status,201);
      assert.equal((await profile()).addresses.length,1);assert.equal((await profile()).addresses[0].address,changed.address);
    });
    await t.test('only the signed-in owner may cancel; cross-origin and stale requests cannot restore stock',async()=>{
      const before=stock();
      for(const cookie of ['',admin])assert.equal((await cancel(first,cookie)).status,401);
      assert.equal((await cancel(first,other)).status,404);
      assert.equal((await request(`/api/orders/${first.id}/cancel`,{version:first.version},customer,'POST','https://elsewhere.example')).status,403);
      assert.equal((await cancel(first,customer,99)).status,409);assert.equal(stock(),before);
    });
    await t.test('simultaneous cancellations restore stock once and permit a new order',async()=>{
      const before=stock();const results=await Promise.all([cancel(first),cancel(first),cancel(first)]);
      assert.deepEqual(results.map(r=>r.status).sort(),[200,409,409]);assert.equal(stock(),before+1);
      const cancelled=results.find(r=>r.status===200).data.order;
      assert.equal(cancelled.status,'cancelled');assert.equal(cancelled.history.at(-1).type,'customer-cancel');
      assert.equal((await cancel(cancelled)).status,409);assert.equal(stock(),before+1);
      const replay=await request('/api/orders',firstDraft);assert.equal(replay.status,200);assert.equal(replay.data.order.status,'cancelled');
      const reordered=await request('/api/orders',{...firstDraft,requestKey:randomUUID()});assert.equal(reordered.status,201);
      assert.notEqual(reordered.data.order.id,first.id);assert.equal(stock(),before);
    });
    await t.test('confirmed orders can be cancelled; shipping and delivered orders cannot',async()=>{
      let order=(await request('/api/orders',draft())).data.order;
      order=(await transition(order,'confirmed')).data.order;assert.equal((await cancel(order)).status,200);
      order=(await request('/api/orders',draft())).data.order;
      order=(await transition(order,'confirmed')).data.order;
      order=(await request(`/api/admin/orders/${order.id}/operations`,{kind:'shipping',version:order.version,carrier:'Test carrier',trackingCode:'QA-001',trackingUrl:'',actualCost:30000},admin)).data.order;
      order=(await transition(order,'shipping')).data.order;
      const before=stock();assert.equal((await cancel(order)).status,409);assert.equal(stock(),before);
      order=(await transition(order,'delivered')).data.order;assert.equal((await cancel(order)).status,409);assert.equal(stock(),before);
    });
    await t.test('cancellation keeps collected money for separate refund processing',async()=>{
      let order=(await request('/api/orders',draft())).data.order;
      order=(await request(`/api/admin/orders/${order.id}/operations`,{kind:'payment',version:order.version,amount:order.total},admin)).data.order;
      const result=await cancel(order);assert.equal(result.status,200);
      assert.equal(result.data.order.payments[0].amount,order.total);assert.equal(result.data.order.refunds.length,0);
    });
    await t.test('saved delivery survives restart and remains private to the customer',async()=>{
      const saved=await profile();await app.close();app=createStoreServer({dataDir:dir,mailOptions:{env:{}}});await start();
      customer=(await request('/api/account/login',credentials,'')).cookie;
      assert.deepEqual((await profile()).addresses,saved.addresses);
      assert.equal((await request('/api/account/profile',undefined,'')).status,401);
    });
  }finally{
    await app.close();const resolved=path.resolve(dir);
    if(path.dirname(resolved)===path.resolve(os.tmpdir())&&path.basename(resolved).startsWith('anh-cancel-test-'))await rm(resolved,{recursive:true,force:true});
  }
});
