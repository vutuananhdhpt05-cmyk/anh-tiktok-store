export function createMailer(db, { origin = 'http://localhost:5173', env = process.env, send, background = true, batchSize = 10 } = {}) {
  if (!db.schemaReady) db.exec(`CREATE TABLE IF NOT EXISTS mail_queue (
    id TEXT PRIMARY KEY, recipient TEXT NOT NULL, subject TEXT NOT NULL, content TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
    next_at INTEGER NOT NULL, created_at INTEGER NOT NULL
  )`);
  const configured = Boolean(send || (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASSWORD && env.MAIL_FROM));
  let transport, flushing = false, stopped = false;
  async function deliver(message) {
    if (send) return send(message);
    if (!transport) {
      const { default: nodemailer } = await import('nodemailer');
      transport = nodemailer.createTransport({ host: env.SMTP_HOST, port: Number(env.SMTP_PORT || 587), secure: env.SMTP_SECURE === 'true', requireTLS: true, auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD }, connectionTimeout: 10000, socketTimeout: 20000 });
    }
    await transport.sendMail({ ...message, from: env.MAIL_FROM, disableFileAccess: true, disableUrlAccess: true });
  }
  async function flush() {
    if (!configured || flushing || stopped) return;
    flushing = true;
    try {
      const jobs = (await db.prepare("SELECT * FROM mail_queue WHERE state IN ('pending','sending') AND next_at <= ? LIMIT ?").all(Date.now(),batchSize));
      for (const job of jobs) {
        const claim = await db.prepare("UPDATE mail_queue SET state='sending',next_at=? WHERE id=? AND state IN ('pending','sending') AND next_at<=?").run(Date.now()+120000,job.id,Date.now());
        if (!claim.changes) continue;
        try {
          await deliver({ to: job.recipient, subject: job.subject, text: job.content });
          (await db.prepare("UPDATE mail_queue SET state = 'sent', content = '', attempts = attempts + 1 WHERE id = ?").run(job.id));
        } catch {
          (await db.prepare("UPDATE mail_queue SET state = ?, attempts = attempts + 1, next_at = ? WHERE id = ?").run(job.attempts >= 4 ? 'failed' : 'pending', Date.now() + Math.min(3600000, 60000 * 2 ** job.attempts), job.id));
        }
      }
      (await db.prepare("DELETE FROM mail_queue WHERE created_at < ?").run(Date.now() - 7 * 86400000));
    } finally { flushing = false; }
  }
  const timer = background ? setInterval(() => { flush().catch(() => {}); }, 15000) : null; timer?.unref();
  return {
    configured, origin,
    async enqueue(id, to, subject, content) {
      if (!configured || !to) return false;
      (await db.prepare('INSERT OR IGNORE INTO mail_queue (id, recipient, subject, content, next_at, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, to, subject, content, Date.now(), Date.now()));
      return true;
    },
    flush,
    stats: async () => ({ configured, pending: (await db.prepare("SELECT COUNT(*) n FROM mail_queue WHERE state IN ('pending','sending')").get()).n, failed: (await db.prepare("SELECT COUNT(*) n FROM mail_queue WHERE state = 'failed'").get()).n }),
    async close() { stopped = true; clearInterval(timer); while (flushing) await new Promise(r => setTimeout(r, 20)); transport?.close(); },
  };
}
