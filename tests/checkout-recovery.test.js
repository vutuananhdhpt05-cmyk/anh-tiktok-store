import {createStoreServer} from '../server.mjs';
import {readFile,writeFile,mkdtemp} from 'node:fs/promises';
import path from 'node:path';
import {JSDOM} from 'jsdom';
import assert from 'node:assert/strict';
import test from 'node:test';
import os from 'node:os';
import {rm} from 'node:fs/promises';

test('checkout recovery regressions', async t=>{
const fixture=await mkdtemp(path.join(os.tmpdir(),'anh-checkout-recovery-'));
const app=createStoreServer({dataDir:fixture,mailOptions:{env:{}}});
await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${app.server.address().port}`,nf=globalThis.fetch,nt=globalThis.setTimeout,ni=globalThis.setInterval;
let cookies=new Map(),dom,sequence=0,dropNext=false,failCatalog=false,requests=[];const timers=[],intervals=[],results=[];
const credentials=email=>({name:email.startsWith('a@')?'Khách QA A':'Khách QA B',email,password:'QA-Disposable-4821'});
const cookieHeader=()=>[...cookies].map(([k,v])=>`${k}=${v}`).join('; ');
function remember(r){for(const c of r.headers.getSetCookie()){const [k,...v]=c.split(';')[0].split('=');cookies.set(k,v.join('='));}}
async function req(route,body,method=body===undefined?'GET':'POST'){const r=await nf(base+route,{method,headers:{Origin:base,Cookie:cookieHeader(),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});remember(r);return{status:r.status,data:await r.json()};}
const count=()=>app.store.db.prepare('SELECT COUNT(*) n FROM orders').get().n;
const $=s=>document.querySelector(s),submit=f=>f.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
async function wait(fn,label){for(let i=0;i<200;i++){if(fn())return;await new Promise(r=>nt(r,15));}throw new Error('Timed out: '+label);}
function closeDOM(){timers.splice(0).forEach(clearTimeout);intervals.splice(0).forEach(clearInterval);dom?.window.close();}
async function mount(file='index.html',storage={}){
 closeDOM();dom=new JSDOM(await readFile(file,'utf8'),{url:base+(file==='index.html'?'/':'/account'),pretendToBeVisual:true});
 for(const key of ['window','document','location','history','localStorage','sessionStorage','FormData','HTMLImageElement','CustomEvent'])Object.defineProperty(globalThis,key,{value:key==='window'?dom.window:dom.window[key],writable:true,configurable:true});
 for(const [k,v]of Object.entries(storage.local||{}))localStorage.setItem(k,v);for(const[k,v]of Object.entries(storage.session||{}))sessionStorage.setItem(k,v);
 globalThis.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});globalThis.confirm=()=>true;
 dom.window.HTMLElement.prototype.scrollIntoView=function(){};dom.window.HTMLElement.prototype.scrollBy=function(){};
 dom.window.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};dom.window.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');};
 globalThis.setTimeout=(...args)=>{const id=nt(...args);timers.push(id);return id;};globalThis.setInterval=(...args)=>{const id=ni(...args);intervals.push(id);return id;};
 globalThis.fetch=async(url,options={})=>{
  if(failCatalog&&url==='/api/products')throw new TypeError('QA simulated catalog connection loss');
  const r=await nf(new URL(url,base),{...options,headers:{...options.headers,Origin:base,Cookie:cookieHeader()}});remember(r);
  requests.push({path:String(url),method:options.method||'GET',status:r.status});
  if(dropNext&&url==='/api/orders'&&options.method==='POST'){dropNext=false;await r.text();throw new TypeError('QA simulated lost response after server commit');}return r;
 };
 await import(`../src/${file==='index.html'?'app':'account'}.js?qaFollowup=${++sequence}`);
}
const snapshot=()=>({local:Object.fromEntries(Object.keys(localStorage).map(k=>[k,localStorage.getItem(k)])),session:Object.fromEntries(Object.keys(sessionStorage).map(k=>[k,sessionStorage.getItem(k)]))});
async function login(email='a@example.test'){const r=await req('/api/account/login',credentials(email));assert.equal(r.status,200);}
async function startCart(quantity=1){await login();await mount('index.html',{local:{'anh-store:cart:v1':JSON.stringify([{id:'tee-essential',color:'black',size:'M',quantity}])}});$('#cart-button').click();$('#checkout-button').click();await wait(()=>$('#checkout-form')?.elements.name.value,'checkout loaded');const f=$('#checkout-form');f.elements.name.value='Khách QA A';f.elements.phone.value='0912345678';f.elements.address.value='123 Đường QA A, Thành phố mẫu';return f;}
async function record(id,name,expected,work){await t.test(id+' '+name,async()=>{const result=await work();assert.equal(result.status,'Pass',JSON.stringify(result));});}
try{
 await req('/api/account/register',credentials('a@example.test'));await req('/api/account/register',credentials('b@example.test'));
 let p=app.store.get('tee-essential');p.stock.black.M=200;app.store.save(p,p.version);
 await record('EX-01','Mất phản hồi, gửi lại ngay trong cùng checkout','Chỉ tạo một đơn; dùng lại request key',async()=>{
  const f=await startCart(),before=count();dropNext=true;submit(f);await wait(()=>$('#checkout-error').textContent.includes('Chưa nhận'),'lost response');submit(f);await wait(()=>$('#success-orders'),'retry confirmation');return{status:count()-before===1?'Pass':'Fail',actual:{created:count()-before,postStatuses:requests.filter(r=>r.path==='/api/orders').slice(-2).map(r=>r.status)}};
 });
 await record('EX-02','Mất phản hồi, ghé trang tài khoản rồi quay lại gửi đơn','Giữ retry key để không tạo đơn trùng',async()=>{
  const f=await startCart(),before=count();dropNext=true;submit(f);await wait(()=>$('#checkout-error').textContent.includes('Chưa nhận'),'lost response');
  const saved=snapshot(),pendingBefore=Object.keys(sessionStorage).some(k=>k.startsWith('anh-store:pending-order:'));
  await mount('account/index.html',saved);await wait(()=>!$('#customer-profile').hidden,'profile');const pendingAfter=Object.keys(sessionStorage).some(k=>k.startsWith('anh-store:pending-order:'));
  assert.ok(pendingBefore&&pendingAfter);
  const afterAccount=snapshot();await mount('index.html',afterAccount);$('#cart-button').click();$('#checkout-button').click();await wait(()=>$('#checkout-form')?.elements.name.value,'checkout again');
  const retry=$('#checkout-form');retry.elements.name.value='Khách QA A';retry.elements.phone.value='0912345678';retry.elements.address.value='123 Đường QA A, Thành phố mẫu';submit(retry);await wait(()=>$('#success-orders'),'second confirmation');
  const recent=app.store.db.prepare('SELECT body FROM orders ORDER BY rowid DESC LIMIT 2').all().map(r=>JSON.parse(r.body));
  return{status:count()-before===1?'Pass':'Fail',actual:{created:count()-before,pendingBefore,pendingAfter,sameItems:JSON.stringify(recent[0].items)===JSON.stringify(recent[1].items),sameCustomer:JSON.stringify(recent[0].customer)===JSON.stringify(recent[1].customer),sameTotal:recent[0].total===recent[1].total}};
 });
 await record('EX-03','Đổi từ tài khoản A sang B khi checkout A còn mở','Yêu cầu xác nhận tài khoản mới, không lưu dữ liệu giao hàng A vào lịch sử B',async()=>{
  const f=await startCart(),before=count();await req('/api/account/logout',{});await login('b@example.test');submit(f);await wait(()=>$('#success-orders')||$('#checkout-error')?.textContent,'checkout after account switch');
  const history=(await req('/api/orders')).data.orders,newest=history[0];
  assert.equal(count(),before);
  assert.equal(f.elements.address.value,'');assert.equal(f.elements.email.value,'');
  $('#checkout-dialog').close();$('#cart-button').click();$('#checkout-button').click();
  await wait(()=>$('#checkout-form')!==f&&$('#checkout-form')?.elements.email.value==='b@example.test','new customer checkout');
  assert.equal($('#checkout-form').elements.address.value,'');
  return{status:count()===before?'Pass':'Fail',actual:{created:count()-before,currentAccount:'b@example.test',nameInBHistory:newest?.customer.name,emailInBHistory:newest?.customer.email,addressInBHistory:newest?.customer.address}};
 });
 await record('EX-04','Giỏ giữ giới hạn 99 với tồn 200','Chặn tăng quá giới hạn trước checkout',async()=>{
  await startCart(99);$('#checkout-dialog').close();$('#cart-button').click();
  const plus=$('#cart-content [data-cart-plus]');assert.equal(plus.disabled,true);plus.click();
  assert.equal(JSON.parse(localStorage.getItem('anh-store:cart:v1'))[0].quantity,99);
  return {status:'Pass'};
 });
 await record('EX-05','Mất kết nối tải catalog sau xung đột giá','Giữ form/giỏ, báo lỗi tải lại, không tạo đơn',async()=>{
  const f=await startCart(),before=count(),cart=localStorage.getItem('anh-store:cart:v1');let p=app.store.get('tee-essential');app.store.save({...p,price:p.price+1000},p.version);failCatalog=true;submit(f);await wait(()=>$('#checkout-error').textContent.includes('Chưa tải'),'refresh failure');
  const actual={checkoutOpen:$('#checkout-dialog').open,cartUnchanged:cart===localStorage.getItem('anh-store:cart:v1'),created:count()-before,error:$('#checkout-error').textContent};failCatalog=false;return{status:actual.checkoutOpen&&actual.cartUnchanged&&actual.created===0?'Pass':'Fail',actual};
 });
 await record('EX-06','Hết hàng khi khách đang ở checkout','Không tạo đơn; về giỏ, loại biến thể hết hàng',async()=>{
  const f=await startCart(),before=count();let p=app.store.get('tee-essential');p.stock.black.M=0;app.store.save(p,p.version);submit(f);await wait(()=>$('#cart-dialog').open,'empty cart');return{status:count()===before&&JSON.parse(localStorage.getItem('anh-store:cart:v1')).length===0?'Pass':'Fail',actual:{created:count()-before,cart:JSON.parse(localStorage.getItem('anh-store:cart:v1')),message:$('#cart-content').textContent}};
 });
 await record('EX-07','Hủy món cuối cùng và đặt lại với địa chỉ tự lưu','Tải tồn kho đã hoàn, tự điền đúng thông tin tài khoản B',async()=>{
  await login('b@example.test');
  const p=app.store.get('tee-essential');p.stock.black.M=1;app.store.save(p,p.version);
  const delivery={name:'Người nhận B',phone:'0987654321',address:'456 Địa chỉ khách B, Thành phố mẫu'};
  const placed=await req('/api/orders',{requestKey:crypto.randomUUID(),customer:delivery,payment:'cod',items:[{id:p.id,color:'black',size:'M',quantity:1}],expectedTotal:p.price+30000});
  assert.equal(placed.status,201);assert.equal(app.store.get(p.id).stock.black.M,0);
  await mount('index.html');$('#footer-orders').click();await wait(()=>$('#info-content [data-cancel-order]'),'cancel action');
  $('#info-content [data-cancel-order]').click();await wait(()=>$('#info-content .order-status')?.textContent==='Đã hủy','cancelled order');
  $('#info-content [data-reorder]').click();await wait(()=>$('#cart-dialog').open,'reorder after restock');
  assert.deepEqual(JSON.parse(localStorage.getItem('anh-store:cart:v1')),[{id:p.id,size:'M',color:'black',quantity:1}]);
  $('#checkout-button').click();await wait(()=>$('#checkout-form [name=savedAddress]'),'automatic saved address');
  for(const [key,value]of Object.entries(delivery))assert.equal($('#checkout-form').elements[key].value,value);
  assert.equal($('#checkout-form').elements.email.value,'b@example.test');
  const before=count();submit($('#checkout-form'));await wait(()=>$('#success-orders'),'new reordered order');assert.equal(count(),before+1);
  return{status:'Pass'};
 });
}finally{closeDOM();globalThis.fetch=nf;globalThis.setTimeout=nt;globalThis.setInterval=ni;await app.close();assert.equal(path.dirname(fixture),path.resolve(os.tmpdir()));assert.ok(path.basename(fixture).startsWith('anh-checkout-recovery-'));await rm(fixture,{recursive:true,force:true});}

});
