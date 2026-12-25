import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { answerChat } from '../backend/chat.mjs';
import { createStoreServer } from '../server.mjs';
import { products } from '../src/data.js';

test('chat finds live matching variants, keeps follow-up criteria and resets', () => {
  const catalog = structuredClone(products);
  const first = answerChat({message:'Tìm áo thun nam dưới 300k'},catalog);
  assert.ok(first.products.length); assert.equal(first.context.maxPrice,300000);
  assert.ok(first.products.every(p => p.price <= 300000 && /thun/i.test(p.name)));
  const follow = answerChat({message:'màu đen size M',context:first.context},catalog);
  assert.ok(follow.products.length); assert.equal(follow.context.term,'thun');
  assert.ok(follow.products.every(p => p.variants.every(v => v === 'Đen / M')));
  assert.ok(follow.products.every(p => p.image.includes('-black') && p.selection.color === 'black' && p.selection.size === 'M'));
  const impossible=answerChat({message:'dưới 10k',context:follow.context},catalog);
  assert.equal(impossible.products.length,0);assert.match(impossible.text,/chưa có/);
  const broaden=answerChat({message:'Bỏ giới hạn giá',context:impossible.context},catalog);
  assert.ok(broaden.products.length);assert.equal(broaden.context.maxPrice,undefined);
  assert.deepEqual(answerChat({message:'Bắt đầu lại',context:follow.context},catalog).context,{});
  const selected=catalog.find(p=>p.id===first.products[0].id);selected.active=false;
  assert.ok(!answerChat({message:'Tìm áo thun nam dưới 300k'},catalog).products.some(p=>p.id===selected.id));
  selected.active=true;selected.stock=Object.fromEntries(selected.colors.map(c=>[c,Object.fromEntries(selected.sizes.map(s=>[s,0]))]));
  assert.ok(!answerChat({message:'Tìm áo thun nam dưới 300k'},catalog).products.some(p=>p.id===selected.id));
});

test('chat distinguishes Vietnamese search words from new colors and accepts numeric sizes', () => {
  assert.equal(answerChat({message:'Tìm áo thun'},products).context.color,undefined);
  assert.equal(answerChat({message:'Tìm đồ nam'},products).context.color,undefined);
  const catalog=[{...products[0],colors:['purple','red'],sizes:['29'],photo:true,imageVariants:{purple:{front:'assets/test-purple.jpg'},red:{front:'assets/test-red.jpg'}}}];
  const reply=answerChat({message:'áo thun tím size 29'},catalog);
  assert.equal(reply.context.color,'purple');assert.equal(reply.context.size,'29');assert.equal(reply.products.length,1);
  assert.equal(answerChat({message:'màu đỏ size 29'},catalog).context.color,'red');
});

test('chat gives bounded size advice, real descriptions and honest service limitations', () => {
  assert.equal(answerChat({message:'170cm 65kg'},products).context.size,'L');
  assert.equal(answerChat({message:'1m70 65kg'},products).context.size,'L');
  assert.equal(answerChat({message:'1m7 65kg'},products).context.size,'L');
  assert.match(answerChat({message:'150cm 90kg'},products).text,/chưa thể chốt size/);
  const detail=answerChat({message:products[0].name},products);
  assert.match(detail.text,/cotton/);assert.equal(detail.context.productId,products[0].id);
  const variants=answerChat({message:'Còn size nào?',context:detail.context},products);
  assert.ok(variants.products[0].variants.length);assert.doesNotMatch(variants.text,/chiều cao/);
  assert.match(answerChat({message:'Chuyển khoản'},products).text,/chưa được cấu hình/);
  assert.match(answerChat({message:'Chuyển khoản'},products,{bankTransfer:{bank:'Bank'}}).text,/thủ công/);
  assert.equal(answerChat({message:'Đơn hàng của tôi'},products).actions[0].type,'orders');
  assert.match(answerChat({message:'Gặp nhân viên'},products).text,/chưa thể chuyển/);
  assert.match(answerChat({message:'giao hàng bao lâu'},products).text,/chưa có lịch giao/);
  assert.match(answerChat({message:'mật khẩu của tôi'},products).text,/không cần gửi/);
  assert.match(answerChat({message:'viết bài văn giúp tôi'},products).text,/chưa hiểu rõ/);
  assert.throws(()=>answerChat({message:'a'.repeat(601)},products));
});

test('chat API reads current catalog, limits inputs and never accesses private records', async () => {
  const directory=await mkdtemp(path.join(os.tmpdir(),'anh-chat-test-'));
  const app=createStoreServer({dataDir:directory,mailOptions:{env:{}}});
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${app.server.address().port}`;
  async function send(body,origin=base) { const response=await fetch(base+'/api/chat',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}); return {status:response.status,body:await response.json()}; }
  try {
    assert.equal((await send({message:'Tìm áo'},'https://example.test')).status,403);
    assert.equal((await send({message:123})).status,400);
    assert.equal((await send({message:'x'.repeat(601)})).status,400);
    const before=(await send({message:'Tìm áo thun dưới 300k'})).body;
    assert.ok(before.products.length);
    const p=app.store.get(before.products[0].id);app.store.save({...p,price:900000},p.version);
    const after=(await send({message:'Tìm áo thun dưới 300k',context:{admin:true,customerId:'someone'}})).body;
    assert.ok(!after.products.some(item=>item.id===p.id));assert.equal(after.context.admin,undefined);
    const order=(await send({message:'Đơn hàng của tôi'})).body;
    assert.equal(order.actions[0].type,'orders');assert.equal(order.orders,undefined);
    let response;
    for(let i=0;i<122;i++){response=await send({message:'Chào'});if(response.status===429)break;}
    assert.equal(response.status,429);
  } finally { await app.close();await rm(directory,{recursive:true,force:true}); }
});

test('chat widget renders safe text, handles replies, retries and reset during requests', async () => {
  const dom=new JSDOM('<button id="chat-trigger">Chat</button>',{url:'http://localhost:5173',pretendToBeVisual:true});
  const originals=new Map(['window','document','location','fetch'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  const calls=[],actions=[];let failNext=false,resolvePending;
  try {
    for(const key of ['window','document','location'])Object.defineProperty(globalThis,key,{value:key==='window'?dom.window:dom.window[key],configurable:true,writable:true});
    dom.window.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
    dom.window.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');this.dispatchEvent(new dom.window.Event('close'));};
    globalThis.fetch=async(url,options)=>{const body=JSON.parse(options.body);calls.push(body);if(failNext){failNext=false;throw new TypeError('offline');}if(body.message==='slow')return new Promise(resolve=>{resolvePending=()=>resolve({ok:true,json:async()=>answerChat({message:'Xin chào'},products)});});return{ok:true,json:async()=>answerChat(body,products)};};
    const {initChat}=await import('../src/chat.js');initChat({onProduct:async id=>actions.push(id),onAction:type=>actions.push(type)});
    const $=s=>document.querySelector(s);
    const wait=async predicate=>{for(let i=0;i<50;i++){if(predicate())return;await new Promise(r=>setTimeout(r,5));}assert.fail('Widget did not settle');};
    const send=text=>{$('#chat-input').value=text;$('#chat-form').dispatchEvent(new dom.window.Event('submit',{cancelable:true,bubbles:true}));};
    $('#chat-trigger').click();assert.equal($('#shop-chat').open,true);assert.equal(document.activeElement.id,'chat-input');
    send('<img src=x onerror=alert(1)>');await wait(()=>!$('#chat-form button').disabled);assert.equal($('.chat-user img'),null);
    send('Tìm áo dưới 300k');await wait(()=>$('.chat-product'));assert.ok($('.chat-product strong').textContent);
    $('.chat-product-actions button').click();await wait(()=>!$('#shop-chat').open);assert.ok(actions.length);
    $('#chat-trigger').click();failNext=true;send('Màu đen');await wait(()=>$('.chat-message>button'));
    $('.chat-message>button').click();await wait(()=>!$('#chat-form button').disabled);assert.equal(calls.at(-1).context.maxPrice,300000);
    send('slow');await wait(()=>resolvePending);$('#chat-reset').click();resolvePending();await new Promise(r=>setTimeout(r,10));
    assert.equal($('#chat-messages').children.length,1);assert.equal($('#chat-form button').disabled,false);
    send('Đơn hàng của tôi');await wait(()=>$('.chat-actions button'));$('.chat-actions button').click();assert.equal(actions.at(-1),'orders');
    assert.equal($('#chat-trigger').getAttribute('aria-expanded'),'false');
  } finally { dom.window.close();for(const[key,descriptor]of originals){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];} }
});
