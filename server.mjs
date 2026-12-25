import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './backend/database.mjs';
import { createAPI, json } from './backend/api.mjs';
import { createMailer } from './backend/mail.mjs';
const root = path.dirname(fileURLToPath(import.meta.url));
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8' };
export function createStoreServer({ dataDir = process.env.STORE_DATA_DIR || path.join(root, 'data'), uploadDir = path.join(dataDir, 'uploads'), secureCookie = process.env.COOKIE_SECURE === 'true', publicOrigin = process.env.APP_ORIGIN || '', production = process.env.NODE_ENV === 'production', mailOptions = {}, bankTransfer = process.env.BANK_NAME && process.env.BANK_ACCOUNT && process.env.BANK_HOLDER ? { bank: process.env.BANK_NAME, account: process.env.BANK_ACCOUNT, holder: process.env.BANK_HOLDER } : null } = {}) {
  if (production && (!publicOrigin.startsWith('https://') || !secureCookie)) throw new Error('Production requires APP_ORIGIN=https://… and COOKIE_SECURE=true.');
  if (publicOrigin && new URL(publicOrigin).origin !== publicOrigin) throw new Error('APP_ORIGIN must contain only the origin, without path or trailing slash.');
  const store = openDatabase(path.join(dataDir, 'store.sqlite'));
  const mail = createMailer(store.db, { origin: publicOrigin || `http://localhost:${process.env.PORT || 5173}`, ...mailOptions });
  const api = createAPI(store, { uploadDir, secureCookie, publicOrigin, production, mail, bankTransfer });
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' https: data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try {
      // Health probes contain no store data and can use the provider's internal Host.
      if (req.url === '/health' && req.method === 'GET') { json(res, 200, { ok: true }); return; }
      const hostname = new URL(`http://${req.headers.host}`).hostname;
      if (!(publicOrigin ? [new URL(publicOrigin).hostname] : ['localhost', '127.0.0.1', '[::1]']).includes(hostname)) { json(res, 403, { error: 'Host không được phép.' }); return; }
      const urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (urlPath === '/shop/') { res.writeHead(308, {Location:'/shop' + new URL(req.url,'http://localhost').search}); res.end(); return; }
      if (await api(req, res, urlPath)) return;
      if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405, { Allow: 'GET, HEAD' }); res.end(); return; }
      if (urlPath === '/gioi-thieu') { res.writeHead(308, {Location:'/'}); res.end(); return; }
      const relative = ['/', '/shop'].includes(urlPath) ? 'index.html' : ['/account', '/account/'].includes(urlPath) ? 'account/index.html' : ['/admin', '/admin/', '/admin.html'].includes(urlPath) ? 'admin/index.html' : urlPath.replace(/^\/+/, '');
      const isUpload = relative.startsWith('uploads/');
      const allowed = ['index.html', 'styles.css', 'storefront.css', 'account/index.html', 'account/account.css', 'admin/index.html', 'admin/admin.css'].includes(relative) || relative.startsWith('assets/') || relative.startsWith('src/') || isUpload;
      const directory = isUpload ? uploadDir : root;
      const filename = path.resolve(directory, isUpload ? relative.slice(8) : relative);
      const inside = path.relative(directory, filename);
      if (!allowed || inside.startsWith('..') || path.isAbsolute(inside) || relative.split(/[\\/]/).some(p => p.startsWith('.')) || !mime[path.extname(filename)] || (isUpload && !/^[a-z0-9-]+\.(jpg|png|webp)$/.test(relative.slice(8)))) {
        res.writeHead(403); res.end('Forbidden'); return;
      }
      if (!(await stat(filename)).isFile()) throw new Error('Not found');
      const data = await readFile(filename);
      res.writeHead(200, { 'Content-Type': mime[path.extname(filename)], 'Cache-Control': 'no-cache' });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch { if (!res.headersSent) res.writeHead(404); res.end('Not found'); }
  });
  return { server, store, mail, close: () => new Promise(resolve => server.close(async () => { await mail.close(); store.close(); resolve(); })) };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { server } = createStoreServer();
  const port = Number(process.env.PORT || 5173);
  server.on('error', error => { console.error(`Cannot start server: ${error.message}`); process.exitCode = 1; });
  server.listen(port, process.env.HOST || '127.0.0.1', () => console.log(`Anh TikTok Store: http://localhost:${port}\nAdmin: http://localhost:${port}/admin`));
}
