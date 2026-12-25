import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { fail } from './validation.mjs';
const digest = value => createHash('sha256').update(value).digest('hex');
export function cleanText(value, label, min = 0, max = 300) {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) fail(`${label} không hợp lệ (${min}–${max} ký tự).`);
  return value.trim();
}
export function cleanPhone(value) {
  const phone = cleanText(value, 'Số điện thoại', 9, 18).replace(/[\s().-]/g, '');
  if (!/^(0[35789]\d{8}|\+84[35789]\d{8})$/.test(phone)) fail('Số điện thoại không hợp lệ.');
  return phone;
}
export function createAccountService(store, { mail, hashPassword, revoke }) {
  const db = store.db;
  if (!db.schemaReady) db.exec(`CREATE TABLE IF NOT EXISTS customer_profiles (id TEXT PRIMARY KEY, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS account_tokens (hash TEXT PRIMARY KEY, subject TEXT NOT NULL, role TEXT NOT NULL, purpose TEXT NOT NULL, expires INTEGER NOT NULL);`);
  async function profile(id) {
    const customer = (await store.customerById(id)); if (!customer) fail('Không tìm thấy tài khoản.', 404);
    const row = (await db.prepare('SELECT body FROM customer_profiles WHERE id = ?').get(id));
    return { name: customer.name, email: customer.email, phone: '', verified: false, addresses: [], ...(row ? JSON.parse(row.body) : {}), id };
  }
  async function save(id, data) { (await db.prepare('INSERT INTO customer_profiles VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET body=excluded.body').run(id, JSON.stringify(data))); }
  async function issue(subject, role, purpose, email) {
    if (!mail.configured) fail('Chưa thể gửi email lúc này. Vui lòng thử lại sau.', 503);
    const token = randomBytes(32).toString('hex');
    (await db.prepare('DELETE FROM account_tokens WHERE (subject = ? AND role = ? AND purpose = ?) OR expires < ?').run(subject, role, purpose, Date.now()));
    (await db.prepare('INSERT INTO account_tokens VALUES (?, ?, ?, ?, ?)').run(digest(token), subject, role, purpose, Date.now() + (purpose === 'reset' ? 30 * 60000 : 24 * 3600000)));
    const link = `${mail.origin}/account#${purpose}=${token}`;
    (await mail.enqueue(`auth-${randomUUID()}`, email, purpose === 'reset' ? 'Đặt lại mật khẩu — Anh TikTok Store' : 'Xác minh email — Anh TikTok Store', `${purpose === 'reset' ? 'Đặt lại mật khẩu (hiệu lực 30 phút)' : 'Xác minh email (hiệu lực 24 giờ)'}:\n${link}\nNếu bạn không yêu cầu, hãy bỏ qua email này.`));
  }
  const service = {
    profile,
    // Called inside the order transaction; never overwrite a saved delivery address.
    async rememberFirstDelivery(id, delivery) {
      const data = await profile(id);
      if (data.addresses.length) return;
      data.addresses = [{ id: randomUUID(), label: 'Địa chỉ giao hàng', name: cleanText(delivery.name, 'Người nhận', 2, 80), phone: cleanPhone(delivery.phone), address: cleanText(delivery.address, 'Địa chỉ', 10, 300), isDefault: true }];
      if (!data.phone) data.phone = data.addresses[0].phone;
      await save(id, data);
    },
    async update(id, body) {
      const data = (await profile(id));
      data.name = cleanText(body.name, 'Họ tên', 2, 80); data.phone = body.phone ? cleanPhone(body.phone) : '';
      (await db.prepare('UPDATE customers SET name = ? WHERE id = ?').run(data.name, id)); (await save(id, data)); return (await profile(id));
    },
    async saveAddress(id, body) {
      const data = (await profile(id));
      if (!Array.isArray(data.addresses)) data.addresses = [];
      const index = body.id ? data.addresses.findIndex(a => a.id === body.id) : -1;
      if (body.id && index < 0) fail('Không tìm thấy địa chỉ.', 404);
      if (index < 0 && data.addresses.length >= 10) fail('Bạn được lưu tối đa 10 địa chỉ.');
      const address = { id: body.id || randomUUID(), name: cleanText(body.name, 'Người nhận', 2, 80), phone: cleanPhone(body.phone), address: cleanText(body.address, 'Địa chỉ', 10, 300), label: cleanText(body.label || 'Địa chỉ', 'Tên địa chỉ', 1, 40), isDefault: body.isDefault === true || data.addresses.length === 0 };
      if (address.isDefault) data.addresses.forEach(a => { a.isDefault = false; });
      if (index >= 0) data.addresses[index] = address; else data.addresses.push(address);
      if (!data.addresses.some(a => a.isDefault)) data.addresses[0].isDefault = true;
      (await save(id, data)); return (await profile(id));
    },
    async deleteAddress(id, addressId) {
      const data = (await profile(id)); if (!data.addresses.some(a => a.id === addressId)) fail('Không tìm thấy địa chỉ.', 404);
      data.addresses = data.addresses.filter(a => a.id !== addressId);
      if (data.addresses.length && !data.addresses.some(a => a.isDefault)) data.addresses[0].isDefault = true;
      (await save(id, data)); return (await profile(id));
    },
    async requestVerification(id) { const data = (await profile(id)); if (!data.verified) (await issue(id, 'customer', 'verify', data.email)); },
    async forgot(email, role = 'customer') {
      if (!mail.configured) fail('Chưa thể gửi email lúc này. Vui lòng thử lại sau.', 503);
      const normalized = cleanText(email, 'Email', 3, 180).toLowerCase();
      const account = role === 'admin' ? (await store.admin()) : (await store.customerByEmail(normalized));
      if (account?.email === normalized) (await issue(String(account.id), role === 'admin' ? 'admin' : 'customer', 'reset', normalized));
    },
    async consume(token, purpose, password) {
      if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) fail('Liên kết không hợp lệ hoặc đã hết hạn.', 400);
      if (!['reset', 'verify'].includes(purpose)) fail('Yêu cầu không hợp lệ.');
      let passwordHash;
      if (purpose === 'reset') {
        if (typeof password !== 'string' || password.length < 10 || password.length > 128) fail('Mật khẩu cần từ 10 đến 128 ký tự.');
        passwordHash = await hashPassword(password);
      }
      (await db.exec('BEGIN IMMEDIATE'));
      try {
        const row = (await db.prepare('SELECT * FROM account_tokens WHERE hash = ? AND purpose = ? AND expires > ?').get(digest(token), purpose, Date.now()));
        if (!row) fail('Liên kết không hợp lệ hoặc đã hết hạn.', 400);
        if (purpose === 'verify') { const data = (await profile(row.subject)); data.verified = true; (await save(row.subject, data)); }
        else {
          (await db.prepare(`UPDATE ${row.role === 'admin' ? 'admins' : 'customers'} SET password_hash = ? WHERE id = ?`).run(passwordHash, row.subject));
          await revoke(row.role, row.subject);
        }
        (await db.prepare('DELETE FROM account_tokens WHERE subject = ? AND role = ? AND purpose = ?').run(row.subject, row.role, purpose));
        (await db.exec('COMMIT')); return { ok: true };
      } catch (error) { (await db.exec('ROLLBACK')); throw error; }
    },
  };
  if (store.persistent) for (const name of ['update','saveAddress','deleteAddress','requestVerification','forgot']) {
    const method=service[name];service[name]=(...args)=>db.transaction(()=>method(...args));
  }
  return service;
}
