import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { products, stockFor } from '../src/data.js';

export function openDatabase(filename) {
  if (filename !== ':memory:') mkdirSync(path.dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  db.exec(`PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY, body TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  if (!db.prepare("SELECT value FROM metadata WHERE key = 'seeded'").get()) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const insert = db.prepare('INSERT INTO products (id, body, updated_at) VALUES (?, ?, ?)');
      for (const p of products) {
        const stock = Object.fromEntries(p.colors.map(c => [c, Object.fromEntries(p.sizes.map(s => [s, stockFor(p, s, c)]))]));
        const imageVariants = Object.fromEntries(p.colors.map(c => [c, p.photo ? { front: p.image, back: p.hoverImage } : { front: `assets/products/${p.id}-${c}.svg`, back: `assets/products/${p.id}-${c}-alt.svg` }]));
        insert.run(p.id, JSON.stringify({ ...p, stock, imageVariants, active: true }), new Date().toISOString());
      }
      db.prepare('INSERT INTO metadata VALUES (?, ?)').run('seeded', '1');
      db.prepare('INSERT INTO metadata VALUES (?, ?)').run('revision', '1');
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  const decode = row => row ? { ...JSON.parse(row.body), version: row.version, updatedAt: row.updated_at } : null;
  return {
    db,
    admin: () => db.prepare('SELECT * FROM admins WHERE id = 1').get(),
    createAdmin({ name, email, passwordHash }) {
      return db.prepare('INSERT INTO admins (id, name, email, password_hash, created_at) VALUES (1, ?, ?, ?, ?)').run(name, email, passwordHash, new Date().toISOString());
    },
    customerByEmail: email => db.prepare('SELECT * FROM customers WHERE email = ?').get(email),
    customerById: id => db.prepare('SELECT * FROM customers WHERE id = ?').get(id),
    createCustomer({ id, name, email, passwordHash }) {
      try {
        db.prepare('INSERT INTO customers (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(id, name, email, passwordHash, new Date().toISOString());
      } catch (error) {
        if (this.customerByEmail(email)) { const conflict = new Error('Email này đã được đăng ký. Vui lòng đăng nhập.'); conflict.status = 409; throw conflict; }
        throw error;
      }
      return this.customerById(id);
    },
    list: (includeHidden = false) => db.prepare('SELECT * FROM products ORDER BY rowid DESC').all().map(decode).filter(p => includeHidden || p.active),
    get: id => decode(db.prepare('SELECT * FROM products WHERE id = ?').get(id)),
    revision: () => db.prepare("SELECT value FROM metadata WHERE key = 'revision'").get().value,
    save(product, expectedVersion) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const timestamp = new Date().toISOString();
        if (expectedVersion === null) {
          db.prepare('INSERT INTO products (id, body, updated_at) VALUES (?, ?, ?)').run(product.id, JSON.stringify(product), timestamp);
        } else {
          const result = db.prepare('UPDATE products SET body = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?').run(JSON.stringify(product), timestamp, product.id, expectedVersion);
          if (!result.changes) { const error = new Error('Sản phẩm đã được sửa ở nơi khác. Hãy tải lại trước khi lưu.'); error.status = 409; throw error; }
        }
        db.exec("UPDATE metadata SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision'");
        db.exec('COMMIT');
        return this.get(product.id);
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    close: () => db.close(),
  };
}
