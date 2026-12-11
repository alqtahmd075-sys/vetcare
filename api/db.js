// Vet Care — data layer. Turso (libSQL over HTTPS) in production, local file in dev.
const { createClient } = require('@libsql/client');

let client = null;
function db() {
  if (client) return client;
  const url = process.env.TURSO_DATABASE_URL;
  client = url
    ? createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN })
    : createClient({ url: 'file:' + (process.env.DB_PATH || '/tmp/vetcare.db') });
  return client;
}

const DDL = [
  `create table if not exists users(
     id integer primary key autoincrement,
     name text not null,
     phone text not null unique,
     pass_hash text not null,
     pass_salt text not null,
     role text not null default 'owner',
     created_at text not null
   )`,
  `create table if not exists sessions(
     token text primary key,
     user_id integer not null,
     created_at text not null
   )`,
  `create table if not exists login_attempts(
     id integer primary key autoincrement,
     ip text not null,
     phone text not null,
     ok integer not null,
     ts text not null
   )`,
  `create index if not exists login_attempts_ts on login_attempts(ts)`,
  `create table if not exists pets(
     id integer primary key autoincrement,
     user_id integer not null,
     name text not null,
     species text not null,
     breed text,
     birth_year integer,
     weight real,
     notes text,
     created_at text not null
   )`,
  `create table if not exists services(
     id integer primary key autoincrement,
     slug text not null unique,
     name text not null,
     description text not null,
     price real not null,
     duration_min integer not null,
     category text not null,
     icon text not null,
     sort integer not null default 0
   )`,
  `create table if not exists vets(
     id integer primary key autoincrement,
     name text not null,
     title text not null,
     specialty text not null,
     bio text not null,
     rating real not null,
     reviews_count integer not null,
     years integer not null,
     color text not null
   )`,
  `create table if not exists vet_services(
     vet_id integer not null,
     service_id integer not null,
     primary key (vet_id, service_id)
   )`,
  `create table if not exists slots(
     id integer primary key autoincrement,
     vet_id integer not null,
     day text not null,
     time text not null,
     taken integer not null default 0,
     unique(vet_id, day, time)
   )`,
  `create table if not exists appointments(
     id integer primary key autoincrement,
     user_id integer not null,
     pet_id integer not null,
     vet_id integer not null,
     service_id integer not null,
     day text not null,
     time text not null,
     status text not null default 'confirmed',
     price real not null,
     notes text,
     created_at text not null
   )`,
  `create table if not exists products(
     id integer primary key autoincrement,
     name text not null,
     category text not null,
     price real not null,
     old_price real,
     stock integer not null default 0,
     description text not null,
     emoji text not null
   )`,
  `create table if not exists cart(
     id integer primary key autoincrement,
     user_id integer not null,
     product_id integer not null,
     qty integer not null,
     unique(user_id, product_id)
   )`,
  `create table if not exists orders(
     id integer primary key autoincrement,
     user_id integer not null,
     total real not null,
     status text not null,
     address text not null,
     phone text not null,
     created_at text not null
   )`,
  `create table if not exists order_items(
     id integer primary key autoincrement,
     order_id integer not null,
     product_id integer not null,
     name text not null,
     qty integer not null,
     price real not null
   )`,
  `create table if not exists threads(
     id integer primary key autoincrement,
     user_id integer not null,
     subject text not null,
     created_at text not null
   )`,
  `create table if not exists messages(
     id integer primary key autoincrement,
     thread_id integer not null,
     sender text not null,
     body text not null,
     created_at text not null
   )`,
];

// Sample catalogue. Clearly sample data: a made-up clinic, its staff, prices in EGP.
const SERVICES = [
  ['checkup', 'كشف عام', 'فحص شامل للحيوان مع تقرير حالة وتوصيات الرعاية.', 150, 30, 'general', 'stethoscope', 1],
  ['vaccine', 'تطعيمات', 'تطعيمات دورية موثقة في شهادة التطعيم، مع متابعة المواعيد القادمة.', 200, 20, 'general', 'syringe', 2],
  ['dental', 'تنظيف الأسنان', 'إزالة الجير وتلميع الأسنان تحت تخدير آمن.', 450, 45, 'care', 'tooth', 3],
  ['grooming', 'حمام وتنظيف', 'حمام وتنظيف وتمشيط وقص أظافر للقطط والكلاب.', 180, 40, 'care', 'scissors', 4],
  ['surgery', 'عمليات جراحية', 'عمليات التعقيم والجراحات العامة بغرفة عمليات مجهزة.', 1500, 90, 'advanced', 'scalpel', 5],
  ['xray', 'أشعة وسونار', 'أشعة سينية وسونار تشخيصي مع قراءة الطبيب.', 350, 30, 'advanced', 'xray', 6],
  ['lab', 'تحاليل دم', 'تحاليل دم شاملة وصورة دم كاملة بنتائج في نفس اليوم.', 300, 20, 'advanced', 'flask', 7],
  ['emergency', 'حالة طارئة', 'استقبال الحالات الطارئة على مدار اليوم.', 250, 30, 'general', 'alert', 8],
];

const VETS = [
  ['د. سارة عبد الرحمن', 'استشاري طب الحيوان الداخلي', 'باطنة وقطط', 'خبرة 12 سنة في باطنة القطط والكلاب، ومتابعة الأمراض المزمنة والحميات.', 4.9, 214, 12, '#1F6E5A'],
  ['د. محمود الشافعي', 'أخصائي جراحة وتخدير', 'جراحة عامة', 'أجرى أكثر من 1800 عملية تعقيم وجراحات أنسجة في عيادات القاهرة.', 4.8, 168, 9, '#2F7D6B'],
  ['د. نهى كمال', 'أخصائية جلدية وتغذية', 'جلدية وتغذية', 'تتعامل مع الحساسية الجلدية وتساقط الشعر وأنظمة التغذية العلاجية.', 4.7, 132, 7, '#256A57'],
];

const PRODUCTS = [
  ['Purina One Bifensis دراي فود قطط 450 جم', 'food', 380, 430, 24, 'دراي فود كامل للقطط البالغة بنسبة بروتين عالية.', ''],
  ['Pedigree Dentastix 720 جم', 'care', 240, null, 18, 'أعواد مضغ لصحة الفم والأسنان للكلاب.', ''],
  ['Friskies Purina طعام رطب قطط 400 جم', 'food', 45, null, 60, 'علبة طعام رطب بنكهة اللحم والدجاج.', ''],
  ['Wild سلمون بالتوت الأزرق - رطب كلاب', 'food', 65, null, 40, 'طعام رطب للكلاب بالسلمون والتوت الأزرق.', ''],
  ['Aika Kiveton مكمل فيتامينات 100 جم', 'health', 190, 220, 14, 'فيتامينات ومكمل غذائي للكلاب والقطط.', ''],
  ['لقاح رباعي للكلاب', 'health', 95, null, 20, 'لقاح سنوي للكلاب ضد الأمراض الفيروسية الشائعة.', ''],
  ['لقاح القطط الخماسي', 'health', 85, null, 25, 'لقاح سنوي للقطط ضد الأمراض الفيروسية الشائعة.', ''],
  ['لقاح الأغنام', 'health', 120, null, 12, 'لقاح للحيوانات الزراعية ضد الأمراض الموسمية.', ''],
];

const TIMES = ['10:00', '11:00', '12:00', '13:00', '15:00', '16:00', '17:00', '18:00'];

function dayString(offsetDays) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  const y = d.getUTCFullYear(), m = String(d.getUTCMonth() + 1).padStart(2, '0'), day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

async function migrate() {
  const d = db();
  const cols = [
    'gender text', 'age_years integer', 'last_vaccine_month text', 'last_vaccine_year integer',
    'last_deworm_month text', 'last_deworm_year integer',
    'farm_pox_month text', 'farm_fmd_month text', 'farm_myco_month text',
  ];
  for (const c of cols) {
    try { await d.execute(`alter table pets add column ${c}`); } catch (e) { /* already there */ }
  }
}

async function seedIfEmpty() {
  const d = db();
  const s = await d.execute('select count(*) as c from services');
  if (Number(s.rows[0].c) > 0) return { seeded: false };

  const stmts = [];
  for (const r of SERVICES) stmts.push({ sql: 'insert into services(slug,name,description,price,duration_min,category,icon,sort) values(?,?,?,?,?,?,?,?)', args: r });
  for (const r of VETS) stmts.push({ sql: 'insert into vets(name,title,specialty,bio,rating,reviews_count,years,color) values(?,?,?,?,?,?,?,?)', args: r });
  for (const r of PRODUCTS) stmts.push({ sql: 'insert into products(name,category,price,old_price,stock,description,emoji) values(?,?,?,?,?,?,?)', args: r });
  for (let v = 1; v <= VETS.length; v++) for (const sv of [1, 2, 3, 4, 5, 6, 7, 8]) stmts.push({ sql: 'insert into vet_services(vet_id,service_id) values(?,?)', args: [v, sv] });
  for (let off = 0; off < 14; off++) for (let v = 1; v <= VETS.length; v++) for (const t of TIMES) {
    stmts.push({ sql: 'insert or ignore into slots(vet_id,day,time,taken) values(?,?,?,0)', args: [v, dayString(off), t] });
  }
  await d.batch(stmts, 'write');
  return { seeded: true };
}

let ready = null;
function ready_() {
  if (!ready) {
    ready = (async () => {
      const d = db();
      await d.batch(DDL.map((sql) => ({ sql, args: [] })), 'write');
      await migrate();
      await seedIfEmpty();
      // top up slots for the next fortnight so the calendar never runs dry
      const stmts = [];
      for (let off = 0; off < 14; off++) for (let v = 1; v <= 3; v++) for (const t of TIMES) {
        stmts.push({ sql: 'insert or ignore into slots(vet_id,day,time,taken) values(?,?,?,0)', args: [v, dayString(off), t] });
      }
      await d.batch(stmts, 'write');
    })();
  }
  return ready;
}

module.exports = { db, ready: ready_, dayString, TIMES };
