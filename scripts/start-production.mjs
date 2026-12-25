import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, realpath } from 'node:fs/promises';
import { openDatabase } from '../backend/database.mjs';
import { hashPassword } from '../backend/api.mjs';
import { validateCredentials } from '../backend/validation.mjs';
import { createStoreServer } from '../server.mjs';

export function productionConfig(env) {
  const origin = env.APP_ORIGIN || (env.RAILWAY_PUBLIC_DOMAIN ? `https://${env.RAILWAY_PUBLIC_DOMAIN}` : '');
  let url;
  try { url = new URL(origin); } catch { throw new Error('Set APP_ORIGIN to the exact public HTTPS origin, or generate a Railway domain first.'); }
  if (url.protocol !== 'https:' || url.origin !== origin || url.username || url.password) throw new Error('APP_ORIGIN must be an HTTPS origin without a path, credentials or trailing slash.');
  if (!env.STORE_DATA_DIR || !path.isAbsolute(env.STORE_DATA_DIR)) throw new Error('Set STORE_DATA_DIR to an absolute path on persistent storage.');
  if (env.RAILWAY_ENVIRONMENT_ID && !env.RAILWAY_VOLUME_MOUNT_PATH) throw new Error('Attach a persistent Railway volume before deploying this store.');
  const port = Number(env.PORT || 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535.');
  return { origin, dataDir: path.resolve(env.STORE_DATA_DIR), port, host: env.HOST || '0.0.0.0' };
}

export async function ensureAdministrator(dataDir, env) {
  const store = openDatabase(path.join(dataDir, 'store.sqlite'));
  try {
    if (store.admin()) return false;
    const credentials = validateCredentials({ name: env.ADMIN_NAME, email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD }, true);
    const passwordHash = await hashPassword(credentials.password);
    store.createAdmin({ ...credentials, passwordHash });
    return true;
  } finally { store.close(); }
}

export async function startProduction(env = process.env) {
  const config = productionConfig(env);
  await mkdir(config.dataDir, { recursive: true });
  if (env.RAILWAY_VOLUME_MOUNT_PATH) {
    const relative = path.relative(await realpath(env.RAILWAY_VOLUME_MOUNT_PATH), await realpath(config.dataDir));
    if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('STORE_DATA_DIR must be inside the mounted Railway volume.');
  }
  if (await ensureAdministrator(config.dataDir, env)) console.log('Administrator initialized. Remove ADMIN_PASSWORD from hosting variables after this deployment.');
  delete env.ADMIN_PASSWORD;
  const bankTransfer = env.BANK_NAME && env.BANK_ACCOUNT && env.BANK_HOLDER ? { bank:env.BANK_NAME, account:env.BANK_ACCOUNT, holder:env.BANK_HOLDER } : null;
  const app = createStoreServer({ dataDir:config.dataDir, publicOrigin:config.origin, production:true, secureCookie:true, mailOptions:{env}, bankTransfer });
  await new Promise((resolve, reject) => {
    app.server.once('error', reject);
    app.server.listen(config.port, config.host, () => { app.server.off('error', reject); resolve(); });
  }).catch(async error => { await app.close(); throw error; });
  console.log(`Store ready: ${config.origin}`);
  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const app = await startProduction();
    let stopping = false;
    const stop = async () => {
      if (stopping) return; stopping = true;
      const timeout = setTimeout(() => process.exit(1), 10000); timeout.unref();
      await app.close(); clearTimeout(timeout);
    };
    process.once('SIGTERM', stop); process.once('SIGINT', stop);
  } catch (error) { console.error(`Production startup stopped: ${error.message}`); process.exitCode = 1; }
}
