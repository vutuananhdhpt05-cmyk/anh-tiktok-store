import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStoreServer } from '../server.mjs';
import { cardHTML } from '../src/cards.js';

test('admin authentication, product management and persistent catalog', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'anh-store-test-'));
  let app; let base; let cookie = '';
  async function start() {
    app = createStoreServer({ dataDir: directory });
    await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${app.server.address().port}`;
  }
  async function request(route, { method = 'GET', body, authenticated = true, origin = base } = {}) {
    const response = await fetch(base + route, { method, headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      Origin: origin, ...(authenticated && cookie ? { Cookie: cookie } : {}),
    }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await response.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: response.status, data, headers: response.headers };
  }
  const credentials = { name: 'Test Admin', email: 'admin@example.test', password: 'Disposable-Test-4821' };
  let product;
  try {
    await start();
    await t.test('public catalog and authorization boundaries', async () => {
      assert.equal((await request('/api/products')).data.products.length, 20);
      assert.equal((await request('/api/admin/session')).data.needsSetup, true);
      assert.equal((await request('/api/admin/products')).status, 401);
      assert.equal((await request('/api/admin/products', { method: 'POST', body: {} })).status, 401);
      assert.equal((await request('/api/admin/uploads', { method: 'POST', body: {} })).status, 401);
      for (const route of ['/data/store.sqlite', '/backend/api.mjs', '/package.json']) assert.equal((await request(route)).status, 403);
    });
    await t.test('first admin setup is one-time and password stays private', async () => {
      assert.equal((await request('/api/admin/setup', { method: 'POST', body: credentials, origin: 'https://example.test' })).status, 403);
      const setup = await request('/api/admin/setup', { method: 'POST', body: credentials });
      assert.equal(setup.status, 201);
      const setCookie = setup.headers.get('set-cookie');
      assert.match(setCookie, /HttpOnly/); assert.match(setCookie, /SameSite=Strict/);
      cookie = setCookie.split(';')[0];
      assert.equal((await request('/api/admin/setup', { method: 'POST', body: credentials })).status, 409);
      const status = (await request('/api/admin/session')).data;
      assert.equal(status.authenticated, true); assert.equal(status.needsSetup, false);
      assert.deepEqual(Object.keys(status.admin).sort(), ['email', 'name']);
      assert.notEqual(app.store.admin().password_hash, credentials.password);
      assert.ok(!JSON.stringify(status).includes(credentials.password));
    });
    await t.test('create validates data and publishes a safe product card', async () => {
      const draft = { name: 'Áo thử <em>mới</em>', description: 'Cotton thoáng mát cho hoạt động hàng ngày.', category: 'ao', audience: 'unisex', price: 220000, originalPrice: 280000, sizes: ['M', 'L'], colors: ['black'], stock: { black: { M: 6, L: 3 } }, image: 'assets/products/tee-essential-black.svg', hoverImage: '', active: true, isNew: true, bestSeller: false, sport: false };
      for (const invalid of [{ ...draft, price: -1 }, { ...draft, stock: {} }, { ...draft, image: 'javascript:alert(1)' }, { ...draft, sizes: ['XXL'] }]) {
        assert.equal((await request('/api/admin/products', { method: 'POST', body: invalid })).status, 400);
      }
      const result = await request('/api/admin/products', { method: 'POST', body: draft });
      assert.equal(result.status, 201); product = result.data.product;
      assert.equal(product.version, 1);
      const catalog = (await request('/api/products')).data;
      assert.equal(catalog.products.length, 21);
      assert.ok(catalog.products.some(p => p.id === product.id && p.stock.black.M === 6));
      const html = cardHTML(product);
      assert.ok(html.includes('&lt;em&gt;mới&lt;/em&gt;')); assert.ok(!html.includes('<em>mới</em>'));
    });
    await t.test('image uploads require valid content and can be served', async () => {
      assert.equal((await request('/api/admin/uploads', { method: 'POST', body: { data: 'data:image/png;base64,SGVsbG8gd29ybGQgMTIzNA==' } })).status, 400);
      const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
      const uploaded = await request('/api/admin/uploads', { method: 'POST', body: { data: `data:image/png;base64,${png}` } });
      assert.equal(uploaded.status, 201);
      const response = await fetch(`${base}/${uploaded.data.url}`);
      assert.equal(response.status, 200); assert.equal(response.headers.get('content-type'), 'image/png');
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), Buffer.from(png, 'base64'));
    });
    await t.test('edit persists prices and stock, rejects stale edits, and hides products', async () => {
      const stale = structuredClone(product);
      const update = await request(`/api/admin/products/${product.id}`, { method: 'PUT', body: { ...product, price: 199000, stock: { black: { M: 0, L: 9 } }, active: false } });
      assert.equal(update.status, 200); product = update.data.product;
      assert.equal(product.version, 2);
      assert.equal((await request(`/api/admin/products/${product.id}`, { method: 'PUT', body: stale })).status, 409);
      assert.equal((await request(`/api/admin/products/${product.id}`, { method: 'PUT', body: product, authenticated: false })).status, 401);
      assert.ok(!(await request('/api/products')).data.products.some(p => p.id === product.id));
      assert.ok((await request('/api/admin/products')).data.products.some(p => p.id === product.id));
    });
    await t.test('logout revokes session; bad login fails and valid login works', async () => {
      assert.equal((await request('/api/admin/logout', { method: 'POST', body: {} })).status, 200);
      assert.equal((await request('/api/admin/products')).status, 401);
      assert.equal((await request('/api/admin/login', { method: 'POST', body: { ...credentials, password: 'incorrect' } })).status, 401);
      const login = await request('/api/admin/login', { method: 'POST', body: credentials });
      assert.equal(login.status, 200); cookie = login.headers.get('set-cookie').split(';')[0];
      assert.equal((await request('/api/admin/products')).status, 200);
    });
    await t.test('restart retains account/products and expires old sessions', async () => {
      await app.close(); app = null; await start();
      const status = (await request('/api/admin/session')).data;
      assert.equal(status.needsSetup, false); assert.equal(status.authenticated, false);
      const saved = app.store.get(product.id);
      assert.equal(saved.price, 199000); assert.equal(saved.stock.black.L, 9); assert.equal(saved.active, false);
      const login = await request('/api/admin/login', { method: 'POST', body: credentials });
      assert.equal(login.status, 200);
      cookie = login.headers.get('set-cookie').split(';')[0];
      const restored = await request(`/api/admin/products/${saved.id}`, { method: 'PUT', body: { ...saved, active: true } });
      assert.equal(restored.status, 200);
      assert.ok((await request('/api/products')).data.products.some(p => p.id === saved.id));
    });
  } finally {
    if (app) await app.close();
    const resolved = path.resolve(directory);
    if (path.dirname(resolved) === path.resolve(os.tmpdir()) && path.basename(resolved).startsWith('anh-store-test-')) await rm(resolved, { recursive: true, force: true });
  }
});
