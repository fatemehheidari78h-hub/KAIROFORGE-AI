import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '12mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const origins = (process.env.ALLOWED_ORIGIN || 'https://localhost,http://localhost')
    .split(',').map((origin) => origin.trim()).filter(Boolean);
  const requestOrigin = req.headers.origin;
  const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0] || req.protocol;
  const sameOrigin = requestOrigin === `${forwardedProto}://${req.get('host')}`;
  if (requestOrigin && !sameOrigin && !origins.includes(requestOrigin)) {
    return res.status(403).json({ error: 'مصدر الطلب غير مسموح' });
  }
  if (requestOrigin) {
    res.setHeader('Access-Control-Allow-Origin', requestOrigin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

const requestBuckets = new Map();
function rateLimit(max, windowMs) {
  return (req, res, next) => {
    const key = req.ip + ':' + req.path;
    const now = Date.now();
    let bucket = requestBuckets.get(key);
    if (!bucket || now - bucket.start >= windowMs) bucket = { start: now, count: 0 };
    bucket.count++;
    requestBuckets.set(key, bucket);
    if (bucket.count > max) return res.status(429).json({ error: 'طلبات كثيرة جداً، حاول لاحقاً' });
    next();
  };
}
setInterval(() => {
  const cutoff = Date.now() - 15 * 60 * 1000;
  for (const [key, bucket] of requestBuckets) if (bucket.start < cutoff) requestBuckets.delete(key);
}, 60 * 1000).unref();

const db = new Database(process.env.DB_PATH || path.join(root, 'kairoforge.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    points INTEGER NOT NULL DEFAULT 100,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    feature TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
  CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL DEFAULT 'محادثة جديدة',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS point_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    reason TEXT NOT NULL,
    balance_after INTEGER NOT NULL,
    admin_id INTEGER,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
  CREATE TABLE IF NOT EXISTS password_resets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token_hash TEXT UNIQUE NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
`);

// Migrations for databases created by older versions.
const userColumns = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!userColumns.includes('role')) db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'");
if (!userColumns.includes('is_active')) db.exec("ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1");

const secret = process.env.JWT_SECRET;
if (process.env.NODE_ENV === 'production' && (!secret || secret.length < 32)) {
  throw new Error('Production requires a JWT_SECRET of at least 32 characters.');
}
if (process.env.NODE_ENV === 'production' && !process.env.GEMINI_API_KEY) {
  throw new Error('Production requires GEMINI_API_KEY.');
}
if (!secret || secret.length < 32) console.warn('WARNING: Set JWT_SECRET to at least 32 random characters.');
const jwtSecret = secret || 'development-only-change-this-secret';
const sign = (u) => jwt.sign({ id: u.id, role: u.role }, jwtSecret, { expiresIn: '7d' });
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, points: u.points, role: u.role });

function auth(req, res, next) {
  try {
    const h = req.headers.authorization || '';
    const token = h.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) return res.status(401).json({ error: 'يلزم تسجيل الدخول' });
    const payload = jwt.verify(token, jwtSecret);
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(payload.id);
    if (!u || u.is_active !== 1) return res.status(401).json({ error: 'الحساب غير متاح' });
    req.user = u;
    next();
  } catch {
    return res.status(401).json({ error: 'انتهت الجلسة، سجّل الدخول مجدداً' });
  }
}
function developer(req, res, next) {
  if (req.user.role !== 'developer') return res.status(403).json({ error: 'صلاحيات المطور مطلوبة' });
  next();
}
function cleanText(value, max = 100000) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}
function createPointTransaction(userId, amount, reason, adminId = null) {
  return db.transaction(() => {
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(userId);
    if (!u) throw new Error('الحساب غير موجود');
    if (u.points + amount < 0) throw new Error('الرصيد غير كافٍ');
    const balance = u.points + amount;
    db.prepare('UPDATE users SET points=? WHERE id=?').run(balance, userId);
    db.prepare('INSERT INTO point_transactions(user_id,amount,reason,balance_after,admin_id) VALUES(?,?,?,?,?)')
      .run(userId, amount, reason, balance, adminId);
  })();
}

const devEmails = (process.env.DEVELOPER_EMAILS || '').split(',').map((v) => v.trim().toLowerCase()).filter(Boolean);
if (devEmails.length) {
  db.prepare("UPDATE users SET role='developer' WHERE LOWER(email) IN (" +
    devEmails.map(() => '?').join(',') + ')').run(...devEmails);
}

app.get('/api/health', (_req, res) => {
  db.prepare('SELECT 1').get();
  res.json({ ok: true, app: 'KAIROFORGE AI ULTRA' });
});

app.post('/api/auth/register', rateLimit(20, 15 * 60 * 1000), async (req, res) => {
  try {
    const name = cleanText(req.body?.name, 80);
    const email = cleanText(req.body?.email, 254).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (name.length < 2) return res.status(400).json({ error: 'أدخل الاسم الكامل' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'البريد الإلكتروني غير صحيح' });
    if (password.length < 8 || password.length > 128) return res.status(400).json({ error: 'كلمة المرور يجب أن تكون من 8 إلى 128 حرفاً' });
    const hash = await bcrypt.hash(password, 12);
    const role = devEmails.includes(email) ? 'developer' : 'user';
    const info = db.prepare('INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,?)').run(name, email, hash, role);
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(info.lastInsertRowid);
    return res.status(201).json({ token: sign(u), user: publicUser(u) });
  } catch (e) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: 'هذا البريد مسجل مسبقاً' });
    console.error(e);
    return res.status(500).json({ error: 'تعذر إنشاء الحساب' });
  }
});

app.post('/api/auth/login', rateLimit(30, 15 * 60 * 1000), async (req, res) => {
  const email = cleanText(req.body?.email, 254).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const u = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if (!u || u.is_active !== 1 || !(await bcrypt.compare(password, u.password_hash))) {
    return res.status(401).json({ error: 'البريد أو كلمة المرور غير صحيحة' });
  }
  return res.json({ token: sign(u), user: publicUser(u) });
});

app.post('/api/auth/logout', auth, (_req, res) => res.json({ ok: true }));

app.post('/api/auth/forgot-password', rateLimit(5, 15 * 60 * 1000), async (req, res) => {
  const email = cleanText(req.body?.email, 254).toLowerCase();
  const u = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if (!u) return res.json({ ok: true });
  if (!process.env.PASSWORD_RESET_PROVIDER_URL) {
    return res.status(503).json({ error: 'استعادة كلمة المرور تحتاج مزود بريد مفعلاً في السيرفر.' });
  }
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  db.prepare('UPDATE password_resets SET used_at=CURRENT_TIMESTAMP WHERE user_id=? AND used_at IS NULL').run(u.id);
  db.prepare('INSERT INTO password_resets(user_id,token_hash,expires_at) VALUES(?,?,datetime("now","+30 minutes"))')
    .run(u.id, tokenHash);
  try {
    const providerResponse = await fetch(process.env.PASSWORD_RESET_PROVIDER_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.PASSWORD_RESET_PROVIDER_KEY ? { Authorization: `Bearer ${process.env.PASSWORD_RESET_PROVIDER_KEY}` } : {})
      },
      body: JSON.stringify({ email: u.email, token, expiresInMinutes: 30 }),
      signal: AbortSignal.timeout(15000)
    });
    if (!providerResponse.ok) throw new Error('provider rejected reset request');
  } catch (error) {
    console.error('Password reset provider error:', error.message);
    return res.status(502).json({ error: 'تعذر إرسال تعليمات استعادة كلمة المرور حالياً.' });
  }
  return res.status(202).json({ ok: true });
});

app.post('/api/auth/reset-password', rateLimit(10, 15 * 60 * 1000), async (req, res) => {
  const token = cleanText(req.body?.token, 128);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.length < 8 || password.length > 128) return res.status(400).json({ error: 'كلمة المرور يجب أن تكون من 8 إلى 128 حرفاً' });
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const reset = db.prepare(`SELECT * FROM password_resets WHERE token_hash=? AND used_at IS NULL AND expires_at > CURRENT_TIMESTAMP`).get(tokenHash);
  if (!reset) return res.status(400).json({ error: 'رابط الاستعادة غير صالح أو منتهي' });
  const hash = await bcrypt.hash(password, 12);
  db.transaction(() => {
    db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hash, reset.user_id);
    db.prepare('UPDATE password_resets SET used_at=CURRENT_TIMESTAMP WHERE id=?').run(reset.id);
  })();
  res.json({ ok: true });
});

app.get('/api/me', auth, (req, res) => res.json({ user: publicUser(req.user) }));
app.get('/api/me/activity', auth, (req, res) => {
  const transactions = db.prepare('SELECT id,amount,reason,balance_after,created_at FROM point_transactions WHERE user_id=? ORDER BY id DESC LIMIT 100').all(req.user.id);
  res.json({ transactions });
});

app.post('/api/conversations', auth, (req, res) => {
  const title = cleanText(req.body?.title, 120) || 'محادثة جديدة';
  const info = db.prepare('INSERT INTO conversations(user_id,title) VALUES(?,?)').run(req.user.id, title);
  res.status(201).json({ conversation: db.prepare('SELECT * FROM conversations WHERE id=?').get(info.lastInsertRowid) });
});
app.get('/api/conversations', auth, (req, res) => {
  const conversations = db.prepare('SELECT * FROM conversations WHERE user_id=? ORDER BY updated_at DESC,id DESC').all(req.user.id);
  res.json({ conversations });
});
app.get('/api/conversations/:id/messages', auth, (req, res) => {
  const id = Number(req.params.id);
  const conversation = db.prepare('SELECT * FROM conversations WHERE id=? AND user_id=?').get(id, req.user.id);
  if (!conversation) return res.status(404).json({ error: 'المحادثة غير موجودة' });
  const messages = db.prepare('SELECT id,role,content,created_at FROM messages WHERE conversation_id=? ORDER BY id').all(id);
  res.json({ conversation, messages });
});

async function callGemini(prompt, mode, subject, level, attachment) {
  if (!process.env.GEMINI_API_KEY) throw Object.assign(new Error('خدمة Gemini غير مفعّلة: أضف GEMINI_API_KEY في متغيرات السيرفر.'), { status: 503 });
  const systems = {
    study: `أنت مدرس خصوصي خبير. المادة: ${subject || 'غير محددة'}. المرحلة: ${level || 'غير محددة'}. اشرح بالعربية الواضحة وخطوة بخطوة.`,
    code: 'أنت مهندس برمجيات خبير. أنشئ وشرح وصحح الأكواد بدقة، واذكر مخاطر التنفيذ وحالات الحافة.',
    translate: 'ترجم بدقة وحافظ على المعنى والنبرة، وفسر الاختلافات المهمة عند الحاجة.',
    summarize: 'لخص بدقة مع النقاط الأساسية والاستنتاجات، ولا تضف معلومات غير موجودة.',
    writing: 'ساعد في الكتابة وإعادة الصياغة بأسلوب محترف وواضح ومناسب للسياق.',
    chat: 'أنت مساعد KAIROFORGE AI. أجب بدقة وبالعربية الواضحة أو الإنجليزية حسب لغة المستخدم.'
  };
  const parts = [{ text: cleanText(prompt, 30000) }];
  if (attachment?.mimeType && attachment?.data) {
    if (!/^image\/(png|jpeg|webp)|application\/pdf$/.test(attachment.mimeType)) {
      throw Object.assign(new Error('نوع الملف غير مدعوم. استخدم صورة PNG/JPEG/WEBP أو PDF.'), { status: 400 });
    }
    if (attachment.data.length > 8 * 1024 * 1024) throw Object.assign(new Error('حجم الملف يتجاوز 8 ميغابايت.'), { status: 400 });
    parts.push({ inlineData: { mimeType: attachment.mimeType, data: attachment.data } });
  }
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systems[mode] || systems.chat }] },
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: 0.6 }
    }),
    signal: AbortSignal.timeout(60000)
  });
  const contentType = r.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) throw Object.assign(new Error('خدمة Gemini أرجعت استجابة غير JSON.'), { status: 502 });
  const data = await r.json();
  if (!r.ok) throw Object.assign(new Error(data.error?.message || 'فشل الاتصال بخدمة Gemini'), { status: r.status >= 500 ? 502 : r.status });
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n').trim() || 'لم يصل رد من النموذج.';
}

app.post('/api/ai/chat', auth, rateLimit(60, 60 * 1000), async (req, res) => {
  const prompt = cleanText(req.body?.prompt, 30000);
  if (!prompt) return res.status(400).json({ error: 'اكتب سؤالك أولاً' });
  const mode = String(req.body?.mode || 'chat');
  const allowedModes = ['chat', 'study', 'code', 'translate', 'summarize', 'writing'];
  if (!allowedModes.includes(mode)) return res.status(400).json({ error: 'نوع الأداة غير مدعوم' });
  try {
    const text = await callGemini(prompt, mode, cleanText(req.body?.subject, 80), cleanText(req.body?.level, 40), req.body?.attachment);
    const result = db.transaction(() => {
      createPointTransaction(req.user.id, -1, `AI:${mode}`);
      let conversationId = Number(req.body?.conversationId);
      if (!conversationId) {
        const title = prompt.slice(0, 60).replace(/\s+/g, ' ');
        conversationId = db.prepare('INSERT INTO conversations(user_id,title) VALUES(?,?)').run(req.user.id, title).lastInsertRowid;
      } else {
        const exists = db.prepare('SELECT id FROM conversations WHERE id=? AND user_id=?').get(conversationId, req.user.id);
        if (!exists) throw Object.assign(new Error('المحادثة غير موجودة'), { status: 404 });
      }
      db.prepare('INSERT INTO messages(conversation_id,role,content) VALUES(?,?,?)').run(conversationId, 'user', prompt);
      db.prepare('INSERT INTO messages(conversation_id,role,content) VALUES(?,?,?)').run(conversationId, 'assistant', text);
      db.prepare('UPDATE conversations SET updated_at=CURRENT_TIMESTAMP WHERE id=?').run(conversationId);
      db.prepare('INSERT INTO usage(user_id,feature) VALUES(?,?)').run(req.user.id, mode);
      return conversationId;
    })();
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
    return res.json({ text, conversationId: result, user: publicUser(u) });
  } catch (e) {
    const status = e.status || 502;
    return res.status(status).json({ error: e.message || 'تعذر تنفيذ الطلب' });
  }
});

app.post('/api/ai/video', auth, (_req, res) => res.status(501).json({
  error: 'توليد الفيديو يتطلب مزوداً حقيقياً ومفتاحاً. لم يتم تفعيل مزود وهمي.'
}));

app.get('/api/admin/stats', auth, developer, (_req, res) => {
  const stats = {
    users: db.prepare('SELECT COUNT(*) AS count FROM users').get().count,
    conversations: db.prepare('SELECT COUNT(*) AS count FROM conversations').get().count,
    messages: db.prepare('SELECT COUNT(*) AS count FROM messages').get().count,
    usage: db.prepare('SELECT COUNT(*) AS count FROM usage').get().count
  };
  res.json({ stats });
});
app.get('/api/admin/users', auth, developer, (_req, res) => {
  const users = db.prepare('SELECT id,name,email,role,points,is_active,created_at FROM users ORDER BY id DESC').all();
  res.json({ users });
});
app.post('/api/admin/users/:id/points', auth, developer, (req, res) => {
  const id = Number(req.params.id);
  const amount = Number(req.body?.amount);
  if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 100000) return res.status(400).json({ error: 'قيمة النقاط غير صحيحة' });
  try {
    createPointTransaction(id, amount, cleanText(req.body?.reason, 200) || 'تعديل المطور', req.user.id);
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(id);
    res.json({ user: publicUser(u) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.use(express.static(path.join(root, 'dist')));
app.use(express.static(path.join(root, 'public')));
app.get(/.*/, (req, res) => {
  res.sendFile(path.join(root, 'dist', 'index.html'), (err) => {
    if (err) res.sendFile(path.join(root, 'index.html'));
  });
});

app.use((err, _req, res, _next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'الطلب كبير جداً' });
  console.error(err);
  res.status(500).json({ error: 'حدث خطأ داخلي في الخادم' });
});

const port = Number(process.env.PORT || 3000);
app.listen(port, '0.0.0.0', () => console.log(`KAIROFORGE AI listening on ${port}`));
