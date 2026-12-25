import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createStoreServer } from '../server.mjs';

test('QA regressions: expired checkout, variant snapshots and atomic stock restoration', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'anh-qa-fixes-'));
  const app = createStoreServer({ dataDir: directory, mailOptions: { env: {} } });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  async function request(route, body, cookie = '', method = body === undefined ? 'GET' : 'POST') {
    const response = await fetch(base + route, { method, headers: { Origin: base, Cookie: cookie, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, data: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  }
  const credentials = { name: 'QA Customer', email: 'qa@example.test', password: 'QA-Disposable-4821' };
  let cookie;
  function draft(items) {
    const subtotal = items.reduce((sum, i) => sum + app.store.get(i.id).price * i.quantity, 0);
    return { requestKey: randomUUID(), customer: { name: 'QA Customer', phone: '0912345678', address: '123 Đường kiểm thử, Thành phố mẫu' }, payment: 'cod', expectedTotal: subtotal + (subtotal >= 499000 ? 0 : 30000), items };
  }
  try {
    const admin = (await request('/api/admin/setup', { name: 'QA Admin', email: 'admin@example.test', password: 'QA-Disposable-4821' })).cookie;
    cookie = (await request('/api/account/register', credentials)).cookie;
    await t.test('revoked customer sessions cannot create guest orders or alter stock', async () => {
      const before = app.store.get('tee-essential');
      const body = draft([{ id: before.id, color: 'white', size: 'S', quantity: 1 }]);
      await request('/api/account/logout', {}, cookie);
      assert.equal((await request('/api/account/session', undefined, cookie)).data.authenticated, false);
      const response = await request('/api/orders', body, cookie);
      assert.equal(response.status, 401); assert.equal(response.cookie, undefined);
      assert.deepEqual(app.store.get(before.id), before);
      assert.equal(app.store.db.prepare('SELECT COUNT(*) n FROM orders').get().n, 0);
      cookie = (await request('/api/account/login', credentials)).cookie;
      assert.equal((await request('/api/orders', body, cookie)).status, 201);
      assert.equal((await request('/api/orders', undefined, cookie)).data.total, 1);
    });
    await t.test('order snapshots preserve the purchased color image after catalog changes', async () => {
      const product = app.store.get('tee-essential');
      assert.notEqual(product.imageVariants.white.front, product.image);
      const result = await request('/api/orders', draft([{ id: product.id, color: 'white', size: 'S', quantity: 1 }]), cookie);
      assert.equal(result.status, 201);
      assert.equal(result.data.order.items[0].image, product.imageVariants.white.front);
      const current = app.store.get(product.id);
      current.imageVariants.white.front = 'assets/hero.jpg'; app.store.save(current, current.version);
      const saved = (await request('/api/orders', undefined, cookie)).data.orders.find(o => o.id === result.data.order.id);
      assert.equal(saved.items[0].image, product.imageVariants.white.front);
    });
    await t.test('overflow on a later cancellation item rolls back every item and order state', async () => {
      const items = [{ id: 'tee-essential', color: 'black', size: 'M', quantity: 1 }, { id: 'tee-boxy', color: 'black', size: 'M', quantity: 1 }];
      const placed = await request('/api/orders', draft(items), cookie); assert.equal(placed.status, 201);
      const order = placed.data.order, second = app.store.get('tee-boxy');
      second.stock.black.M = 100000; app.store.save(second, second.version);
      const before = items.map(i => app.store.get(i.id)), revision = app.store.revision();
      const cancel = () => request(`/api/admin/orders/${order.id}`, { status: 'cancelled', version: order.version }, admin, 'PATCH');
      assert.equal((await cancel()).status, 409);
      assert.deepEqual(items.map(i => app.store.get(i.id)), before);
      assert.equal(app.store.revision(), revision);
      const unchanged = (await request('/api/admin/orders', undefined, admin)).data.orders.find(o => o.id === order.id);
      assert.equal(unchanged.status, 'new'); assert.equal(unchanged.version, order.version);
      const adjusted = app.store.get('tee-boxy'); adjusted.stock.black.M = 99999; app.store.save(adjusted, adjusted.version);
      assert.equal((await cancel()).status, 200);
      assert.equal(app.store.get('tee-boxy').stock.black.M, 100000);
      assert.equal(app.store.get('tee-essential').stock.black.M, before[0].stock.black.M + 1);
      assert.equal((await cancel()).status, 409);
      assert.equal(app.store.get('tee-boxy').stock.black.M, 100000);
    });
  } finally {
    await app.close();
    const resolved = path.resolve(directory);
    if (path.dirname(resolved) === path.resolve(os.tmpdir()) && path.basename(resolved).startsWith('anh-qa-fixes-')) await rm(resolved, { recursive: true, force: true });
  }
});
