import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStoreServer } from '../server.mjs';

test('customer accounts persist and remain separate from administrators', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'anh-account-test-'));
  let app, base, customerCookie = '', adminCookie = '';
  const customer = { name: 'Khách thử nghiệm', email: 'customer@example.test', password: 'Customer-Test-4821' };
  const admin = { name: 'Admin Test', email: 'admin@example.test', password: 'Admin-Test-4821' };
  async function start() {
    app = createStoreServer({ dataDir: directory });
    await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${app.server.address().port}`;
  }
  async function request(route, { body, cookie = customerCookie, origin = base } = {}) {
    const response = await fetch(base + route, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Origin: origin, Cookie: cookie, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, data: await response.json(), cookie: response.headers.get('set-cookie') };
  }
  try {
    await start();
    await t.test('storefront routes to customer authentication before any administrator exists', async () => {
      const landing = await (await fetch(base)).text();
      assert.match(landing, /id="product-grid"/);
      assert.ok(!landing.includes('id="intro-title"'));
      assert.ok(!landing.includes('href="/admin"'));
      const home = await (await fetch(base + '/shop')).text();
      assert.equal(home, landing);
      assert.match(home, /id="orders-button" href="\/account"/);
      assert.ok(!home.includes('href="/admin"'));
      const page = await fetch(base + '/account');
      assert.equal(page.status, 200);
      const html = await page.text();
      assert.match(html, /Đăng ký/); assert.ok(!html.includes('Tạo tài khoản quản trị'));
      assert.deepEqual((await request('/api/account/session')).data, { authenticated: false, customer: null });
    });
    await t.test('registration validates data, rejects cross-origin and stores only customer identity', async () => {
      assert.equal((await request('/api/account/register', { body: customer, origin: 'https://example.test' })).status, 403);
      for (const invalid of [{ ...customer, name: '' }, { ...customer, email: 'invalid' }, { ...customer, password: 'short' }]) {
        assert.equal((await request('/api/account/register', { body: invalid })).status, 400);
      }
      const result = await request('/api/account/register', { body: { ...customer, email: ' CUSTOMER@EXAMPLE.TEST ', role: 'admin', isAdmin: true } });
      assert.equal(result.status, 201);
      assert.match(result.cookie, /^anh_customer_session=/);
      assert.match(result.cookie, /HttpOnly/); assert.match(result.cookie, /SameSite=Strict/);
      customerCookie = result.cookie.split(';')[0];
      assert.equal(result.data.customer.email, customer.email);
      assert.deepEqual(Object.keys(result.data.customer).sort(), ['email', 'id', 'name']);
      assert.equal(app.store.admin(), undefined);
      assert.notEqual(app.store.customerByEmail(customer.email).password_hash, customer.password);
      assert.equal((await request('/api/account/session')).data.authenticated, true);
      assert.equal((await request('/api/admin/session')).data.authenticated, false);
      assert.equal((await request('/api/admin/products')).status, 401);
      assert.equal((await request('/api/admin/products', { body: {} })).status, 401);
      assert.equal((await request('/api/admin/uploads', { body: {} })).status, 401);
    });
    await t.test('duplicate and concurrent registrations cannot replace an account', async () => {
      assert.equal((await request('/api/account/register', { body: customer })).status, 409);
      const another = { ...customer, email: 'another@example.test' };
      const results = await Promise.all([request('/api/account/register', { body: another, cookie: '' }), request('/api/account/register', { body: another, cookie: '' })]);
      assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
    });
    await t.test('customer and administrator credentials and sessions are independent', async () => {
      const result = await request('/api/admin/setup', { body: admin, cookie: '' });
      assert.equal(result.status, 201); adminCookie = result.cookie.split(';')[0];
      assert.equal((await request('/api/account/session', { cookie: adminCookie })).data.authenticated, false);
      assert.equal((await request('/api/account/login', { body: admin, cookie: '' })).status, 401);
      assert.equal((await request('/api/admin/login', { body: customer, cookie: '' })).status, 401);
      assert.equal((await request('/api/admin/products', { cookie: adminCookie })).status, 200);
      assert.equal((await request('/api/admin/products')).status, 401);
      assert.equal((await request('/api/account/logout', { body: {}, cookie: `${customerCookie}; ${adminCookie}` })).status, 200);
      assert.equal((await request('/api/account/session')).data.authenticated, false);
      assert.equal((await request('/api/admin/products', { cookie: adminCookie })).status, 200);
    });
    await t.test('login rejects wrong passwords, rotates sessions and logout revokes them', async () => {
      assert.equal((await request('/api/account/login', { body: { ...customer, password: 'incorrect' } })).status, 401);
      let result = await request('/api/account/login', { body: customer });
      assert.equal(result.status, 200); customerCookie = result.cookie.split(';')[0];
      const previous = customerCookie;
      result = await request('/api/account/login', { body: customer });
      customerCookie = result.cookie.split(';')[0];
      assert.notEqual(customerCookie, previous);
      assert.equal((await request('/api/account/session', { cookie: previous })).data.authenticated, false);
      assert.equal((await request('/api/account/session')).data.authenticated, true);
    });
    await t.test('restart preserves customers while expiring old sessions', async () => {
      await app.close(); app = null; await start();
      assert.equal((await request('/api/account/session')).data.authenticated, false);
      const result = await request('/api/account/login', { body: customer });
      assert.equal(result.status, 200); customerCookie = result.cookie.split(';')[0];
      assert.equal(result.data.customer.name, customer.name);
      assert.equal((await request('/api/admin/products')).status, 401);
      assert.equal((await request('/api/account/logout', { body: {} })).status, 200);
      assert.equal((await request('/api/account/session')).data.authenticated, false);
    });
  } finally {
    if (app) await app.close();
    const resolved = path.resolve(directory);
    if (path.dirname(resolved) === path.resolve(os.tmpdir()) && path.basename(resolved).startsWith('anh-account-test-')) await rm(resolved, { recursive: true, force: true });
  }
});
