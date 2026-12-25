import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStoreServer } from '../server.mjs';
import { createOrderStore } from '../backend/orders.mjs';

test('orders are durable, priced by the server, private and transactionally stocked', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'anh-orders-test-'));
  let app, base, adminCookie, guestCookie, buyerCookie, customerCookie, firstOrder;
  const admin = { name: 'Admin', email: 'admin@example.test', password: 'Admin-Test-4821' };
  async function start() {
    app = createStoreServer({ dataDir: directory });
    await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${app.server.address().port}`;
  }
  async function request(route, { method = 'GET', body, cookie = '', origin = base } = {}) {
    const response = await fetch(base + route, { method, headers: { Origin: origin, Cookie: cookie, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, data: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  }
  function draft(id = 'tee-essential', quantity = 1, coupon = '') {
    const product = app.store.get(id), size = product.sizes[0], color = product.colors[0];
    const subtotal = product.price * quantity, discount = coupon ? Math.round(subtotal * .1) : 0;
    return { requestKey: randomUUID(), customer: { name: 'Khách thử', phone: '0912345678', address: '12 Đường thử nghiệm, Thành phố thử', note: 'Gọi trước khi giao' }, payment: 'cod', coupon, expectedTotal: subtotal - discount + (subtotal >= 499000 ? 0 : 30000), items: [{ id, size, color, quantity }] };
  }
  const place = body => request('/api/orders', { method: 'POST', body, cookie: buyerCookie });
  try {
    await start();
    adminCookie = (await request('/api/admin/setup', { method: 'POST', body: admin })).cookie;
    guestCookie = (await request('/api/orders/session')).cookie;
    buyerCookie = (await request('/api/account/register', { method: 'POST', body: { name: 'Buyer', email: 'buyer@example.test', password: 'Customer-Test-4821' } })).cookie;
    await t.test('new orders require a customer session; customer checkout decrements exactly its variant', async () => {
      for (const cookie of ['', guestCookie, adminCookie]) assert.equal((await request('/api/orders', { method: 'POST', body: draft(), cookie })).status, 401);
      const body = draft(), item = body.items[0], before = app.store.get(item.id).stock[item.color][item.size];
      const result = await place(body); assert.equal(result.status, 201); firstOrder = result.data.order;
      assert.equal(firstOrder.total, body.expectedTotal); assert.equal(firstOrder.status, 'new');
      assert.equal(firstOrder.customer.address, body.customer.address);
      assert.equal(app.store.get(item.id).stock[item.color][item.size], before - 1);
      const replay = await place(body); assert.equal(replay.status, 200); assert.equal(replay.data.order.id, firstOrder.id);
      assert.equal(app.store.get(item.id).stock[item.color][item.size], before - 1);
      assert.equal((await place({ ...body, customer: { ...body.customer, name: 'Changed' } })).status, 409);
    });
    await t.test('a checkout bound to a different customer cannot create an order',async()=>{
      const before=app.store.get('tee-essential'),count=(await request('/api/admin/orders',{cookie:adminCookie})).data.total;
      const result=await place({...draft(),expectedCustomerId:'another-customer'});
      assert.equal(result.status,409);assert.equal(result.data.code,'CHECKOUT_ACCOUNT_CHANGED');
      assert.deepEqual(app.store.get('tee-essential'),before);
      assert.equal((await request('/api/admin/orders',{cookie:adminCookie})).data.total,count);
    });
    await t.test('invalid, cross-origin and changed-price orders leave stock and order count unchanged', async () => {
      const before = app.store.get('tee-essential');
      assert.equal((await request('/api/orders', { method: 'POST', body: draft(), origin: 'https://example.test' })).status, 403);
      for (const body of [{ ...draft(), expectedTotal: 1 }, { ...draft(), payment: 'qr' }, { ...draft(), coupon: 'FAKE' }, { ...draft(), customer: { name: 'A' } }, { ...draft(), items: [] }, { ...draft(), items: [{ ...draft().items[0], quantity: -1 }] }]) {
        assert.ok([400, 409].includes((await place(body)).status));
      }
      assert.deepEqual(app.store.get('tee-essential'), before);
      assert.equal((await request('/api/admin/orders', { cookie: adminCookie })).data.total, 1);
      const hidden = app.store.get('tee-essential'); app.store.save({ ...hidden, active: false }, hidden.version);
      assert.equal((await place(draft())).status, 409);
      const current = app.store.get(hidden.id); app.store.save({ ...current, active: true }, current.version);
    });
    await t.test('server ignores forged line prices and applies coupon and shipping itself', async () => {
      const body = draft('tee-essential', 3, 'HELLO10'); body.items[0].price = 1;
      const result = await place(body); assert.equal(result.status, 201);
      assert.equal(result.data.order.items[0].price, app.store.get('tee-essential').price);
      assert.equal(result.data.order.discount, Math.round(result.data.order.subtotal * .1));
      assert.equal(result.data.order.shipping, 0);
    });
    await t.test('multiple items roll back together and concurrent buyers cannot oversell', async () => {
      const body = draft(), before = app.store.get('tee-essential');
      body.items.push({ ...body.items[0], size: 'NONEXISTENT' });
      assert.equal((await place(body)).status, 409); assert.deepEqual(app.store.get('tee-essential'), before);
      const p = app.store.get('tee-essential'), item = draft().items[0]; p.stock[item.color][item.size] = 1; app.store.save(p, p.version);
      const results = await Promise.all([place(draft()), place(draft())]);
      assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
      assert.equal(app.store.get(p.id).stock[item.color][item.size], 0);
    });
    await t.test('guest and customer histories are private and only admin can read all orders', async () => {
      // Seed a legacy guest order directly; new guest orders are no longer accepted by the API.
      const legacyProduct = app.store.list().find(p => p.id !== 'tee-essential');
      await createOrderStore(app.store).place(draft(legacyProduct.id), `guest:${guestCookie.split('=')[1]}`);
      assert.equal((await request('/api/orders')).data.total, 0);
      assert.ok((await request('/api/orders', { cookie: guestCookie })).data.total > 0);
      assert.equal((await request('/api/admin/orders')).status, 401);
      assert.equal((await request(`/api/admin/orders/${firstOrder.id}`, { method: 'PATCH', body: { status: 'confirmed', version: 1 }, cookie: guestCookie })).status, 401);
      const registered = await request('/api/account/register', { method: 'POST', body: { name: 'Customer', email: 'customer@example.test', password: 'Customer-Test-4821' } });
      customerCookie = registered.cookie;
      assert.equal((await request('/api/orders', { cookie: `${customerCookie}; ${guestCookie}` })).data.total, 0);
      assert.equal((await request('/api/admin/orders', { cookie: customerCookie })).status, 401);
      const p = app.store.list().find(p => p.id !== 'tee-essential');
      const result = await request('/api/orders', { method: 'POST', body: draft(p.id), cookie: customerCookie }); assert.equal(result.status, 201);
      assert.equal((await request('/api/orders', { cookie: customerCookie })).data.total, 1);
      const other = await request('/api/account/register', { method: 'POST', body: { name: 'Other Customer', email: 'other@example.test', password: 'Customer-Test-4821' } });
      assert.equal((await request('/api/orders', { cookie: other.cookie })).data.total, 0);
    });
    await t.test('status transitions and stale updates are validated; cancellation restores stock once', async () => {
      const patch = (status, version) => request(`/api/admin/orders/${firstOrder.id}`, { method: 'PATCH', cookie: adminCookie, body: { status, version } });
      assert.equal((await patch('delivered', 1)).status, 409);
      assert.equal((await patch('confirmed', 1)).status, 200);
      assert.equal((await patch('cancelled', 1)).status, 409);
      const item = firstOrder.items[0], before = app.store.get(item.id).stock[item.color][item.size];
      assert.equal((await patch('cancelled', 2)).status, 200);
      assert.equal(app.store.get(item.id).stock[item.color][item.size], before + item.quantity);
      assert.equal((await patch('cancelled', 3)).status, 409);
      assert.equal((await patch('confirmed', 3)).status, 409);
      assert.equal(app.store.get(item.id).stock[item.color][item.size], before + item.quantity);
      const filtered = await request('/api/admin/orders?status=cancelled&q=0912345678', { cookie: adminCookie });
      assert.equal(filtered.data.total, 1); assert.equal(filtered.data.orders[0].id, firstOrder.id);
    });
    await t.test('orders and guest access survive server restart', async () => {
      const count = (await request('/api/orders', { cookie: guestCookie })).data.total;
      await app.close(); app = null; await start();
      assert.equal((await request('/api/orders', { cookie: guestCookie })).data.total, count);
      assert.equal((await request('/api/admin/orders', { cookie: adminCookie })).status, 401);
      adminCookie = (await request('/api/admin/login', { method: 'POST', body: admin })).cookie;
      const orders = (await request('/api/admin/orders', { cookie: adminCookie })).data.orders;
      assert.equal(orders.find(o => o.id === firstOrder.id).status, 'cancelled');
      assert.ok(!JSON.stringify(orders).includes('request_body'));
    });
  } finally {
    if (app) await app.close();
    const resolved = path.resolve(directory);
    if (path.dirname(resolved) === path.resolve(os.tmpdir()) && path.basename(resolved).startsWith('anh-orders-test-')) await rm(resolved, { recursive: true, force: true });
  }
});
