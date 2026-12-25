import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { JSDOM } from 'jsdom';
import { createStoreServer } from '../server.mjs';

test('DOM integration: admin operations/reports, customer profile and storefront checkout',async t=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'anh-interface-test-'));
  const app=createStoreServer({dataDir:directory,mailOptions:{env:{}},bankTransfer:{bank:'Test Bank',account:'TEST-ONLY',holder:'TEST STORE'}});
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${app.server.address().port}`;
  const nativeFetch=globalThis.fetch,nativeTimeout=globalThis.setTimeout,nativeInterval=globalThis.setInterval;
  const timers=new Set(),intervals=new Set(),errors=[];let dom,cookies=new Map();
  async function request(route,body,method=body===undefined?'GET':'POST'){
    const response=await nativeFetch(base+route,{method,headers:{Origin:base,Cookie:[...cookies].map(([k,v])=>`${k}=${v}`).join('; '),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});
    const cookie=response.headers.get('set-cookie');if(cookie){const [key,...rest]=cookie.split(';')[0].split('=');cookies.set(key,rest.join('='));}
    return{status:response.status,data:await response.json()};
  }
  const seedAdmin=await request('/api/admin/setup',{name:'Admin',email:'admin@example.test',password:'Admin-Test-4821'});assert.equal(seedAdmin.status,201);const adminCookies=new Map(cookies);cookies.clear();
  await request('/api/account/register',{name:'Khách DOM',email:'dom@example.test',password:'Customer-Test-4821'});const customerCookies=new Map(cookies);
  const p=app.store.get('tee-essential');
  const seeded=(await request('/api/orders',{requestKey:randomUUID(),customer:{name:'Khách DOM',phone:'0912345678',address:'12 Đường kiểm thử, Thành phố thử'},payment:'cod',coupon:'',expectedTotal:p.price+30000,items:[{id:p.id,size:p.sizes[0],color:p.colors[0],quantity:1}]})).data.order;
  const $=selector=>document.querySelector(selector);
  const submit=form=>form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
  async function waitFor(predicate,label){for(let i=0;i<150;i++){if(errors.length)throw errors[0];if(predicate())return;await new Promise(r=>nativeTimeout(r,20));}throw new Error(`Timed out: ${label}`);}
  function closeDOM(){for(const id of timers)clearTimeout(id);for(const id of intervals)clearInterval(id);timers.clear();intervals.clear();dom?.window.close();}
  async function mount(file,url){
    closeDOM();dom=new JSDOM(await readFile(new URL(`../${file}`,import.meta.url),'utf8'),{url:base+url,pretendToBeVisual:true});
    for(const key of ['window','document','location','history','localStorage','sessionStorage','FormData','HTMLImageElement','CustomEvent'])Object.defineProperty(globalThis,key,{value:key==='window'?dom.window:dom.window[key],writable:true,configurable:true});
    globalThis.confirm=()=>true;globalThis.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
    dom.window.HTMLElement.prototype.scrollIntoView=function(){};dom.window.HTMLElement.prototype.scrollBy=function(){};
    dom.window.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};dom.window.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');this.dispatchEvent(new dom.window.Event('close'));};
    globalThis.setTimeout=(...args)=>{const id=nativeTimeout(...args);timers.add(id);return id;};globalThis.setInterval=(...args)=>{const id=nativeInterval(...args);intervals.add(id);return id;};
    dom.window.addEventListener('error',event=>errors.push(event.error));
    globalThis.fetch=async(url,options={})=>{
      const response=await nativeFetch(new URL(url,base),{...options,headers:{...options.headers,Origin:base,Cookie:[...cookies].map(([k,v])=>`${k}=${v}`).join('; ')}});
      const cookie=response.headers.get('set-cookie');if(cookie){const[key,...rest]=cookie.split(';')[0].split('=');cookies.set(key,rest.join('='));}return response;
    };
  }
  try{
    await t.test('administrator loads orders, records shipment/payment, opens CSV report and switches views',async()=>{
      cookies=new Map(adminCookies);await mount('admin/index.html','/admin#orders');await import('../src/admin.js');
      await waitFor(()=>$('#orders-table [data-order]'),'order list');assert.equal($('#orders-view').hidden,false);
      $('#orders-table [data-order]').click();assert.equal($('#order-detail').open,true);
      const shipping=$('[data-operation="shipping"]');assert.ok(shipping);shipping.elements.carrier.value='DOM Carrier';shipping.elements.trackingCode.value='DOM-001';shipping.elements.actualCost.value='25000';submit(shipping);
      await waitFor(()=>$('#order-detail-content [name=trackingCode]')?.value==='DOM-001'&&$('[data-operation="shipping"]')!==shipping,'shipment save');
      const payment=$('[data-operation="payment"]');payment.elements.amount.value=String(seeded.total);submit(payment);
      await waitFor(()=>!$('[data-operation="payment"]'),'record payment');
      $('#close-order-detail').click();$('#reports-nav').click();await waitFor(()=>$('#report-metrics').children.length===8,'report metrics');
      assert.equal($('#reports-view').hidden,false);assert.match($('#report-export').getAttribute('href'),/reports\.csv\?from=/);
      $('#products-nav').click();assert.equal($('#reports-view').hidden,true);assert.equal($('#products-view').hidden,false);
      $('#logout').click();await waitFor(()=>!$('#auth-view').hidden,'logout');
    });
    await t.test('customer can edit profile, save a default address and reach recovery form',async()=>{
      cookies=new Map(customerCookies);await mount('account/index.html','/account');await import('../src/account.js');
      await waitFor(()=>$('#profile-form'),'customer profile');const profile=$('#profile-form');profile.elements.name.value='Khách đã sửa';profile.elements.phone.value='0912345678';submit(profile);
      await waitFor(()=>$('#customer-name').textContent==='Khách đã sửa','profile save');
      const address=$('#address-form');for(const[key,value]of Object.entries({label:'Nhà',name:'Người nhận DOM',phone:'0912345678',address:'123 Đường mẫu, Thành phố kiểm thử'}))address.elements[key].value=value;address.elements.isDefault.checked=true;submit(address);
      await waitFor(()=>$('.saved-addresses').textContent.includes('123 Đường mẫu, Thành phố kiểm thử'),'saved address');assert.match($('.saved-addresses').textContent,/Mặc định/);
      $('#send-verification').click();await waitFor(()=>$('#profile-result').textContent.includes('Chưa thể gửi email'),'unconfigured email feedback');
      $('#customer-logout').click();await waitFor(()=>!$('#account-auth').hidden,'customer logout');$('#forgot-password').click();assert.equal($('#account-recovery').hidden,false);assert.ok($('#recovery-form [name=email]'));
      const login=await request('/api/account/login',{email:'dom@example.test',password:'Customer-Test-4821'});assert.equal(login.status,200);customerCookies.clear();for(const entry of cookies)customerCookies.set(...entry);
    });
    await t.test('checkout fills saved address, supports configured bank payment, persists and reorders',async()=>{
      cookies=new Map(customerCookies);await mount('index.html','/');localStorage.setItem('anh-store:cart:v1',JSON.stringify([{id:p.id,size:p.sizes[0],color:p.colors[0],quantity:1}]));
      await import('../src/app.js');$('#cart-button').click();$('#checkout-button').click();await waitFor(()=>$('#checkout-form [name=savedAddress]'),'saved address checkout');
      const form=$('#checkout-form');assert.equal(form.elements.address.value,'123 Đường mẫu, Thành phố kiểm thử');assert.equal(form.elements.email.value,'dom@example.test');
      const bank=form.querySelector('[name=payment][value=bank_transfer]');assert.ok(bank);bank.checked=true;submit(form);
      await waitFor(()=>$('#success-orders'),'order confirmation');assert.match($('#info-content').textContent,/TEST-ONLY/);assert.match($('#info-content').textContent,/Cửa hàng đã nhận đơn/);
      $('#success-orders').click();await waitFor(()=>$('#info-content [data-reorder]'),'order history');
      const card=$('#info-content .order-history-card');assert.ok(card.querySelector('[data-cancel-order]'));
      card.querySelector('[data-cancel-order]').click();
      await waitFor(()=>$('#info-content .order-history-card .order-status')?.textContent==='Đã hủy','customer cancellation');
      assert.equal($('#info-content .order-history-card').querySelector('[data-cancel-order]'),null);
      assert.equal($('#info-content .order-history-card').querySelector('.qr-notice'),null);
      $('#info-content [data-reorder]').click();await waitFor(()=>$('#cart-dialog').open,'authenticated reorder');assert.ok(JSON.parse(localStorage.getItem('anh-store:cart:v1')).length>0);
    });
    await t.test('guest and admin-only sessions cannot add, increase, reorder or check out; customers can add',async()=>{
      const redirects=[];globalThis.location={assign:url=>redirects.push(url)};
      const originalCart=localStorage.getItem('anh-store:cart:v1');
      async function redirected(action){const count=redirects.length;action();await waitFor(()=>redirects.length>count,'customer login redirect');assert.equal(redirects.at(-1),'/account?next=shopping');assert.equal(localStorage.getItem('anh-store:cart:v1'),originalCart);}
      cookies.clear();
      await redirected(()=>$('#cart-content [data-cart-plus]').click());
      await redirected(()=>$('#checkout-button').click());
      await redirected(()=>document.dispatchEvent(new CustomEvent('store:reorder',{detail:[{id:p.id,size:p.sizes[0],color:p.colors[0],quantity:1}]})));
      $('#cart-dialog').close();
      const card=$(`#product-grid [data-product="${p.id}"]`);
      await redirected(()=>card.querySelector('[data-quick-toggle]').click());
      assert.equal(card.querySelector('.quick-add-panel').hidden,true);
      cookies=new Map(adminCookies);
      await request('/api/admin/login',{email:'admin@example.test',password:'Admin-Test-4821'});
      assert.equal((await request('/api/admin/session')).data.authenticated,true);
      await redirected(()=>card.querySelector('[data-quick-toggle]').click());
      cookies=new Map(customerCookies);
      card.querySelector('[data-quick-toggle]').click();await waitFor(()=>!card.querySelector('.quick-add-panel').hidden,'customer quick add');
      cookies.clear();
      await redirected(()=>card.querySelector('[data-quick-size]:not(:disabled)').click());
      card.querySelector('[data-open]').click();
      await redirected(()=>$('#add-to-cart').click());
      const workingFetch=globalThis.fetch;
      globalThis.fetch=async(url,options)=>url==='/api/account/session'?new Response('{}',{status:503}):workingFetch(url,options);
      $('#add-to-cart').click();await waitFor(()=>$('#toast').textContent.includes('Chưa kiểm tra được'),'session outage feedback');
      assert.equal(localStorage.getItem('anh-store:cart:v1'),originalCart);globalThis.fetch=workingFetch;
      cookies=new Map(customerCookies);
      const countBefore=Number($('#cart-count').textContent);
      $('#add-to-cart').click();
      await waitFor(()=>!$('#product-size-error').hidden,'inline size validation');
      assert.equal($('#product-size-error').closest('dialog'),$('#product-dialog'));
      assert.match($('#product-size-error').textContent,/chọn size/);
      assert.equal($('#product-size-error').getAttribute('role'),'alert');
      assert.equal(document.activeElement,$('[data-product-size]:not(:disabled)'));
      assert.equal(document.activeElement.getAttribute('aria-describedby'),'product-size-error');
      assert.equal($('#toast').classList.contains('visible'),false);
      assert.equal($('#product-dialog').open,true);
      assert.equal(Number($('#cart-count').textContent),countBefore);
      assert.equal(localStorage.getItem('anh-store:cart:v1'),originalCart);
      $('[data-product-size]:not(:disabled)').click();
      assert.equal($('#product-size-error').hidden,true);
      assert.equal($('#product-size-choices').classList.contains('needs-size'),false);
      assert.equal($('[data-product-size][aria-describedby]'),null);
      $('#add-to-cart').click();
      await waitFor(()=>Number($('#cart-count').textContent)===countBefore+1,'customer detail add');
      assert.equal($('#cart-dialog').open,false);
      assert.equal($('#product-dialog').open,false);
      assert.match($('#toast').textContent,/Đã thêm vào giỏ hàng/);
      assert.ok($('#toast').textContent.includes(p.name));
      assert.ok($('#cart-button').classList.contains('cart-added'));
      assert.notEqual(localStorage.getItem('anh-store:cart:v1'),originalCart);
      card.querySelector('[data-quick-size]:not(:disabled)').click();
      await waitFor(()=>Number($('#cart-count').textContent)===countBefore+2,'customer quick size add');
      assert.equal($('#cart-dialog').open,false);
      assert.ok($('#toast').classList.contains('visible'));
      assert.equal($('#toast').querySelectorAll('[data-view-cart]').length,1);
      assert.match($('#toast [data-view-cart]').textContent,new RegExp(`\\(${countBefore+2}\\)`));
      $('#toast [data-view-cart]').focus();$('#toast [data-view-cart]').click();
      assert.equal($('#cart-dialog').open,true);
      assert.equal($('#toast').classList.contains('visible'),false);
      $('#cart-dialog [data-close]').click();
      assert.equal(document.activeElement,$('#cart-button'));
    });
    await t.test('price conflicts refresh the cart, preserve customer fields and require reconfirmation',async()=>{
      const nativeLocation=globalThis.location;globalThis.location=dom.window.location;
      cookies=new Map(customerCookies);$('#cart-button').click();$('#checkout-button').click();await waitFor(()=>$('#checkout-dialog').open,'checkout before price change');
      const initial=app.store.get(p.id),orderCount=app.store.db.prepare('SELECT COUNT(*) n FROM orders').get().n;
      app.store.save({...initial,price:initial.price+1000},initial.version);
      const form=$('#checkout-form');form.elements.name.value='Khách giữ thông tin';form.elements.phone.value='0912345678';form.elements.address.value='123 Địa chỉ nhập tay để giữ lại';submit(form);
      await waitFor(()=>$('#cart-dialog').open&&!$('#checkout-dialog').open,'cart refresh after 409');
      assert.equal(app.store.db.prepare('SELECT COUNT(*) n FROM orders').get().n,orderCount);
      assert.ok($('#cart-content').textContent.includes(new Intl.NumberFormat('vi-VN',{style:'currency',currency:'VND'}).format(initial.price+1000)));
      $('#checkout-button').click();await waitFor(()=>$('#checkout-dialog').open,'checkout after repricing');
      const retry=$('#checkout-form');assert.equal(retry.elements.name.value,'Khách giữ thông tin');assert.equal(retry.elements.address.value,'123 Địa chỉ nhập tay để giữ lại');
      submit(retry);await waitFor(()=>$('#success-orders')&&$('#info-dialog').open,'confirmed at new price');
      await waitFor(()=>!retry.querySelector('[type="submit"]').disabled,'post-order catalog refresh');
      assert.equal(app.store.db.prepare('SELECT COUNT(*) n FROM orders').get().n,orderCount+1);
      globalThis.location=nativeLocation;
    });
    await t.test('logout after checkout opens redirects at submit without guest order or cart loss',async()=>{
      const redirects=[];globalThis.location={assign:url=>redirects.push(url)};
      document.querySelectorAll('dialog[open]').forEach(d=>d.close());
      const card=$(`#product-grid [data-product="${p.id}"]`);card.querySelector('[data-quick-toggle]').click();await waitFor(()=>!card.querySelector('.quick-add-panel').hidden,'quick panel');card.querySelector('[data-quick-size]:not(:disabled)').click();await waitFor(()=>$('#toast [data-view-cart]'),'added feedback');$('#toast [data-view-cart]').click();await waitFor(()=>$('#cart-dialog').open,'cart');
      $('#checkout-button').click();await waitFor(()=>$('#checkout-dialog').open,'checkout');
      const before=localStorage.getItem('anh-store:cart:v1'),count=app.store.db.prepare('SELECT COUNT(*) n FROM orders').get().n;
      const form=$('#checkout-form');form.elements.name.value='Khách QA';form.elements.phone.value='0912345678';form.elements.address.value='123 Đường kiểm thử, Thành phố mẫu';
      await request('/api/account/logout',{});submit(form);await waitFor(()=>redirects.length>0,'session expiry redirect');
      assert.equal(redirects[0],'/account?next=shopping');assert.equal(localStorage.getItem('anh-store:cart:v1'),before);assert.equal(app.store.db.prepare('SELECT COUNT(*) n FROM orders').get().n,count);
    });
    await t.test('filter drawer combines size, color and price, clears selections and restores focus',async()=>{
      document.querySelectorAll('dialog[open]').forEach(d=>d.close());
      $('#filter-toggle').focus();
      $('#filter-toggle').click();
      assert.equal($('#filter-dialog').open,true);
      assert.equal($('#filter-toggle').getAttribute('aria-expanded'),'true');
      const size=$(`#size-filters [data-size-filter="${p.sizes[0]}"]`);
      const color=$(`#color-filters [data-color-filter="${p.colors[0]}"]`);
      size.click();color.click();
      assert.equal(size.getAttribute('aria-pressed'),'true');
      assert.equal(color.getAttribute('aria-pressed'),'true');
      assert.ok(color.textContent.trim());
      $('#price-filter').value='over400';$('#price-filter').dispatchEvent(new window.Event('change',{bubbles:true}));
      assert.equal($('#filter-count').textContent,'(3)');
      const cards=[...document.querySelectorAll('#product-grid [data-product]')];
      for(const card of cards){const product=app.store.get(card.dataset.product);assert.ok(product.price>400000);assert.ok(product.sizes.includes(p.sizes[0]));assert.ok(product.colors.includes(p.colors[0]));}
      assert.equal($('#filter-apply').textContent,`Xem ${cards.length} sản phẩm`);
      $('#filter-apply').click();assert.equal($('#filter-dialog').open,false);
      assert.equal(document.activeElement,$('#filter-toggle'));
      $('#filter-toggle').click();assert.equal(size.getAttribute('aria-pressed'),'true');
      $('#reset-filters').click();assert.equal($('#filter-count').textContent,'');
      assert.equal($('#active-filters').children.length,0);assert.equal($('#price-filter').value,'all');
      assert.ok($('#product-grid [data-product]'));
      $('#filter-dialog [aria-label="Đóng bộ lọc"]').click();
      assert.equal($('#filter-toggle').getAttribute('aria-expanded'),'false');
      assert.equal($('#filter-dialog').open,false);
    });
    for(const mode of ['login','register']) await t.test(`${mode} returns to shopping and keeps destination when switching tabs`,async()=>{
      cookies.clear();await mount('account/index.html','/account?next=shopping');
      const redirects=[];globalThis.location={search:'?next=shopping',hash:'',assign:url=>redirects.push(url)};
      await import(`../src/account.js?return-test=${mode}`);
      $('#register-tab').click();assert.equal(new URL(dom.window.location.href).searchParams.get('next'),'shopping');
      if(mode==='login')$('#login-tab').click();
      assert.equal(new URL(dom.window.location.href).searchParams.get('next'),'shopping');
      const form=$('#customer-form');form.elements.name.value='Khách đăng ký';form.elements.email.value=mode==='login'?'dom@example.test':'return@example.test';form.elements.password.value='Customer-Test-4821';form.elements.confirm.value='Customer-Test-4821';submit(form);
      await waitFor(()=>redirects.length===1,'return after authentication');assert.equal(redirects[0],'/#products');
    });
    await t.test('arbitrary return URLs never redirect outside the store',async()=>{
      await mount('account/index.html','/account?next=https://example.test');
      const redirects=[];globalThis.location={search:'?next=https://example.test',hash:'',assign:url=>redirects.push(url)};
      await import('../src/account.js?return-test=external');await waitFor(()=>!$('#customer-profile').hidden,'normal account profile');assert.deepEqual(redirects,[]);
    });
    assert.equal(errors.length,0);
  }finally{
    closeDOM();globalThis.fetch=nativeFetch;globalThis.setTimeout=nativeTimeout;globalThis.setInterval=nativeInterval;
    await app.close();const resolved=path.resolve(directory);if(path.dirname(resolved)===path.resolve(os.tmpdir())&&path.basename(resolved).startsWith('anh-interface-test-'))await rm(resolved,{recursive:true,force:true});
  }
});
