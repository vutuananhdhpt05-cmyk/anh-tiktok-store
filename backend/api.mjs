import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fail, validateCredentials, validateProduct } from './validation.mjs';
import { createOrderStore } from './orders.mjs';
import { createAccountService } from './accounts.mjs';
import { createSessionService } from './sessions.mjs';
import { answerChat } from './chat.mjs';

const derive = promisify(scrypt);
const SESSION_MS = 8 * 60 * 60 * 1000;
const COOKIE = 'anh_admin_session';
export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = await derive(password, salt, 64);
  return `${salt}:${hash.toString('hex')}`;
}
async function verifyPassword(password, stored) {
  const [salt, expected] = stored.split(':');
  const hash = await derive(password, salt, 64);
  const expectedBuffer = Buffer.from(expected, 'hex');
  return hash.length === expectedBuffer.length && timingSafeEqual(hash, expectedBuffer);
}
export function json(res, status, value, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(JSON.stringify(value));
}
async function bodyJSON(req, limit = 256 * 1024) {
  if (!req.headers['content-type']?.startsWith('application/json')) fail('Yêu cầu phải có định dạng JSON.', 415);
  if (Number(req.headers['content-length'] || 0) > limit) fail('Dữ liệu gửi lên quá lớn.', 413);
  // Vercel's Node runtime may parse the body before invoking this handler.
  if (req.body !== undefined) {
    const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    if (Buffer.byteLength(raw) > limit) fail('Dữ liệu gửi lên quá lớn.', 413);
    try { const data=JSON.parse(raw); if(!data || typeof data!=='object' || Array.isArray(data))throw new Error();return data; }
    catch { fail('Dữ liệu JSON không hợp lệ.'); }
  }
  let size = 0; const chunks = [];
  for await (const chunk of req) { size += chunk.length; if (size > limit) fail('Dữ liệu gửi lên quá lớn.', 413); chunks.push(chunk); }
  try { const data = JSON.parse(Buffer.concat(chunks).toString('utf8')); if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(); return data; }
  catch { fail('Dữ liệu JSON không hợp lệ.'); }
}
export function createAPI(store, { uploadDir, secureCookie = false, mail, bankTransfer = null, publicOrigin = '', production = false, saveUpload, maxUploadBytes = 5 * 1024 * 1024, clientAddress, demoMode = false }) {
  const auth = createSessionService(store);
  const customerCookieName = 'anh_customer_session';
  const publicCustomer = ({ id, name, email }) => ({ id, name, email });
  const accounts = createAccountService(store, { mail, hashPassword, revoke: (role,id) => auth.revoke(role,id) });
  const orders = createOrderStore(store, { bankTransfer, rememberDelivery: (owner, delivery) => owner.startsWith('customer:') ? accounts.rememberFirstDelivery(owner.slice(9), delivery) : undefined });
  async function requireCustomer(req) { const current = (await customerSession(req)); if (!current) fail('Vui lòng đăng nhập tài khoản khách hàng.', 401); return current.customerId; }
  async function notifyOrder(order, event) {
    const id = event === 'new' ? `${order.id}-created` : `${order.id}-${order.version}-${event}`;
    if (order.customer.email) (await mail.enqueue(`${id}-customer`, order.customer.email, `Đơn hàng ${order.id} — Anh TikTok Store`, `Đơn hàng: ${order.id}\nTổng tiền: ${order.total.toLocaleString('vi-VN')}đ\nCửa hàng đã ${event === 'new' ? 'nhận đơn' : 'cập nhật đơn'}. Xem chi tiết tại ${mail.origin}/#orders`));
    if (event === 'new' && (await store.admin())?.email) (await mail.enqueue(`${id}-admin`, (await store.admin()).email, 'Có đơn hàng mới — Anh TikTok Store', `Đơn ${order.id}\nTổng: ${order.total.toLocaleString('vi-VN')}đ\nMở quản trị: ${mail.origin}/admin#orders`));
  }
  function customerOrder(order) {
    const shipment = order.shipment ? { carrier: order.shipment.carrier, trackingCode: order.shipment.trackingCode, trackingUrl: order.shipment.trackingUrl } : null;
    return { ...order, shipment, payments: (order.payments || []).map(({amount,at}) => ({amount,at})), refunds: (order.refunds || []).map(({amount,at}) => ({amount,at})) };
  }
  const secureSuffix = secureCookie ? '; Secure' : '';
  const cookie = (token, age = SESSION_MS / 1000) => `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secureSuffix}`;
  const customerCookie = (token, age = SESSION_MS / 1000) => `${customerCookieName}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secureSuffix}`;
  async function orderOwner(req, res) {
    const customer = (await customerSession(req));
    if (customer) return `customer:${customer.customerId}`;
    let token = (req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith('anh_order_guest='))?.slice('anh_order_guest='.length);
    if (!/^[a-f0-9]{64}$/.test(token || '')) {
      token = randomBytes(32).toString('hex');
      res.setHeader('Set-Cookie', `anh_order_guest=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000${secureSuffix}`);
    }
    return `guest:${token}`;
  }
  function readToken(req,name) { return (req.headers.cookie || '').split(';').map(v=>v.trim()).find(v=>v.startsWith(`${name}=`))?.slice(name.length+1); }
  async function customerSession(req) { return auth.get(readToken(req,customerCookieName),'customer'); }
  async function newCustomerSession(req,res,customerId) {
    await auth.remove(readToken(req,customerCookieName),'customer');
    res.setHeader('Set-Cookie',customerCookie(await auth.create('customer',customerId)));
  }
  async function session(req) { return auth.get(readToken(req,COOKIE),'admin'); }
  async function requireSession(req) { const value=await session(req); if(!value) fail('Vui lòng đăng nhập quản trị.',401);return value; }
  function checkOrigin(req) {
    const origin = req.headers.origin;
    if (!origin || req.headers['sec-fetch-site'] === 'cross-site') fail('Yêu cầu không cùng nguồn.', 403);
    const expected = publicOrigin || `${secureCookie ? 'https' : 'http'}://${req.headers.host}`;
    if (origin !== expected) fail('Yêu cầu không cùng nguồn.', 403);
  }
  async function newSession(res) { res.setHeader('Set-Cookie',cookie(await auth.create('admin'))); }
  async function rateLimit(req,scope='admin',limit=10) { return auth.rateLimit(clientAddress ? clientAddress(req) : req.socket.remoteAddress || 'local',scope,limit); }
  let pending=Promise.resolve();
  const run = fn => { if(store.run)return store.run(fn);const task=pending.then(fn);pending=task.catch(()=>{});return task; };
  return (req,res,pathname)=>run(()=>api(req,res,pathname));
  async function api(req,res,pathname) {

    if (!pathname.startsWith('/api/')) return false;
    try {
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) checkOrigin(req);
      if (pathname === '/api/products' && req.method === 'GET') {
        json(res, 200, { products: (await store.list()), revision: (await store.revision()) }); return true;
      }
      if (pathname === '/api/store/config' && req.method === 'GET') {
        json(res, 200, { bankTransfer, maxUploadBytes, demoMode }); return true;
      }
      if (pathname === '/api/chat' && req.method === 'POST') {
        (await rateLimit(req, 'store-chat', 120));
        const body = await bodyJSON(req, 4096);
        json(res, 200, answerChat(body, (await store.list()), { bankTransfer })); return true;
      }
      if (pathname === '/api/auth/forgot' && req.method === 'POST') {
        (await rateLimit(req, 'forgot-password')); const body = await bodyJSON(req, 4096);
        (await accounts.forgot(body.email, body.role)); json(res, 200, { message: 'Nếu email đã được đăng ký, bạn sẽ nhận được liên kết đặt lại mật khẩu.' }); return true;
      }
      if (pathname === '/api/auth/complete' && req.method === 'POST') {
        (await rateLimit(req, 'auth-token')); const body = await bodyJSON(req, 4096);
        json(res, 200, await accounts.consume(body.token, body.purpose, body.password)); return true;
      }
      if (pathname === '/api/account/profile') {
        const id = (await requireCustomer(req));
        if (req.method === 'GET') { json(res, 200, { profile: (await accounts.profile(id)) }); return true; }
        if (req.method === 'POST') { json(res, 200, { profile: (await accounts.update(id, await bodyJSON(req, 4096))) }); return true; }
      }
      if (pathname === '/api/account/addresses' && req.method === 'POST') {
        json(res, 200, { profile: (await accounts.saveAddress((await requireCustomer(req)), await bodyJSON(req, 4096))) }); return true;
      }
      const addressMatch = pathname.match(/^\/api\/account\/addresses\/([a-f0-9-]+)$/);
      if (addressMatch && req.method === 'DELETE') { json(res, 200, { profile: (await accounts.deleteAddress((await requireCustomer(req)), addressMatch[1])) }); return true; }
      if (pathname === '/api/account/verify-request' && req.method === 'POST') {
        (await rateLimit(req, 'verify-email')); (await accounts.requestVerification((await requireCustomer(req)))); json(res, 200, { ok: true }); return true;
      }
      const returnMatch = pathname.match(/^\/api\/orders\/(AT-[A-F0-9-]+)\/return$/);
      const cancelMatch = pathname.match(/^\/api\/orders\/(AT-[A-F0-9-]+)\/cancel$/);
      if (cancelMatch && req.method === 'POST') {
        const customerId = await requireCustomer(req);
        const body = await bodyJSON(req, 4096);
        const order = await orders.operate(cancelMatch[1], { version: body.version, kind: 'customer-cancel' }, `customer:${customerId}`);
        await notifyOrder(order, 'cancelled');
        json(res, 200, { order: customerOrder(order) }); return true;
      }
      if (returnMatch && req.method === 'POST') {
        const body = await bodyJSON(req, 4096);
        const order = (await orders.operate(returnMatch[1], { ...body, kind: 'return-request' }, (await orderOwner(req, res))));
        json(res, 200, { order: customerOrder(order) }); return true;
      }
      if (pathname === '/api/orders/session' && req.method === 'GET') {
        (await orderOwner(req, res)); json(res, 200, { ok: true }); return true;
      }
      if (pathname === '/api/orders' && req.method === 'GET') {
        const page = Number(new URL(req.url, 'http://localhost').searchParams.get('page') || 1);
        const result = (await orders.list((await orderOwner(req, res)), { page }));
        json(res, 200, { ...result, orders: result.orders.map(customerOrder) }); return true;
      }
      if (pathname === '/api/orders' && req.method === 'POST') {
        const customerId = await requireCustomer(req);
        (await rateLimit(req, 'place-order', 60));
        const body = await bodyJSON(req, 32768);
        if (body.expectedCustomerId !== undefined && body.expectedCustomerId !== customerId) {
          json(res, 409, { code: 'CHECKOUT_ACCOUNT_CHANGED', error: 'Tài khoản đã thay đổi. Vui lòng mở lại thanh toán và kiểm tra thông tin giao hàng.' }); return true;
        }
        const result = (await orders.place(body, `customer:${customerId}`));
        (await notifyOrder(result.order, 'new'));
        json(res, result.replayed ? 200 : 201, { ...result, order: customerOrder(result.order) }); return true;
      }
      if (pathname === '/api/account/session' && req.method === 'GET') {
        const current = (await customerSession(req));
        const customer = current ? (await store.customerById(current.customerId)) : null;
        json(res, 200, { authenticated: Boolean(customer), customer: customer ? publicCustomer(customer) : null }); return true;
      }
      if (pathname === '/api/account/register' && req.method === 'POST') {
        (await rateLimit(req, 'customer-register'));
        const values = validateCredentials(await bodyJSON(req, 8192), true, 'Họ và tên');
        if ((await store.customerByEmail(values.email))) fail('Email này đã được đăng ký. Vui lòng đăng nhập.', 409);
        const passwordHash = await hashPassword(values.password);
        const customer = (await store.createCustomer({ ...values, id: randomUUID(), passwordHash }));
        (await newCustomerSession(req, res, customer.id));
        json(res, 201, { customer: publicCustomer(customer) }); return true;
      }
      if (pathname === '/api/account/login' && req.method === 'POST') {
        const resetLimit = (await rateLimit(req, 'customer-login'));
        const values = validateCredentials(await bodyJSON(req, 8192));
        const customer = (await store.customerByEmail(values.email));
        if (!customer || !await verifyPassword(values.password, customer.password_hash)) fail('Email hoặc mật khẩu không đúng.', 401);
        (await resetLimit()); (await newCustomerSession(req, res, customer.id));
        json(res, 200, { customer: publicCustomer(customer) }); return true;
      }
      if (pathname === '/api/account/logout' && req.method === 'POST') {
        const current = (await customerSession(req)); if (current) await auth.remove(current.token,'customer');
        res.setHeader('Set-Cookie', customerCookie('', 0)); json(res, 200, { ok: true }); return true;
      }
      if (pathname === '/api/admin/session' && req.method === 'GET') {
        const admin = (await store.admin()); const authenticated = Boolean((await session(req)) && admin);
        json(res, 200, { needsSetup: !admin, authenticated, admin: authenticated ? { name: admin.name, email: admin.email } : null }); return true;
      }
      if (pathname === '/api/admin/setup' && req.method === 'POST') {
        if (production) fail('Thiết lập chủ cửa hàng qua lệnh npm run setup-admin trên máy chủ.', 403);
        if ((await store.admin())) fail('Tài khoản quản trị đã được thiết lập. Vui lòng đăng nhập.', 409);
        const resetLimit = (await rateLimit(req));
        const values = validateCredentials(await bodyJSON(req), true);
        const passwordHash = await hashPassword(values.password);
        // Recheck after async hashing to prevent concurrent first-admin registration.
        if ((await store.admin())) fail('Tài khoản quản trị đã được thiết lập. Vui lòng đăng nhập.', 409);
        (await store.createAdmin({ ...values, passwordHash })); (await resetLimit()); (await newSession(res));
        json(res, 201, { admin: { name: values.name, email: values.email } }); return true;
      }
      if (pathname === '/api/admin/login' && req.method === 'POST') {
        const resetLimit = (await rateLimit(req));
        const values = validateCredentials(await bodyJSON(req));
        const admin = (await store.admin());
        if (!admin) fail('Chưa có tài khoản quản trị. Hãy tải lại trang để thiết lập.', 409);
        const validPassword = await verifyPassword(values.password, admin.password_hash);
        if (!validPassword || admin.email !== values.email) fail('Email hoặc mật khẩu không đúng.', 401);
        const previous = (await session(req)); if (previous) await auth.remove(previous.token,'admin');
        (await resetLimit()); (await newSession(res)); json(res, 200, { admin: { name: admin.name, email: admin.email } }); return true;
      }
      if (pathname === '/api/admin/logout' && req.method === 'POST') {
        const current = (await session(req)); if (current) await auth.remove(current.token,'admin');
        res.setHeader('Set-Cookie', cookie('', 0)); json(res, 200, { ok: true }); return true;
      }
      if (pathname.startsWith('/api/admin/')) (await requireSession(req));
      if (pathname === '/api/admin/notifications' && req.method === 'GET') {
        json(res, 200, (await orders.summary())); return true;
      }
      if (pathname === '/api/admin/connections' && req.method === 'GET') {
        json(res, 200, { email: (await mail.stats()), bankTransfer: Boolean(bankTransfer), publicOrigin: publicOrigin || 'Chỉ chạy cục bộ', production }); return true;
      }
      if (['/api/admin/reports', '/api/admin/reports.csv'].includes(pathname) && req.method === 'GET') {
        const params = new URL(req.url, 'http://localhost').searchParams, report = (await orders.report(params.get('from'), params.get('to')));
        if (pathname.endsWith('.csv')) {
          const cell = value => { let s = String(value ?? ''); if (/^[\s]*[=+@-]/.test(s)) s = `'${s}`; return `"${s.replaceAll('"', '""')}"`; };
          const rows = [['Mã đơn', 'Ngày tạo', 'Khách hàng', 'Trạng thái', 'Tổng tiền', 'Đã thu', 'Đã hoàn', 'Phí giao thực tế'], ...report.orders.map(o => [o.id, o.createdAt, o.customer.name, o.status, o.total, o.payments.reduce((n,p)=>n+p.amount,0), o.refunds.reduce((n,p)=>n+p.amount,0), o.shipment?.actualCost || 0])];
          res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Disposition': 'attachment; filename="sales-report.csv"' });
          res.end('\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n')); return true;
        }
        const { orders: detail, ...summary } = report; json(res, 200, summary); return true;
      }
      const operationMatch = pathname.match(/^\/api\/admin\/orders\/(AT-[A-F0-9-]+)\/operations$/);
      if (operationMatch && req.method === 'POST') {
        const order = (await orders.operate(operationMatch[1], await bodyJSON(req, 8192))); (await notifyOrder(order, 'update'));
        json(res, 200, { order, revision: (await store.revision()) }); return true;
      }
      if (pathname === '/api/admin/orders' && req.method === 'GET') {
        const params = new URL(req.url, 'http://localhost').searchParams;
        json(res, 200, (await orders.list(null, { page: Number(params.get('page') || 1), status: params.get('status') || '', query: params.get('q') || '' }))); return true;
      }
      const orderMatch = pathname.match(/^\/api\/admin\/orders\/(AT-[A-F0-9-]+)$/);
      if (orderMatch && req.method === 'PATCH') {
        const body = await bodyJSON(req, 4096);
        const order = (await orders.update(orderMatch[1], body.status, body.version)); (await notifyOrder(order, 'update'));
        json(res, 200, { order, revision: (await store.revision()) }); return true;
      }
      if (pathname === '/api/admin/products' && req.method === 'GET') {
        json(res, 200, { products: (await store.list(true)), revision: (await store.revision()) }); return true;
      }
      if (pathname === '/api/admin/products' && req.method === 'POST') {
        const values = await bodyJSON(req);
        const product = validateProduct(values, null, `p-${randomUUID()}`);
        json(res, 201, { product: (await store.save(product, null)), revision: (await store.revision()) }); return true;
      }
      const match = pathname.match(/^\/api\/admin\/products\/([a-zA-Z0-9-]+)$/);
      if (match && req.method === 'PUT') {
        const previous = (await store.get(match[1])); if (!previous) fail('Không tìm thấy sản phẩm.', 404);
        const values = await bodyJSON(req);
        if (!Number.isInteger(values.version) || values.version !== previous.version) fail('Sản phẩm đã được cập nhật. Đóng form và tải lại trước khi sửa.', 409);
        const product = validateProduct(values, previous, previous.id);
        json(res, 200, { product: (await store.save(product, values.version)), revision: (await store.revision()) }); return true;
      }
      if (pathname === '/api/admin/uploads' && req.method === 'POST') {
        const values = await bodyJSON(req, Math.ceil(maxUploadBytes * 4 / 3) + 1024);
        const match = typeof values.data === 'string' && values.data.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
        if (!match) fail('Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.');
        const bytes = Buffer.from(match[2], 'base64');
        if (bytes.length < 12 || bytes.length > maxUploadBytes) fail(`Ảnh phải có dung lượng dưới ${maxUploadBytes / 1024 / 1024} MB.`);
        const type = match[1];
        const valid = type === 'png' ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) : type === 'jpeg' ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
        if (!valid) fail('Nội dung tệp không phải ảnh hợp lệ.');
        const name = `${randomUUID()}.${type === 'jpeg' ? 'jpg' : type}`;
        let url;
        if(saveUpload) url=await saveUpload(name,bytes,`image/${type}`);
        else { await mkdir(uploadDir,{recursive:true});await writeFile(path.join(uploadDir,name),bytes,{flag:'wx'});url=`uploads/${name}`; }
        json(res, 201, { url }); return true;
      }
      json(res, 404, { error: 'Không tìm thấy API.' });
    } catch (error) {
      if (!res.headersSent) json(res, error.status || 500, { error: error.status ? error.message : 'Không thể xử lý yêu cầu. Vui lòng thử lại.' });
    }
    return true;
  };
}
