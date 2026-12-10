const express = require('express');
const crypto = require('crypto');
const { db, ready, TIMES } = require('./db');
const http = require('./lib/http');

const app = express();
app.use(express.json({ limit: '256kb' }));

// Every request gets an id and one structured log line when it finishes.
app.use(http.requestId);
app.use(http.accessLog);

// Per-IP limits. Auth is the tight one; ordinary writes get a wider budget.
const authLimit = http.rateLimit({ name: 'auth', max: 10, windowMs: 15 * 60 * 1000 });
const writeLimit = http.rateLimit({ name: 'write', max: 60, windowMs: 10 * 60 * 1000 });
// Creating endpoints take an optional Idempotency-Key so a retried request
// cannot create the same order or appointment twice.
const idempotent = http.idempotency();

// ---------- helpers ----------
function hash(password, salt) {
  return crypto.scryptSync(password, salt, 32).toString('hex');
}
function nowIso() { return new Date().toISOString(); }
function token() { return crypto.randomBytes(24).toString('hex'); }

function parseCookies(header) {
  const out = {};
  (header || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

async function currentUser(req) {
  const c = parseCookies(req.headers.cookie);
  const t = c.vc_session || req.headers['x-session'];
  if (!t) return null;
  const r = await db().execute({ sql: 'select u.id,u.name,u.phone,u.role from sessions s join users u on u.id=s.user_id where s.token=?', args: [t] });
  return r.rows[0] || null;
}

function need(user, res) {
  if (!user) { res.status(401).json({ error: 'لازم تسجل الدخول الأول.' }); return false; }
  return true;
}

function fail(res, code, msg) { res.status(code).json({ error: msg }); }

const PHONE_RE = /^01[0-9]{9}$/;

// --- login throttle: per-IP window and per-account lockout (stored in the DB so
// it holds across serverless instances) ---
const LOGIN_WINDOW_MIN = 15;
const LOGIN_MAX_FAILS = 8;

function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || (req.socket && req.socket.remoteAddress) || 'unknown';
}

async function recentFails(ip, phone) {
  const since = new Date(Date.now() - LOGIN_WINDOW_MIN * 60000).toISOString();
  const byIp = await db().execute({ sql: 'select count(*) as c from login_attempts where ip=? and ok=0 and ts>=?', args: [ip, since] });
  const byPhone = await db().execute({ sql: 'select count(*) as c from login_attempts where phone=? and ok=0 and ts>=?', args: [phone, since] });
  return { ip: Number(byIp.rows[0].c), phone: Number(byPhone.rows[0].c) };
}

async function recordAttempt(ip, phone, ok) {
  await db().execute({ sql: 'insert into login_attempts(ip,phone,ok,ts) values(?,?,?,?)', args: [ip, phone, ok ? 1 : 0, new Date().toISOString()] });
}

// ---------- auth ----------
app.post('/api/auth/signup', authLimit, async (req, res) => {
  await ready();
  const name = String(req.body.name || '').trim();
  const phone = String(req.body.phone || '').trim();
  const password = String(req.body.password || '');
  if (name.length < 3) return fail(res, 400, 'الاسم لازم يكون 3 حروف على الأقل.');
  if (!PHONE_RE.test(phone)) return fail(res, 400, 'رقم الموبايل لازم يكون 11 رقم ويبدأ بـ 01.');
  if (password.length < 6) return fail(res, 400, 'كلمة المرور لازم 6 حروف أو أرقام على الأقل.');
  const exists = await db().execute({ sql: 'select id from users where phone=?', args: [phone] });
  if (exists.rows.length) return fail(res, 409, 'الرقم ده مسجل بالفعل. جرب تسجيل الدخول.');
  const salt = crypto.randomBytes(16).toString('hex');
  await db().execute({ sql: 'insert into users(name,phone,pass_hash,pass_salt,role,created_at) values(?,?,?,?,?,?)', args: [name, phone, hash(password, salt), salt, 'owner', nowIso()] });
  const u = await db().execute({ sql: 'select id,name,phone,role from users where phone=?', args: [phone] });
  const t = token();
  await db().execute({ sql: 'insert into sessions(token,user_id,created_at) values(?,?,?)', args: [t, u.rows[0].id, nowIso()] });
  res.setHeader('Set-Cookie', `vc_session=${t}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=2592000`);
  res.json({ user: u.rows[0] });
});

app.post('/api/auth/login', authLimit, async (req, res) => {
  await ready();
  const phone = String(req.body.phone || '').trim();
  const password = String(req.body.password || '');
  if (!PHONE_RE.test(phone) || password.length < 1) return fail(res, 400, 'اكتب رقم الموبايل وكلمة المرور.');
  const ip = clientIp(req);
  const fails = await recentFails(ip, phone);
  if (fails.ip >= LOGIN_MAX_FAILS || fails.phone >= LOGIN_MAX_FAILS) {
    res.setHeader('Retry-After', String(LOGIN_WINDOW_MIN * 60));
    return fail(res, 429, 'محاولات دخول كتير غلط. استنى 15 دقيقة وجرب تاني.');
  }
  const r = await db().execute({ sql: 'select * from users where phone=?', args: [phone] });
  const u = r.rows[0];
  if (!u || hash(password, u.pass_salt) !== u.pass_hash) {
    await recordAttempt(ip, phone, false);
    return fail(res, 401, 'الرقم أو كلمة المرور غير صحيحة.');
  }
  await recordAttempt(ip, phone, true);
  const t = token();
  await db().execute({ sql: 'insert into sessions(token,user_id,created_at) values(?,?,?)', args: [t, u.id, nowIso()] });
  res.setHeader('Set-Cookie', `vc_session=${t}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=2592000`);
  res.json({ user: { id: u.id, name: u.name, phone: u.phone, role: u.role } });
});

app.post('/api/auth/logout', async (req, res) => {
  const c = parseCookies(req.headers.cookie);
  if (c.vc_session) await db().execute({ sql: 'delete from sessions where token=?', args: [c.vc_session] });
  res.setHeader('Set-Cookie', 'vc_session=; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=0');
  res.json({ ok: true });
});

app.get('/api/me', async (req, res) => {
  await ready();
  const u = await currentUser(req);
  res.json({ user: u });
});

// ---------- catalogue ----------
app.get('/api/services', async (req, res) => {
  await ready();
  const r = await db().execute('select * from services order by sort');
  res.json({ services: r.rows });
});

app.get('/api/vets', async (req, res) => {
  await ready();
  const r = await db().execute('select * from vets order by rating desc');
  res.json({ vets: r.rows });
});

app.get('/api/vets/:id', async (req, res) => {
  await ready();
  const id = Number(req.params.id);
  const v = await db().execute({ sql: 'select * from vets where id=?', args: [id] });
  if (!v.rows.length) return fail(res, 404, 'الطبيب غير موجود.');
  const s = await db().execute({ sql: 'select s.* from services s join vet_services vs on vs.service_id=s.id where vs.vet_id=? order by s.sort', args: [id] });
  const slots = await db().execute({ sql: "select day,time,taken from slots where vet_id=? and day>=date('now') order by day,time", args: [id] });
  res.json({ vet: v.rows[0], services: s.rows, slots: slots.rows });
});

app.get('/api/products', async (req, res) => {
  await ready();
  const cat = String(req.query.category || '');
  const r = cat && cat !== 'all'
    ? await db().execute({ sql: 'select * from products where category=? order by id', args: [cat] })
    : await db().execute('select * from products order by id');
  res.json({ products: r.rows });
});

// ---------- pets ----------
app.get('/api/pets', async (req, res) => {
  await ready();
  const u = await currentUser(req);
  if (!need(u, res)) return;
  const r = await db().execute({ sql: 'select * from pets where user_id=? order by id', args: [u.id] });
  res.json({ pets: r.rows });
});

app.post('/api/pets', writeLimit, async (req, res) => {
  await ready();
  const u = await currentUser(req);
  if (!need(u, res)) return;
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const species = String(b.species || '').trim();
  const breed = String(b.breed || '').trim();
  const gender = ['ذكر', 'أنثى'].includes(b.gender) ? b.gender : null;
  const birthYear = Number(b.birth_year) || null;
  const ageYears = b.age_years === '' || b.age_years == null ? null : Number(b.age_years);
  const weight = Number(b.weight) || null;
  const notes = String(b.notes || '').trim();
  const mon = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 20) : null);
  const yr = (v) => { const n = Number(v); return Number.isFinite(n) && n > 1990 && n <= new Date().getFullYear() + 1 ? n : null; };
  if (name.length < 2) return fail(res, 400, 'اكتب اسم الحيوان.');
  if (!['كلب', 'قطة', 'طائر', 'أرنب', 'ماعز', 'أغنام', 'أخرى'].includes(species)) return fail(res, 400, 'اختر نوع الحيوان.');
  if (birthYear && (birthYear < 1990 || birthYear > new Date().getFullYear())) return fail(res, 400, 'سنة الميلاد غير صحيحة.');
  if (ageYears !== null && (ageYears < 0 || ageYears > 40)) return fail(res, 400, 'العمر غير صحيح.');
  if (weight !== null && (weight <= 0 || weight > 120)) return fail(res, 400, 'الوزن غير صحيح.');
  const r = await db().execute({
    sql: 'insert into pets(user_id,name,species,breed,birth_year,weight,notes,created_at,gender,age_years,last_vaccine_month,last_vaccine_year,last_deworm_month,last_deworm_year,farm_pox_month,farm_fmd_month,farm_myco_month) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) returning *',
    args: [u.id, name, species, breed || null, birthYear, weight, notes || null, nowIso(), gender, ageYears, mon(b.last_vaccine_month), yr(b.last_vaccine_year), mon(b.last_deworm_month), yr(b.last_deworm_year), mon(b.farm_pox_month), mon(b.farm_fmd_month), mon(b.farm_myco_month)],
  });
  res.status(201).json({ pet: r.rows[0] });
});

app.delete('/api/pets/:id', async (req, res) => {
  await ready();
  const u = await currentUser(req);
  if (!need(u, res)) return;
  const booked = await db().execute({ sql: "select id from appointments where pet_id=? and user_id=? and status='confirmed' and day>=date('now')", args: [Number(req.params.id), u.id] });
  if (booked.rows.length) return fail(res, 409, 'الحيوان ده عليه حجز قادم، الغ الحجز الأول.');
  await db().execute({ sql: 'delete from pets where id=? and user_id=?', args: [Number(req.params.id), u.id] });
  res.json({ ok: true });
});

// ---------- appointments ----------
app.get('/api/slots', async (req, res) => {
  await ready();
  const vetId = Number(req.query.vet_id);
  const r = await db().execute({ sql: "select day,time,taken from slots where vet_id=? and day>=date('now') order by day,time", args: [vetId] });
  res.json({ slots: r.rows });
});

app.post('/api/appointments', writeLimit, idempotent, async (req, res) => {
  await ready();
  const u = await currentUser(req);
  if (!need(u, res)) return;
  const petId = Number(req.body.pet_id), vetId = Number(req.body.vet_id), serviceId = Number(req.body.service_id);
  const day = String(req.body.day || ''), time = String(req.body.time || '');
  const notes = String(req.body.notes || '').trim();
  if (!petId || !vetId || !serviceId) return fail(res, 400, 'اختر الحيوان والطبيب والخدمة.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !TIMES.includes(time)) return fail(res, 400, 'اختر يوم ووقت من المتاح.');
  const today = new Date().toISOString().slice(0, 10);
  if (Number.isNaN(Date.parse(day))) return fail(res, 400, 'التاريخ غير صحيح.');
  if (day < today) return fail(res, 400, 'مينفعش تحجز في تاريخ فات.');
  const pet = await db().execute({ sql: 'select id from pets where id=? and user_id=?', args: [petId, u.id] });
  if (!pet.rows.length) return fail(res, 403, 'الحيوان ده مش مسجل على حسابك.');
  const svc = await db().execute({ sql: 'select * from services where id=?', args: [serviceId] });
  if (!svc.rows.length) return fail(res, 404, 'الخدمة غير موجودة.');
  const slot = await db().execute({ sql: 'select * from slots where vet_id=? and day=? and time=?', args: [vetId, day, time] });
  if (!slot.rows.length) return fail(res, 409, 'الميعاد ده غير متاح.');
  if (Number(slot.rows[0].taken)) return fail(res, 409, 'الميعاد ده محجوز. اختر ميعاد تاني.');
  const claim = await db().execute({ sql: 'update slots set taken=1 where id=? and taken=0', args: [slot.rows[0].id] });
  if (Number(claim.rowsAffected) !== 1) return fail(res, 409, 'الميعاد ده اتحجز في نفس اللحظة. اختر ميعاد تاني.');
  const r = await db().execute({
    sql: 'insert into appointments(user_id,pet_id,vet_id,service_id,day,time,status,price,notes,created_at) values(?,?,?,?,?,?,?,?,?,?) returning *',
    args: [u.id, petId, vetId, serviceId, day, time, 'confirmed', svc.rows[0].price, notes || null, nowIso()],
  });
  res.status(201).json({ appointment: r.rows[0] });
});

app.get('/api/appointments', async (req, res) => {
  await ready();
  const u = await currentUser(req);
  if (!need(u, res)) return;
  const r = await db().execute({
    sql: `select a.*, p.name as pet_name, p.species as pet_species, v.name as vet_name, v.title as vet_title, s.name as service_name, s.duration_min
          from appointments a join pets p on p.id=a.pet_id join vets v on v.id=a.vet_id join services s on s.id=a.service_id
          where a.user_id=? order by a.day desc, a.time desc`,
    args: [u.id],
  });
  res.json({ appointments: r.rows });
});

app.post('/api/appointments/:id/cancel', async (req, res) => {
  await ready();
  const u = await currentUser(req);
  if (!need(u, res)) return;
  const id = Number(req.params.id);
  const a = await db().execute({ sql: 'select * from appointments where id=? and user_id=?', args: [id, u.id] });
  if (!a.rows.length) return fail(res, 404, 'الحجز غير موجود.');
  if (a.rows[0].status !== 'confirmed') return fail(res, 409, 'الحجز ملغي بالفعل.');
  await db().batch([
    { sql: "update appointments set status='cancelled' where id=?", args: [id] },
    { sql: 'update slots set taken=0 where vet_id=? and day=? and time=?', args: [a.rows[0].vet_id, a.rows[0].day, a.rows[0].time] },
  ], 'write');
  res.json({ ok: true });
});

// ---------- cart & orders ----------
app.get('/api/cart', async (req, res) => {
  await ready();
  const u = await currentUser(req);
  if (!need(u, res)) return;
  const r = await db().execute({
    sql: 'select c.id, c.qty, p.id as product_id, p.name, p.price, p.emoji, p.stock from cart c join products p on p.id=c.product_id where c.user_id=? order by c.id',
    args: [u.id],
  });
  const total = r.rows.reduce((s, x) => s + Number(x.price) * Number(x.qty), 0);
  res.json({ items: r.rows, total });
});

app.post('/api/cart', writeLimit, async (req, res) => {
  await ready();
  const u = await currentUser(req);
  if (!need(u, res)) return;
  const productId = Number(req.body.product_id);
  const qty = Math.max(1, Math.min(20, Number(req.body.qty) || 1));
  const p = await db().execute({ sql: 'select * from products where id=?', args: [productId] });
  if (!p.rows.length) return fail(res, 404, 'المنتج غير موجود.');
  if (Number(p.rows[0].stock) < qty) return fail(res, 409, 'الكمية المتاحة أقل من كده.');
  await db().execute({ sql: 'insert into cart(user_id,product_id,qty) values(?,?,?) on conflict(user_id,product_id) do update set qty=min(qty+excluded.qty,20)', args: [u.id, productId, qty] });
  res.json({ ok: true });
});

app.post('/api/cart/update', writeLimit, async (req, res) => {
  await ready();
  const u = await currentUser(req);
  if (!need(u, res)) return;
  const itemId = Number(req.body.item_id), qty = Number(req.body.qty);
  if (qty <= 0) { await db().execute({ sql: 'delete from cart where id=? and user_id=?', args: [itemId, u.id] }); return res.json({ ok: true }); }
  await db().execute({ sql: 'update cart set qty=? where id=? and user_id=?', args: [Math.min(20, qty), itemId, u.id] });
  res.json({ ok: true });
});

app.post('/api/checkout', writeLimit, idempotent, async (req, res) => {
  await ready();
  const u = await currentUser(req);
  if (!need(u, res)) return;
  const address = String(req.body.address || '').trim();
  const phone = String(req.body.phone || '').trim();
  if (address.length < 10) return fail(res, 400, 'اكتب العنوان بالتفصيل (10 حروف على الأقل).');
  if (!PHONE_RE.test(phone)) return fail(res, 400, 'رقم الموبايل غير صحيح.');
  const items = await db().execute({ sql: 'select c.id, c.qty, p.id as product_id, p.name, p.price, p.stock from cart c join products p on p.id=c.product_id where c.user_id=?', args: [u.id] });
  if (!items.rows.length) return fail(res, 409, 'السلة فاضية.');
  for (const it of items.rows) if (Number(it.qty) > Number(it.stock)) return fail(res, 409, `الكمية المتاحة من ${it.name} أقل من المطلوب.`);
  const total = items.rows.reduce((s, x) => s + Number(x.price) * Number(x.qty), 0);
  const o = await db().execute({ sql: 'insert into orders(user_id,total,status,address,phone,created_at) values(?,?,?,?,?,?) returning id', args: [u.id, total, 'pending', address, phone, nowIso()] });
  const orderId = o.rows[0].id;
  const stmts = items.rows.map((it) => ({ sql: 'insert into order_items(order_id,product_id,name,qty,price) values(?,?,?,?,?)', args: [orderId, it.product_id, it.name, it.qty, it.price] }));
  for (const it of items.rows) stmts.push({ sql: 'update products set stock=stock-? where id=?', args: [it.qty, it.product_id] });
  stmts.push({ sql: 'delete from cart where user_id=?', args: [u.id] });
  await db().batch(stmts, 'write');
  res.status(201).json({ order: { id: orderId, total } });
});

app.get('/api/orders', async (req, res) => {
  await ready();
  const u = await currentUser(req);
  if (!need(u, res)) return;
  const r = await db().execute({ sql: 'select * from orders where user_id=? order by id desc', args: [u.id] });
  res.json({ orders: r.rows });
});

// ---------- chat ----------
app.get('/api/threads', async (req, res) => {
  await ready();
  const u = await currentUser(req);
  if (!need(u, res)) return;
  let r = await db().execute({ sql: 'select * from threads where user_id=? order by id desc', args: [u.id] });
  if (!r.rows.length) {
    const t = await db().execute({ sql: 'insert into threads(user_id,subject,created_at) values(?,?,?) returning *', args: [u.id, 'استفسار عن موعد', nowIso()] });
    await db().execute({ sql: 'insert into messages(thread_id,sender,body,created_at) values(?,?,?,?)', args: [t.rows[0].id, 'clinic', 'أهلاً بيك في عيادة Vet Care. اكتب استفسارك وفريق الاستقبال هيرد عليك.', nowIso()] });
    r = await db().execute({ sql: 'select * from threads where user_id=? order by id desc', args: [u.id] });
  }
  res.json({ threads: r.rows });
});

app.get('/api/threads/:id/messages', async (req, res) => {
  await ready();
  const u = await currentUser(req);
  if (!need(u, res)) return;
  const t = await db().execute({ sql: 'select * from threads where id=? and user_id=?', args: [Number(req.params.id), u.id] });
  if (!t.rows.length) return fail(res, 404, 'المحادثة غير موجودة.');
  const m = await db().execute({ sql: 'select * from messages where thread_id=? order by id', args: [Number(req.params.id)] });
  res.json({ messages: m.rows });
});

app.post('/api/threads/:id/messages', writeLimit, async (req, res) => {
  await ready();
  const u = await currentUser(req);
  if (!need(u, res)) return;
  const tid = Number(req.params.id);
  const body = String(req.body.body || '').trim();
  if (!body) return fail(res, 400, 'اكتب رسالة.');
  if (body.length > 1000) return fail(res, 400, 'الرسالة طويلة جداً.');
  const t = await db().execute({ sql: 'select id from threads where id=? and user_id=?', args: [tid, u.id] });
  if (!t.rows.length) return fail(res, 404, 'المحادثة غير موجودة.');
  const m = await db().execute({ sql: 'insert into messages(thread_id,sender,body,created_at) values(?,?,?,?) returning *', args: [tid, 'user', body, nowIso()] });
  await db().execute({ sql: 'insert into messages(thread_id,sender,body,created_at) values(?,?,?,?)', args: [tid, 'clinic', 'وصلتنا رسالتك، فريق الاستقبال هيرد عليك خلال دقائق.', nowIso()] });
  res.status(201).json({ message: m.rows[0] });
});

// ---------- shell ----------
app.get('/app.css', (req, res) => { res.type('text/css').send(require('./assets').css); });
app.get('/app.js', (req, res) => { res.type('application/javascript').send(require('./assets').js); });
// حالة الجو للمشي (Open-Meteo) — بيتحمّل كسكريبت منفصل عشان أي فشل فيه ميكسرش التطبيق
app.get('/live.js', (req, res) => { res.type('application/javascript').send(require('./live')); });
app.get('/img/cat.jpg', (req, res) => { res.type('image/jpeg').send(Buffer.from(require('./assets').imgCat, 'base64')); });
app.get('/img/dog.jpg', (req, res) => { res.type('image/jpeg').send(Buffer.from(require('./assets').imgDog, 'base64')); });
app.get('/google1eb400381aa94107.html', (req, res) => {
  res.type('text/plain').send(require('./assets').verifyHtml);
});
app.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(require('./assets').robots);
});
app.get('/sitemap.xml', (req, res) => {
  res.type('application/xml').send(require('./assets').sitemap);
});
app.get('/api/health', async (req, res) => {
  await ready();
  const r = await db().execute('select count(*) as c from services');
  res.json({
    ok: true,
    services: Number(r.rows[0].c),
    db: !!process.env.TURSO_DATABASE_URL,
    uptime_s: Math.round(process.uptime()),
    request_id: req.id,
  });
});
app.get('*', (req, res) => {
  res.type('html').send(require('./assets').shell.replace('</body>', '<script src="/live.js" defer></script></body>'));
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  http.log('error', 'unhandled_error', {
    id: req.id,
    method: req.method,
    path: req.path,
    err: String(err && err.message),
    stack: String(err && err.stack).split('\n').slice(0, 4).join(' | '),
  });
  if (res.headersSent) return;
  res.status(500).json({ error: 'حصل خطأ في السيرفر، جرب تاني.' });
});

module.exports = app;
