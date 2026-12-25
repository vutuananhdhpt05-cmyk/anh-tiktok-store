import { randomUUID } from 'node:crypto';
import { fail } from './validation.mjs';
import { colors, productImage } from '../src/data.js';
import { cleanText } from './accounts.mjs';
import { MAX_ITEM_QUANTITY } from '../src/order-limits.js';

const transitions = { new: ['confirmed', 'cancelled'], confirmed: ['shipping', 'cancelled'], shipping: ['delivered'], delivered: [], cancelled: [] };
function text(value, label, min, max) {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) fail(`${label} phải có từ ${min} đến ${max} ký tự.`);
  return value.trim();
}
function validate(body, bankTransfer) {
  const requestKey = text(body.requestKey, 'Mã yêu cầu', 36, 36);
  if (!/^[0-9a-f-]{36}$/i.test(requestKey)) fail('Mã yêu cầu không hợp lệ.');
  const customer = body.customer || {};
  const phone = text(customer.phone, 'Số điện thoại', 9, 18).replace(/[\s().-]/g, '');
  if (!/^0[35789]\d{8}$/.test(phone) && !/^\+84[35789]\d{8}$/.test(phone)) fail('Số điện thoại không hợp lệ.');
  if (body.payment !== 'cod' && !(body.payment === 'bank_transfer' && bankTransfer)) fail('Phương thức thanh toán chưa được hỗ trợ.');
  const coupon = typeof body.coupon === 'string' ? body.coupon.trim().toUpperCase() : '';
  if (coupon && coupon !== 'HELLO10') fail('Mã giảm giá không hợp lệ.');
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 50) fail('Đơn hàng cần từ 1 đến 50 dòng sản phẩm.');
  const merged = new Map();
  for (const item of body.items) {
    if (!item || typeof item !== 'object') fail('Sản phẩm không hợp lệ.');
    const id = text(item.id, 'Mã sản phẩm', 1, 100), size = text(item.size, 'Size', 1, 20), color = text(item.color, 'Màu', 1, 30);
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > MAX_ITEM_QUANTITY) fail(`Số lượng phải từ 1 đến ${MAX_ITEM_QUANTITY}.`);
    const key = JSON.stringify([id, size, color]);
    const quantity = (merged.get(key)?.quantity || 0) + item.quantity;
    if (quantity > MAX_ITEM_QUANTITY) fail(`Mỗi size và màu được đặt tối đa ${MAX_ITEM_QUANTITY} sản phẩm.`);
    merged.set(key, { id, size, color, quantity });
  }
  if (!Number.isSafeInteger(body.expectedTotal) || body.expectedTotal < 0) fail('Tổng tiền không hợp lệ.');
  const email = typeof customer.email === 'string' ? customer.email.trim().toLowerCase() : '';
  if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 180)) fail('Email không hợp lệ.');
  return { requestKey, customer: { name: text(customer.name, 'Họ tên', 2, 80), phone, address: text(customer.address, 'Địa chỉ', 10, 300), note: text(customer.note ?? '', 'Ghi chú', 0, 500), email }, payment: body.payment, coupon, items: [...merged.values()], expectedTotal: body.expectedTotal };
}

export function createOrderStore(store, { bankTransfer = null, rememberDelivery = async () => {} } = {}) {
  const db = store.db;
  if (!db.schemaReady) db.exec(`CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL, request_key TEXT NOT NULL UNIQUE,
    request_body TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL
  ); CREATE INDEX IF NOT EXISTS orders_owner ON orders(owner, created_at);`);
  const decode = row => row ? { payments: [], refunds: [], shipment: null, returnRequest: null, history: [], ...JSON.parse(row.body) } : null;
  async function updateStock(products) {
    const now = new Date().toISOString();
    for (const product of products.values()) {
      const { version, updatedAt, ...body } = product;
      (await db.prepare('UPDATE products SET body = ?, version = version + 1, updated_at = ? WHERE id = ?').run(JSON.stringify(body), now, product.id));
    }
    (await db.exec("UPDATE metadata SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision'"));
  }
  async function restoreStock(order) {
    const changed = new Map();
    for (const item of order.items) {
      const p = changed.get(item.id) || (await store.get(item.id));
      if (!p || !p.sizes.includes(item.size) || !p.colors.includes(item.color)) fail(`Cần khôi phục size/màu của ${item.name} để hoàn kho.`, 409);
      if (p.stock[item.color][item.size] + item.quantity > 100000) fail('Tồn kho sau hoàn vượt giới hạn. Vui lòng kiểm tra lại.', 409);
      p.stock[item.color][item.size] += item.quantity; changed.set(p.id, p);
    }
    (await updateStock(changed));
  }
  async function record(order, type, note) {
    order.history.push({ type, note, at: new Date().toISOString() });
    order.version++; order.updatedAt = new Date().toISOString();
    (await db.prepare('UPDATE orders SET body = ? WHERE id = ?').run(JSON.stringify(order), order.id));
    return order;
  }
  return {
    async get(id, owner = null) {
      const row = (await db.prepare('SELECT * FROM orders WHERE id = ?').get(id));
      if (!row || (owner !== null && row.owner !== owner)) fail('Không tìm thấy đơn hàng.', 404);
      return decode(row);
    },
    async summary() {
      return { total: (await db.prepare('SELECT COUNT(*) n FROM orders').get()).n, newCount: (await db.prepare("SELECT COUNT(*) n FROM orders WHERE json_extract(body,'$.status') = 'new'").get()).n, returnCount: (await db.prepare("SELECT COUNT(*) n FROM orders WHERE json_extract(body,'$.returnRequest.status') = 'requested'").get()).n, latest: (await db.prepare('SELECT id FROM orders ORDER BY rowid DESC LIMIT 1').get())?.id || '' };
    },
    async place(body, owner) {
      const input = validate(body, bankTransfer);
      const fingerprint = JSON.stringify(input);
      (await db.exec('BEGIN IMMEDIATE'));
      try {
        const previous = (await db.prepare('SELECT * FROM orders WHERE request_key = ?').get(input.requestKey));
        if (previous) {
          if (previous.owner !== owner || previous.request_body !== fingerprint) fail('Yêu cầu đặt hàng đã thay đổi. Vui lòng kiểm tra lại giỏ hàng.', 409);
          (await db.exec('COMMIT')); return { order: decode(previous), replayed: true };
        }
        const changed = new Map();
        const items = [];
        for (const item of input.items) {
          const p = changed.get(item.id) || (await store.get(item.id));
          if (!p || !p.active || !p.sizes.includes(item.size) || !p.colors.includes(item.color)) fail('Có sản phẩm không còn được bán. Vui lòng kiểm tra lại giỏ hàng.', 409);
          const stock = p.stock?.[item.color]?.[item.size] || 0;
          if (stock < item.quantity) fail(`${p.name} (${colors[item.color]?.name || item.color}, ${item.size}) chỉ còn ${stock} sản phẩm.`, 409);
          p.stock[item.color][item.size] -= item.quantity; changed.set(p.id, p);
          items.push({ ...item, name: p.name, colorName: colors[item.color]?.name || item.color, image: productImage(p, item.color), price: p.price });
        }
        const subtotal = items.reduce((n, item) => n + item.price * item.quantity, 0);
        const discount = input.coupon ? Math.round(subtotal * .1) : 0;
        const shipping = subtotal >= 499000 ? 0 : 30000;
        const total = subtotal - discount + shipping;
        if (input.expectedTotal !== total) fail('Giá sản phẩm đã thay đổi. Đóng thanh toán và kiểm tra lại giỏ hàng trước khi đặt.', 409);
        const order = { id: `AT-${randomUUID().toUpperCase()}`, createdAt: new Date().toISOString(), customer: input.customer, payment: input.payment, bankTransfer: input.payment === 'bank_transfer' ? bankTransfer : null, status: 'new', version: 1, coupon: input.coupon, items, subtotal, discount, shipping, total, count: items.reduce((n, i) => n + i.quantity, 0), payments: [], refunds: [], shipment: null, returnRequest: null, history: [{ type: 'new', at: new Date().toISOString(), note: 'Đơn hàng được tạo' }] };
        (await updateStock(changed));
        (await db.prepare('INSERT INTO orders VALUES (?, ?, ?, ?, ?, ?)').run(order.id, owner, input.requestKey, fingerprint, JSON.stringify(order), order.createdAt));
        await rememberDelivery(owner, input.customer);
        (await db.exec('COMMIT')); return { order, replayed: false };
      } catch (error) { (await db.exec('ROLLBACK')); throw error; }
    },
    async list(owner, { page = 1, status = '', query = '' } = {}) {
      if (!Number.isInteger(page) || page < 1 || page > 100000) fail('Trang không hợp lệ.');
      if (status && !Object.hasOwn(transitions, status)) fail('Trạng thái không hợp lệ.');
      const clauses = [], params = [];
      if (owner !== null) { clauses.push('owner = ?'); params.push(owner); }
      if (status) { clauses.push("json_extract(body, '$.status') = ?"); params.push(status); }
      if (query) {
        clauses.push("(instr(lower(id), lower(?)) > 0 OR instr(lower(json_extract(body, '$.customer.name')), lower(?)) > 0 OR instr(json_extract(body, '$.customer.phone'), ?) > 0)");
        params.push(query.slice(0, 100), query.slice(0, 100), query.slice(0, 100));
      }
      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      const total = (await db.prepare(`SELECT COUNT(*) AS total FROM orders ${where}`).get(...params)).total;
      return { orders: (await db.prepare(`SELECT body FROM orders ${where} ORDER BY created_at DESC, rowid DESC LIMIT 50 OFFSET ?`).all(...params, (page - 1) * 50)).map(decode), total, page, pages: Math.max(1, Math.ceil(total / 50)) };
    },
    async update(id, status, version) {
      (await db.exec('BEGIN IMMEDIATE'));
      try {
        const order = decode((await db.prepare('SELECT body FROM orders WHERE id = ?').get(id)));
        if (!order) fail('Không tìm thấy đơn hàng.', 404);
        if (!Number.isInteger(version) || version !== order.version) fail('Đơn hàng đã thay đổi. Hãy tải lại trước khi cập nhật.', 409);
        if (!transitions[order.status]?.includes(status)) fail('Không thể chuyển sang trạng thái này.', 409);
        if (status === 'shipping' && (!order.shipment?.carrier || !order.shipment?.trackingCode)) fail('Hãy nhập đơn vị vận chuyển và mã vận đơn trước khi giao.', 409);
        if (status === 'cancelled') {
          await restoreStock(order);
        }
        order.status = status; (await record(order, status, 'Cập nhật trạng thái đơn hàng'));
        (await db.exec('COMMIT')); return order;
      } catch (error) { (await db.exec('ROLLBACK')); throw error; }
    },
    async operate(id, body, owner = null) {
      (await db.exec('BEGIN IMMEDIATE'));
      try {
        const order = await this.get(id, owner);
        if (!Number.isInteger(body.version) || body.version !== order.version) fail('Đơn đã thay đổi. Vui lòng tải lại.', 409);
        const customerAction = owner !== null;
        if (customerAction && !['return-request', 'customer-cancel'].includes(body.kind)) fail('Không được phép.', 403);
        const paid = order.payments.reduce((n, p) => n + p.amount, 0), refunded = order.refunds.reduce((n, p) => n + p.amount, 0);
        if (body.kind === 'customer-cancel') {
          if (!customerAction || !['new', 'confirmed'].includes(order.status)) fail('Chỉ có thể hủy đơn trước khi giao hàng. Vui lòng tải lại danh sách đơn.', 409);
          await restoreStock(order);
          order.status = 'cancelled';
        } else if (body.kind === 'shipping') {
          if (['cancelled', 'delivered'].includes(order.status)) fail('Không thể sửa giao hàng của đơn đã kết thúc.', 409);
          const trackingUrl = cleanText(body.trackingUrl || '', 'Link vận đơn', 0, 1500);
          if (trackingUrl) { let url; try { url = new URL(trackingUrl); } catch { fail('Link vận đơn không hợp lệ.'); } if (url.protocol !== 'https:' || url.username || url.password) fail('Link vận đơn phải dùng HTTPS.'); }
          if (!Number.isSafeInteger(body.actualCost) || body.actualCost < 0 || body.actualCost > 1000000000) fail('Phí giao thực tế không hợp lệ.');
          order.shipment = { carrier: cleanText(body.carrier, 'Đơn vị vận chuyển', 1, 80), trackingCode: cleanText(body.trackingCode, 'Mã vận đơn', 1, 100), trackingUrl, actualCost: body.actualCost };
        } else if (body.kind === 'payment' || body.kind === 'refund') {
          if (!Number.isSafeInteger(body.amount) || body.amount <= 0) fail('Số tiền phải là số nguyên dương.');
          if (body.kind === 'payment') {
            if (order.status === 'cancelled' || order.returnRequest?.status === 'received' || body.amount > order.total - paid) fail('Số tiền thu vượt số còn thiếu hoặc đơn đã hủy/hoàn.', 409);
            order.payments.push({ id: randomUUID(), amount: body.amount, note: cleanText(body.note || '', 'Ghi chú', 0, 300), at: new Date().toISOString() });
          } else {
            if (order.status !== 'cancelled' && order.returnRequest?.status !== 'received') fail('Chỉ ghi nhận hoàn tiền sau khi hủy đơn hoặc nhận hàng trả.', 409);
            if (body.amount > paid - refunded) fail('Số tiền hoàn vượt số đã thu còn lại.', 409);
            order.refunds.push({ id: randomUUID(), amount: body.amount, note: cleanText(body.note || '', 'Ghi chú', 0, 300), at: new Date().toISOString() });
          }
        } else if (body.kind === 'return-request') {
          if (order.status !== 'delivered' || (order.returnRequest && order.returnRequest.status !== 'rejected')) fail('Đơn chưa giao hoặc đã có yêu cầu trả hàng.', 409);
          order.returnRequest = { status: 'requested', reason: cleanText(body.reason, 'Lý do trả hàng', 5, 500), requestedAt: new Date().toISOString() };
        } else if (body.kind === 'return-review') {
          if (order.returnRequest?.status !== 'requested' || !['approved', 'rejected'].includes(body.decision)) fail('Yêu cầu trả hàng không hợp lệ.', 409);
          order.returnRequest.status = body.decision; order.returnRequest.response = cleanText(body.note || '', 'Phản hồi', 0, 500);
        } else if (body.kind === 'return-received') {
          if (order.returnRequest?.status !== 'approved' || typeof body.restock !== 'boolean') fail('Chỉ nhận lại hàng của yêu cầu đã được duyệt.', 409);
          if (body.restock) (await restoreStock(order));
          order.returnRequest.status = 'received'; order.returnRequest.restocked = body.restock; order.returnRequest.receivedAt = new Date().toISOString();
        } else fail('Thao tác không hợp lệ.');
        (await record(order, body.kind, customerAction ? (body.kind === 'customer-cancel' ? 'Khách hàng hủy đơn' : 'Khách gửi yêu cầu trả toàn bộ đơn') : 'Cửa hàng cập nhật'));
        (await db.exec('COMMIT')); return order;
      } catch (error) { (await db.exec('ROLLBACK')); throw error; }
    },
    async report(from, to) {
      const valid = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0,10) === value;
      if (!valid(from) || !valid(to) || from > to) fail('Khoảng ngày không hợp lệ.');
      const start = new Date(`${from}T00:00:00+07:00`).toISOString(), end = new Date(Date.parse(`${to}T00:00:00+07:00`) + 86400000).toISOString();
      const orders = (await db.prepare('SELECT body FROM orders WHERE created_at >= ? AND created_at < ? ORDER BY created_at').all(start, end)).map(decode);
      const totals = { orders: orders.length, cancelled: 0, delivered: 0, ordered: 0, collected: 0, refunded: 0, net: 0, shippingCost: 0 };
      const products = new Map();
      for (const o of orders) {
        if (o.status === 'cancelled') totals.cancelled++; else totals.ordered += o.total;
        if (o.status === 'delivered') totals.delivered++;
        totals.collected += o.payments.reduce((n, p) => n + p.amount, 0); totals.refunded += o.refunds.reduce((n, p) => n + p.amount, 0);
        totals.shippingCost += o.shipment?.actualCost || 0;
        if (o.status !== 'cancelled' && o.returnRequest?.status !== 'received') for (const i of o.items) {
          const p = products.get(i.id) || { id: i.id, name: i.name, quantity: 0, subtotal: 0 }; p.quantity += i.quantity; p.subtotal += i.price * i.quantity; products.set(i.id, p);
        }
      }
      totals.net = totals.collected - totals.refunded;
      const lowStock = (await store.list(true)).flatMap(p => p.colors.flatMap(color => p.sizes.map(size => ({ id: p.id, name: p.name, color: colors[color]?.name || color, size, quantity: p.stock?.[color]?.[size] || 0 })))).filter(v => v.quantity <= 5).sort((a, b) => a.quantity - b.quantity);
      return { from, to, totals, bestsellers: [...products.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 20), lowStock, orders };
    },
  };
}
