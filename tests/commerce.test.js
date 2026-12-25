import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStoreServer } from '../server.mjs';

test('account recovery, addresses, shipping, money records, returns, reports and mail', async t => {
  const dir=await mkdtemp(path.join(os.tmpdir(),'anh-commerce-test-'));
  const sent=[];
  const app=createStoreServer({dataDir:dir,mailOptions:{env:{},origin:'http://localhost:5173',send:async message=>sent.push(message)},bankTransfer:{bank:'Test Bank',account:'TEST-ONLY',holder:'TEST STORE'}});
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${app.server.address().port}`;
  let adminCookie,customerCookie,otherCookie,order;
  const customer={name:'Khách thử',email:'customer@example.test',password:'Customer-Test-4821'};
  async function req(route,{method='GET',body,cookie=customerCookie||'',origin=base}={}){
    const res=await fetch(base+route,{method,headers:{Origin:origin,Cookie:cookie,...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});
    const text=await res.text();let data;try{data=JSON.parse(text);}catch{data=text;}return{status:res.status,data,cookie:res.headers.get('set-cookie')?.split(';')[0]};
  }
  const post=(route,body,cookie)=>req(route,{method:'POST',body,cookie});
  async function operation(kind,values={}) { const r=await post(`/api/admin/orders/${order.id}/operations`,{kind,version:order.version,...values},adminCookie);if(r.status===200)order=r.data.order;return r; }
  async function transition(status){const r=await req(`/api/admin/orders/${order.id}`,{method:'PATCH',cookie:adminCookie,body:{status,version:order.version}});if(r.status===200)order=r.data.order;return r;}
  function token(purpose){const message=[...sent].reverse().find(m=>m.text.includes(`#${purpose}=`));assert.ok(message);return message.text.match(new RegExp(`#${purpose}=([a-f0-9]+)`))[1];}
  try{
    adminCookie=(await post('/api/admin/setup',{name:'Test Admin',email:'admin@example.test',password:'Admin-Test-4821'},'')).cookie;
    customerCookie=(await post('/api/account/register',customer,'')).cookie;
    otherCookie=(await post('/api/account/register',{...customer,email:'other@example.test'},'')).cookie;
    await t.test('profile updates validate and addresses are isolated with one default',async()=>{
      assert.equal((await req('/api/account/profile',{cookie:''})).status,401);
      assert.equal((await post('/api/account/profile',{name:'Tên mới',phone:'0912345678'})).status,200);
      assert.equal((await post('/api/account/profile',{name:'A',phone:'bad'})).status,400);
      const address={label:'Nhà riêng',name:'Người nhận',phone:'0912345678',address:'12 Đường kiểm thử, Thành phố thử',isDefault:true};
      const first=await post('/api/account/addresses',address);assert.equal(first.status,200);const firstId=first.data.profile.addresses[0].id;
      const second=await post('/api/account/addresses',{...address,label:'Công ty'});assert.equal(second.data.profile.addresses.filter(a=>a.isDefault).length,1);
      assert.equal((await post('/api/account/addresses',{...address,id:firstId},otherCookie)).status,404);
      assert.equal((await req(`/api/account/addresses/${firstId}`,{method:'DELETE',cookie:otherCookie})).status,404);
      assert.equal((await req('/api/account/profile',{cookie:otherCookie})).data.profile.addresses.length,0);
      const id=second.data.profile.addresses.find(a=>a.isDefault).id;
      const removed=await req(`/api/account/addresses/${id}`,{method:'DELETE'});assert.equal(removed.data.profile.addresses.length,1);assert.equal(removed.data.profile.addresses[0].isDefault,true);
      assert.equal((await req('/api/account/session')).data.customer.name,'Tên mới');
    });
    await t.test('email verification is single-use and is not exposed in the response',async()=>{
      const r=await post('/api/account/verify-request',{});assert.equal(r.status,200);assert.ok(!JSON.stringify(r.data).includes('token'));
      await app.mail.flush();const verification=token('verify');
      assert.equal((await post('/api/auth/complete',{purpose:'verify',token:verification})).status,200);
      assert.equal((await req('/api/account/profile')).data.profile.verified,true);
      assert.equal((await post('/api/auth/complete',{purpose:'verify',token:verification})).status,400);
    });
    await t.test('password reset is generic, expires old links and revokes sessions',async()=>{
      const known=await post('/api/auth/forgot',{email:customer.email});const unknown=await post('/api/auth/forgot',{email:'missing@example.test'});assert.deepEqual(known.data,unknown.data);
      await app.mail.flush();const old=token('reset');
      await post('/api/auth/forgot',{email:customer.email});await app.mail.flush();const fresh=token('reset');assert.notEqual(old,fresh);
      assert.equal((await post('/api/auth/complete',{purpose:'reset',token:old,password:'New-Password-4821'})).status,400);
      assert.equal((await post('/api/auth/complete',{purpose:'reset',token:fresh,password:'New-Password-4821'})).status,200);
      assert.equal((await req('/api/account/session')).data.authenticated,false);
      assert.equal((await post('/api/auth/complete',{purpose:'reset',token:fresh,password:'New-Password-4821'})).status,400);
      assert.equal((await post('/api/account/login',customer)).status,401);
      const login=await post('/api/account/login',{...customer,password:'New-Password-4821'});assert.equal(login.status,200);customerCookie=login.cookie;
      await post('/api/auth/forgot',{email:customer.email});await app.mail.flush();const expired=token('reset');app.store.db.prepare("UPDATE account_tokens SET expires = 0 WHERE purpose = 'reset'").run();
      assert.equal((await post('/api/auth/complete',{purpose:'reset',token:expired,password:'Another-Test-4821'})).status,400);
    });
    await t.test('bank transfer orders create notification emails once and start unpaid',async()=>{
      const p=app.store.get('tee-essential');const body={requestKey:randomUUID(),customer:{name:'=CSV thử',email:customer.email,phone:'0912345678',address:'12 Đường kiểm thử, Thành phố thử',note:''},payment:'bank_transfer',coupon:'',expectedTotal:p.price+30000,items:[{id:p.id,size:p.sizes[0],color:p.colors[0],quantity:1}]};
      const r=await post('/api/orders',body);assert.equal(r.status,201);order=r.data.order;assert.equal(order.payment,'bank_transfer');assert.equal(order.payments.length,0);assert.equal(order.bankTransfer.account,'TEST-ONLY');
      const queued=app.mail.stats().pending;await post('/api/orders',body);assert.equal(app.mail.stats().pending,queued);
      await app.mail.flush();assert.ok(sent.some(m=>m.to==='admin@example.test'&&m.text.includes(order.id)));
      assert.equal((await req('/api/admin/notifications',{cookie:adminCookie})).data.newCount,1);
      assert.equal((await req('/api/admin/notifications')).status,401);
    });
    await t.test('shipping requires valid tracking, customer cannot edit and costs stay private',async()=>{
      assert.equal((await transition('confirmed')).status,200);assert.equal((await transition('shipping')).status,409);
      const info={carrier:'Test Carrier',trackingCode:'TRACK-001',trackingUrl:'https://example.test/tracking',actualCost:25000};
      assert.equal((await post(`/api/admin/orders/${order.id}/operations`,{kind:'shipping',version:order.version,...info})).status,401);
      assert.equal((await operation('shipping',{...info,trackingUrl:'javascript:alert(1)'})).status,400);
      assert.equal((await operation('shipping',info)).status,200);assert.equal((await transition('shipping')).status,200);
      const visible=(await req('/api/orders')).data.orders[0];assert.equal(visible.shipment.trackingCode,'TRACK-001');assert.equal(visible.shipment.actualCost,undefined);
      assert.equal((await transition('delivered')).status,200);assert.equal(order.payments.length,0);
    });
    await t.test('cash collection and refunds cannot exceed recorded amounts or be duplicated',async()=>{
      const version=order.version;
      assert.equal((await operation('payment',{amount:order.total+1,note:''})).status,409);
      assert.equal((await operation('payment',{amount:order.total,note:'Internal reference'})).status,200);
      const stale=await post(`/api/admin/orders/${order.id}/operations`,{kind:'payment',amount:order.total,version},adminCookie);assert.equal(stale.status,409);
      assert.equal((await operation('refund',{amount:1,note:''})).status,409);
      assert.equal((await req('/api/orders')).data.orders[0].payments[0].note,undefined);
    });
    await t.test('return belongs to purchaser; approval, receipt and refund restore stock only once',async()=>{
      assert.equal((await post(`/api/orders/${order.id}/return`,{reason:'Muốn trả toàn bộ hàng',version:order.version},otherCookie)).status,404);
      const r=await post(`/api/orders/${order.id}/return`,{reason:'Muốn trả toàn bộ hàng',version:order.version});assert.equal(r.status,200);order=r.data.order;
      assert.equal((await operation('return-review',{decision:'approved',note:'Vui lòng gửi lại nguyên đơn'})).status,200);
      const item=order.items[0],before=app.store.get(item.id).stock[item.color][item.size];
      assert.equal((await operation('return-received',{restock:true})).status,200);
      assert.equal(app.store.get(item.id).stock[item.color][item.size],before+1);
      assert.equal((await operation('return-received',{restock:true})).status,409);
      assert.equal((await operation('refund',{amount:order.total+1,note:''})).status,409);
      assert.equal((await operation('refund',{amount:order.total,note:'Refund reference'})).status,200);
      assert.equal((await operation('refund',{amount:1,note:''})).status,409);
      const visible=(await req('/api/orders')).data.orders[0];assert.equal(visible.returnRequest.status,'received');assert.equal(visible.refunds[0].note,undefined);
    });
    await t.test('reports distinguish paid/refunded amounts and protect CSV formula cells',async()=>{
      const date=new Date(Date.parse(order.createdAt)+7*60*60*1000).toISOString().slice(0,10);const query=`from=2000-01-01&to=${date}`;
      assert.equal((await req('/api/admin/reports?'+query)).status,401);
      const r=await req('/api/admin/reports?'+query,{cookie:adminCookie});assert.equal(r.status,200);assert.equal(r.data.totals.collected,order.total);assert.equal(r.data.totals.refunded,order.total);assert.equal(r.data.totals.net,0);assert.equal(r.data.totals.shippingCost,25000);assert.equal(r.data.bestsellers.length,0);
      const csv=await req('/api/admin/reports.csv?'+query,{cookie:adminCookie});assert.match(csv.data,/'=CSV/);
      const config=(await req('/api/admin/connections',{cookie:adminCookie})).data;assert.equal(config.email.configured,true);assert.ok(!JSON.stringify(config).includes('SMTP_PASSWORD'));
    });
    await t.test('reset for admin invalidates only administrator sessions',async()=>{
      await post('/api/auth/forgot',{email:'admin@example.test',role:'admin'});await app.mail.flush();
      assert.equal((await post('/api/auth/complete',{purpose:'reset',token:token('reset'),password:'New-Admin-4821'})).status,200);
      assert.equal((await req('/api/admin/products',{cookie:adminCookie})).status,401);
      assert.equal((await req('/api/account/session')).data.authenticated,true);
    });
  }finally{await app.close();const resolved=path.resolve(dir);if(path.dirname(resolved)===path.resolve(os.tmpdir())&&path.basename(resolved).startsWith('anh-commerce-test-'))await rm(resolved,{recursive:true,force:true});}
});

test('production requires HTTPS and does not allow public first-admin creation',async()=>{
  assert.throws(()=>createStoreServer({production:true,publicOrigin:'http://example.test',secureCookie:false}),/Production requires/);
  const dir=await mkdtemp(path.join(os.tmpdir(),'anh-production-test-'));
  const app=createStoreServer({dataDir:dir,production:true,publicOrigin:'https://shop.example.test',secureCookie:true,mailOptions:{env:{}}});
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  try{
    const response=await fetch(`http://127.0.0.1:${app.server.address().port}/api/admin/setup`,{method:'POST',headers:{Host:'shop.example.test',Origin:'https://shop.example.test','Content-Type':'application/json'},body:JSON.stringify({name:'Visitor',email:'visitor@example.test',password:'Visitor-Test-4821'})});
    assert.equal(response.status,403);assert.equal(app.store.admin(),undefined);
  }finally{await app.close();const resolved=path.resolve(dir);if(path.dirname(resolved)===path.resolve(os.tmpdir())&&path.basename(resolved).startsWith('anh-production-test-'))await rm(resolved,{recursive:true,force:true});}
});
