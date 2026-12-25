import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { JSDOM } from 'jsdom';
import { createStoreServer } from '../server.mjs';
import { initAdminOrders } from '../src/admin-orders.js';

// Parse CSV quoting, including embedded commas, quotes and newlines, without
// opening a spreadsheet or evaluating any cell as a formula.
function parseCSV(text) {
  const rows=[];let row=[],cell='',quoted=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"') {if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
    else if(!quoted&&c===','){row.push(cell);cell='';}
    else if(!quoted&&(c==='\r'||c==='\n')){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';}
    else cell+=c;
  }
  row.push(cell);rows.push(row);return rows;
}

test('open QA items: CSV boundaries and dynamic admin rendering with persisted customer input',async t=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'anh-open-items-'));
  const app=createStoreServer({dataDir:directory,mailOptions:{env:{},background:false}});
  await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
  const origin=`http://127.0.0.1:${app.server.address().port}`;
  let adminCookie='',customerCookie='';
  async function request(route,body,cookie=adminCookie){
    const response=await fetch(origin+route,{method:body===undefined?'GET':'POST',headers:{Origin:origin,Cookie:cookie,...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});
    const raw=await response.text();let data;try{data=JSON.parse(raw);}catch{data=raw;}
    return{status:response.status,data,cookie:response.headers.get('set-cookie')?.split(';')[0]};
  }
  const product=app.store.get('tee-essential');
  product.stock[product.colors[0]][product.sizes[0]]=100;
  app.store.save(product,product.version);
  const draft=customer=>({requestKey:randomUUID(),customer:{name:'QA Customer',phone:'0912345678',address:'123 Đường kiểm thử, Thành phố thử',...customer},payment:'cod',coupon:'',items:[{id:product.id,size:product.sizes[0],color:product.colors[0],quantity:1}],expectedTotal:product.price+30000});
  try{
    adminCookie=(await request('/api/admin/setup',{name:'QA Admin',email:'admin@example.test',password:'QA-Admin-4821'},'')).cookie;
    customerCookie=(await request('/api/account/register',{name:'QA Customer',email:'customer@example.test',password:'QA-Customer-4821'},'')).cookie;
    await t.test('CSV export quotes complete cells and neutralizes formula prefixes',async()=>{
      const names=['=1+1','+1+1','-1+1','@SUM(1,1)','\t=1+1','\r=1+1','"QA",\nsecond line','QA,",=1+1'];
      const orders=[];
      for(const name of names){const r=await request('/api/orders',draft({name}),customerCookie);assert.equal(r.status,201);orders.push(r.data.order);}
      const day=new Date(Date.parse(orders[0].createdAt)+7*3600000).toISOString().slice(0,10);
      const route=`/api/admin/reports.csv?from=${day}&to=${day}`;
      assert.equal((await request(route,undefined,'')).status,401);
      assert.equal((await request(route,undefined,customerCookie)).status,401);
      const response=await request(route);assert.equal(response.status,200);
      const rows=parseCSV(response.data.replace(/^\uFEFF/,''));
      assert.equal(rows.length,orders.length+1);assert.ok(rows.every(row=>row.length===8));
      for(const order of orders){
        const row=rows.find(row=>row[0]===order.id);assert.ok(row);
        const name=order.customer.name;
        assert.equal(row[2],/^[\s]*[=+@-]/.test(name)?`'${name}`:name);
      }
    });
    await t.test('persisted markup stays text in admin list and detail; malformed phone is rejected',async()=>{
      const payload={name:'<img src=x onerror="window.__qaXss=1">',address:'<svg onload="window.__qaXss=1"></svg> QA address',note:'</p><img src=x onerror="window.__qaXss=1"><p>QA note'};
      assert.equal((await request('/api/orders',draft({phone:'"><svg onload=1>'}),customerCookie)).status,400);
      const created=await request('/api/orders',draft(payload),customerCookie);assert.equal(created.status,201);
      const dom=new JSDOM(await readFile(new URL('../admin/index.html',import.meta.url),'utf8'),{url:origin+'/admin#orders',runScripts:'dangerously'});
      const previous=new Map(['window','document','history'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
      try{
        for(const key of previous.keys())Object.defineProperty(globalThis,key,{value:dom.window[key],configurable:true,writable:true});
        dom.window.__qaXss=0;
        dom.window.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
        dom.window.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');this.dispatchEvent(new dom.window.Event('close'));};
        const admin=initAdminOrders({api:async route=>{const r=await request(route);assert.equal(r.status,200);return r.data;},refreshProducts:async()=>{}});
        await admin.refresh();
        const list=document.querySelector('#orders-table');assert.ok(list.textContent.includes(payload.name));
        document.querySelector(`[data-order="${created.data.order.id}"]`).click();
        const detail=document.querySelector('#order-detail-content');
        assert.equal(document.querySelector('#order-detail').open,true);
        for(const value of Object.values(payload))assert.ok(detail.textContent.includes(value));
        for(const root of [list,detail]){
          assert.equal(root.querySelectorAll('script,img,svg,[onerror],[onload]').length,0);
          root.querySelectorAll('*').forEach(el=>{el.dispatchEvent(new dom.window.Event('error'));el.dispatchEvent(new dom.window.Event('load'));});
        }
        assert.equal(dom.window.__qaXss,0);admin.clear();
      }finally{
        dom.window.close();for(const[key,descriptor]of previous)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];
      }
    });
  }finally{
    await app.close();assert.equal(path.dirname(directory),path.resolve(os.tmpdir()));assert.ok(path.basename(directory).startsWith('anh-open-items-'));
    await rm(directory,{recursive:true,force:true});
  }
});
