/* Vet Care client. Vanilla JS, hash routing. */
const S = { user: null };
const el = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function api(path, opts) {
  const o = Object.assign({ headers: {} }, opts || {});
  if (o.body && typeof o.body !== 'string') { o.body = JSON.stringify(o.body); o.headers['Content-Type'] = 'application/json'; }
  const r = await fetch(path, o);
  let data = {};
  try { data = await r.json(); } catch (e) {}
  if (!r.ok) { const err = new Error(data.error || 'حصل خطأ، جرب تاني.'); err.status = r.status; throw err; }
  return data;
}

let toastTimer = null;
function toast(msg) {
  const t = el('toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2600);
}
function money(n) { return Number(n).toLocaleString('ar-EG', { maximumFractionDigits: 0 }) + ' ج.م'; }

const AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
function dayParts(iso) { const d = new Date(iso + 'T00:00:00'); return { name: AR_DAYS[d.getDay()], num: d.getDate(), month: AR_MONTHS[d.getMonth()] }; }
function dayLabel(iso) { const p = dayParts(iso); return p.name + ' ' + p.num + ' ' + p.month; }

const ICONS = { stethoscope: '🩺', syringe: '💉', tooth: '🦷', scissors: '✂️', scalpel: '🔬', xray: '🩻', flask: '🧪', alert: '🚨' };


const PRODUCT_ART = {1:'pk-dry-cat',2:'pk-dry-dog',3:'pk-wet-cat',4:'pk-wet-dog',5:'pk-vitamins',6:'pa-6',7:'pa-7',8:'pa-8'};
const CAT_LABEL = {food:'طعام',care:'عناية',health:'صحة',toys:'ألعاب'};
function art(p){
  const f = PRODUCT_ART[String(p.id)];
  if (f) return '<img src="/img/' + f + '.jpg" alt="">';
  return '<span class="noart">' + (CAT_LABEL[p.category] || '') + '</span>';
}

const ROUTES = [
  [/^#?\/?$/, 'home'], [/^#\/services$/, 'services'], [/^#\/vets$/, 'vets'],
  [/^#\/vet\/(\d+)$/, 'vet'], [/^#\/pets$/, 'pets'], [/^#\/appointments$/, 'appointments'],
  [/^#\/shop$/, 'shop'], [/^#\/cart$/, 'cart'], [/^#\/checkout$/, 'checkout'],
  [/^#\/chat$/, 'chat'], [/^#\/chat\/(\d+)$/, 'thread'], [/^#\/account$/, 'account'],
  [/^#\/start$/, 'start'], [/^#\/welcome$/, 'welcome'], [/^#\/kind$/, 'kind'],
  [/^#\/type\/(pet|farm)$/, 'type'], [/^#\/petform\/([a-z]+)$/, 'petform'],
  [/^#\/pet\/(\d+)$/, 'petfile'], [/^#\/notifications$/, 'notifs'],
];

async function route() {
  const hash = location.hash || '#/';
  let name = 'home', arg = null;
  for (const pair of ROUTES) { const m = hash.match(pair[0]); if (m) { name = pair[1]; arg = m[1] || null; break; } }
  const view = el('view');
  view.innerHTML = '<div class="loading">جاري التحميل…</div>';
  try { await SCREENS[name](view, arg); }
  catch (e) { view.innerHTML = '<div class="empty"><div class="big">' + ic('paw') + '</div>' + esc(e.message) + '</div>'; }
  paintNav(name);
  const bare = ['start', 'welcome', 'kind', 'type', 'petform'].indexOf(name) >= 0;
  el('nav').style.display = bare ? 'none' : '';
  document.body.classList.toggle('bare', bare);
  document.body.classList.toggle('plain', name === 'petform');
  window.scrollTo(0, 0);
}
function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

function paintNav(active) {
  const map = [['#/', 'home', 'الرئيسية', '🏠'], ['#/services', 'services', 'الخدمات', '🩺'],
    ['#/appointments', 'appointments', 'حجوزاتي', '📅'], ['#/shop', 'shop', 'المتجر', '🛍️'], ['#/account', 'account', 'حسابي', '👤']];
  el('nav').innerHTML = map.map(function (it) {
    const on = it[1] === active || (it[1] === 'services' && active === 'vets') || (it[1] === 'shop' && (active === 'cart' || active === 'checkout'));
    return '<button class="' + (on ? 'on' : '') + '" onclick="go(\'' + it[0] + '\')"><span class="ni">' + it[3] + '</span>' + it[2] + '</button>';
  }).join('');
}

function header(title, sub, right) {
  return '<div class="hd"><div><h1>' + esc(title) + '</h1>' + (sub ? '<div class="sub">' + esc(sub) + '</div>' : '') + '</div><div class="spacer"></div>' + (right || '') + '</div>';
}
const SCREENS = {};

function vetRow(v) {
  return '<div class="item" onclick="go(\'#/vet/' + v.id + '\')"><div class="av" style="background:' + esc(v.color) + '22;color:' + esc(v.color) + '">🩺</div>' +
    '<div class="t"><b>' + esc(v.name) + '</b><span>' + esc(v.title) + '</span>' +
    '<div class="stars">★ ' + Number(v.rating).toFixed(1) + ' <span class="muted">(' + v.reviews_count + ' تقييم)</span></div></div></div>';
}

SCREENS.home = async (view) => {
  const res = await Promise.all([
    S.user ? api('/api/pets').catch(() => ({ pets: [] })) : Promise.resolve({ pets: [] }),
    S.user ? api('/api/appointments').catch(() => ({ appointments: [] })) : Promise.resolve({ appointments: [] }),
    api('/api/products'),
  ]);
  const pets = res[0].pets || [], appts = res[1].appointments || [], products = res[2].products || [];
  const today = new Date().toISOString().slice(0, 10);
  const next = appts.filter(function (a) { return a.status === 'confirmed' && a.day >= today; }).sort(function (a, b) { return a.day < b.day ? -1 : 1; })[0];
  const pet = pets[0];
  const name = S.user ? String(S.user.name || '').split(' ')[0] : '';
  const tiles = [['#/pets', '🐾', 'الحيوانات', 'ملفاتي'], ['#/pets', '💉', 'اللقاحات', 'التطعيمات'],
    ['#/shop', '💊', 'الأدوية', 'الصيدلية'], ['#/vets', '📅', 'المواعيد', 'العيادات']];
  view.innerHTML =
    '<div class="hd"><div><h1 style="font-size:17px">مرحبا' + (name ? ' ' + esc(name) : '') + '</h1>' +
    '<div class="sub">نتمنى لحيواناتك صحة أفضل</div></div><div class="spacer"></div>' +
    '<button class="icon-btn" onclick="go(\'#/notifications\')">' + ic('bell') + '</button>' +
    (S.user ? '' : '<button class="icon-btn" onclick="go(\'#/account\')">👤</button>') + '</div>' +
    (pet ? '<div class="wrap"><div class="petcard" onclick="go(\'#/pet/' + pet.id + '\')">' +
      '<div class="petav">' + (SPECIES_EMOJI[pet.species] || '🐾') + '</div>' +
      '<div class="t"><b>' + esc(pet.name) + '</b><span>' + esc(pet.species) +
      (pet.gender ? ' · ' + esc(pet.gender) : '') +
      (pet.age_years != null && pet.age_years !== '' ? ' · ' + (pet.age_years === 0 ? 'أقل من سنة' : esc(String(pet.age_years)) + ' سنة') : '') + '</span></div>' +
      '<span class="chev">&#8250;</span></div></div>'
      : '<div class="wrap"><div class="petcard add" onclick="go(\'#/welcome\')"><div class="petav">🐾</div>' +
        '<div class="t"><b>أضف حيوانك</b><span>عشان نتابع تطعيماته ومواعيده</span></div><span class="chev">&#8250;</span></div></div>') +
    '<div class="wrap"><div class="grid2 tiles">' + tiles.map(function (t) {
      return '<button class="tile2" onclick="go(\'' + t[0] + '\')"><span class="ic2">' + t[1] + '</span>' +
        '<b>' + t[2] + '</b><span class="sm">(' + t[3] + ')</span></button>';
    }).join('') + '</div></div>' +
    (next ? '<div class="wrap"><div class="remind"><div class="rt"><b>موعد ' + esc(next.service_name) + ' قادم</b>' +
      '<span>' + esc(next.pet_name) + ' — ' + esc(dayLabel(next.day)) + '</span>' +
      '<button class="btn small" onclick="go(\'#/appointments\')">عرض التفاصيل</button></div>' +
      '<div class="ric">📅</div></div></div>' : '') +
    '<div class="sec-title"><h3>منتجات مميزة</h3><a onclick="go(\'#/shop\')">عرض الكل</a></div>' +
    '<div class="prow">' + products.slice(0, 3).map(function (p) {
      return '<div class="pcard" onclick="go(\'#/shop\')"><div class="pimg">' + art(p) + '</div>' +
        '<b>' + esc(p.name.slice(0, 22)) + '</b><span class="price">' + money(p.price) + '</span></div>';
    }).join('') + '</div>';
};

SCREENS.petfile = async (view, id) => {
  if (!S.user) { go('#/account'); return; }
  const [petsRes, apptsRes] = await Promise.all([api('/api/pets'), api('/api/appointments').catch(() => ({ appointments: [] }))]);
  const pet = (petsRes.pets || []).filter(function (p) { return String(p.id) === String(id); })[0];
  if (!pet) { view.innerHTML = '<div class="empty"><div class="big">' + ic('paw') + '</div>الحيوان مش موجود.</div>'; return; }
  const appts = (apptsRes.appointments || []).filter(function (a) { return String(a.pet_id) === String(id); });
  const shots = [];
  if (pet.last_vaccine_month) shots.push(['التطعيم الثلاثي/الرباعي', pet.last_vaccine_month + (pet.last_vaccine_year ? ' ' + pet.last_vaccine_year : '')]);
  if (pet.last_deworm_month) shots.push(['تطعيم السعار', pet.last_deworm_month + (pet.last_deworm_year ? ' ' + pet.last_deworm_year : '')]);
  if (pet.farm_pox_month) shots.push(['تطعيم الجدري', pet.farm_pox_month]);
  if (pet.farm_fmd_month) shots.push(['حمى القلاعية', pet.farm_fmd_month]);
  if (pet.farm_myco_month) shots.push(['مايكوبلازما', pet.farm_myco_month]);
  view.innerHTML =
    '<div class="hd"><button class="icon-btn" onclick="go(\'#/pets\')">&#8250;</button>' +
    '<h1 class="hd-c">الملف الصحي للحيوان</h1><span class="hd-gap"></span></div>' +
    '<div class="wrap"><div class="filehero"><div class="fhemoji">' + (SPECIES_EMOJI[pet.species] || '🐾') + '</div>' +
    '<div class="fhname">' + esc(pet.name) + '</div></div>' +
    '<div class="chips">' +
    '<span class="chip"><b>النوع</b>' + esc(pet.species) + '</span>' +
    '<span class="chip"><b>العمر</b>' + (pet.age_years != null && pet.age_years !== '' ? (pet.age_years === 0 ? 'أقل من سنة' : esc(String(pet.age_years)) + ' سنة') : '—') + '</span>' +
    '<span class="chip"><b>الفصيلة</b>' + esc(pet.breed || '—') + '</span></div></div>' +
    '<div class="sec-title"><h3>التطعيمات</h3></div>' +
    '<div class="list">' + (shots.length ? shots.map(function (x) {
      return '<div class="item"><div class="av">💉</div><div class="t"><b>' + esc(x[0]) + '</b><span>' + esc(x[1]) + '</span></div></div>';
    }).join('') : '<div class="empty"><div class="big">' + ic('paw') + '</div>مفيش تطعيمات مسجلة للحيوان ده لسه.</div>') + '</div>' +
    '<div class="sec-title"><h3>الزيارات</h3></div>' +
    '<div class="list">' + (appts.length ? appts.map(function (a) {
      return '<div class="item"><div class="av">📅</div><div class="t"><b>' + esc(a.service_name) + '</b><span>' + esc(dayLabel(a.day)) + ' · ' + esc(a.time) + '</span>' +
        '<div class="muted">' + esc(a.status === 'confirmed' ? 'محجوز' : a.status === 'cancelled' ? 'ملغي' : a.status) + '</div></div></div>';
    }).join('') : '<div class="empty"><div class="big">' + ic('paw') + '</div>مفيش زيارات مسجلة.</div>') + '</div>';
};

SCREENS.notifs = async (view) => {
  const tabs = [['all', 'الكل'], ['vac', 'التطعيمات'], ['med', 'الأدوية'], ['appt', 'المواعيد']];
  const state = { t: 'all' };
  let items = [];
  if (S.user) {
    const [petsRes, apptsRes] = await Promise.all([api('/api/pets').catch(() => ({ pets: [] })), api('/api/appointments').catch(() => ({ appointments: [] }))]);
    (apptsRes.appointments || []).filter(function (a) { return a.status === 'confirmed'; }).forEach(function (a) {
      items.push({ k: 'appt', ic: 'calendar', t: 'موعد ' + a.service_name, s: a.pet_name + ' — ' + dayLabel(a.day) + ' · ' + a.time });
    });
    (petsRes.pets || []).forEach(function (p) {
      if (p.last_vaccine_month) items.push({ k: 'vac', ic: 'check', t: 'آخر تطعيم — ' + p.name, s: p.last_vaccine_month + (p.last_vaccine_year ? ' ' + p.last_vaccine_year : '') });
      if (p.last_deworm_month) items.push({ k: 'vac', ic: 'check', t: 'آخر تطعيم سعار — ' + p.name, s: p.last_deworm_month + (p.last_deworm_year ? ' ' + p.last_deworm_year : '') });
    });
  }
  function draw() {
    const list = state.t === 'all' ? items : items.filter(function (i) { return i.k === state.t; });
    el('nlist').innerHTML = list.length ? list.map(function (i) {
      return '<div class="item"><div class="av">' + ic(i.ic) + '</div><div class="t"><b>' + esc(i.t) + '</b><span>' + esc(i.s) + '</span></div></div>';
    }).join('') : '<div class="empty"><div class="big">' + ic('paw') + '</div>مفيش تنبيهات في القسم ده.</div>';
  }
  view.innerHTML = '<div class="hd"><button class="icon-btn" onclick="go(\'#/\')">&#8250;</button>' +
    '<h1 class="hd-c">الإشعارات والتنبيهات</h1><button class="icon-btn" onclick="toast(\'إعدادات التنبيهات قريبا\')">' + ic('gear') + '</button></div>' +
    '<div class="tabs" id="ntabs">' + tabs.map(function (t) {
      return '<button class="tab' + (t[0] === 'all' ? ' on' : '') + '" data-t="' + t[0] + '">' + t[1] + '</button>';
    }).join('') + '</div><div class="list" id="nlist"></div>';
  draw();
  view.querySelectorAll('#ntabs [data-t]').forEach(function (b) {
    b.addEventListener('click', function () {
      state.t = b.dataset.t;
      view.querySelectorAll('#ntabs [data-t]').forEach(function (x) { x.classList.toggle('on', x === b); });
      draw();
    });
  });
};

SCREENS.services = async (view) => {
  const services = (await api('/api/services')).services;
  const groups = [['general', 'خدمات عامة'], ['care', 'عناية'], ['advanced', 'تشخيص وجراحة']];
  view.innerHTML = header('الخدمات', 'كل خدمة بسعرها ومدة الجلسة') + groups.map(function (g) {
    return '<div class="sec-title"><h3>' + g[1] + '</h3></div><div class="list">' + services.filter((s) => s.category === g[0]).map((s) =>
      '<div class="item"><div class="av">' + (ICONS[s.icon] || '🐾') + '</div><div class="t"><b>' + esc(s.name) + '</b><span>' + esc(s.description) + '</span>' +
      '<div class="muted">' + s.duration_min + ' دقيقة</div></div><div class="price">' + money(s.price) + '</div></div>').join('') + '</div>';
  }).join('');
};

SCREENS.vets = async (view) => {
  const vets = (await api('/api/vets')).vets;
  view.innerHTML = header('الأطباء', 'اختر الطبيب واحجز معاه') + '<div class="list">' + vets.map(vetRow).join('') + '</div>';
};

SCREENS.vet = async (view, id) => {
  const d = await api('/api/vets/' + id);
  const v = d.vet, byDay = {};
  d.slots.forEach(function (s) { (byDay[s.day] = byDay[s.day] || []).push(s); });
  const days = Object.keys(byDay).filter((k) => byDay[k].some((s) => !Number(s.taken))).slice(0, 10);
  view.innerHTML = header(v.name, v.title, '<button class="icon-btn" onclick="go(\'#/vets\')">↩</button>') +
    '<div class="wrap"><div class="card"><div class="row"><div class="av" style="width:64px;height:64px;flex:0 0 64px;border-radius:18px;background:' + esc(v.color) + '22;color:' + esc(v.color) + ';font-size:26px">🩺</div>' +
    '<div class="t" style="flex:1"><b style="font-size:15px">' + esc(v.specialty) + '</b><span class="muted" style="display:block">' + v.years + ' سنة خبرة</span>' +
    '<div class="stars">★ ' + Number(v.rating).toFixed(1) + ' <span class="muted">(' + v.reviews_count + ')</span></div></div></div>' +
    '<div class="hr"></div><div class="muted" style="line-height:1.8">' + esc(v.bio) + '</div></div>' +
    '<div class="sec-title" style="margin-inline:0"><h3>الخدمات المتاحة</h3></div>' +
    '<div class="grid2">' + d.services.map((s) => '<div class="card" style="padding:12px"><b style="font-size:13px">' + esc(s.name) + '</b><div class="muted" style="margin-top:2px">' + s.duration_min + ' دقيقة</div><div class="price" style="margin-top:6px">' + money(s.price) + '</div></div>').join('') + '</div>' +
    '<div class="sec-title" style="margin-inline:0"><h3>مواعيد متاحة</h3></div>' +
    '<div class="days" id="days" style="padding-inline:0">' + days.map(function (day, i) { const p = dayParts(day); return '<button class="day' + (i === 0 ? ' on' : '') + '" data-day="' + day + '"><b>' + p.num + '</b><span>' + p.name + '</span></button>'; }).join('') + '</div>' +
    '<div class="times" id="times" style="padding-inline:0"></div>' +
    '<div class="field" style="margin-top:14px"><label>الحيوان</label><select id="pet"></select></div>' +
    '<div class="field"><label>الخدمة</label><select id="svc">' + d.services.map((s) => '<option value="' + s.id + '">' + esc(s.name) + ' — ' + money(s.price) + '</option>').join('') + '</select></div>' +
    '<button class="btn" id="bookBtn">تأكيد الحجز</button></div>';

  const state = { day: days[0] || null, time: null };
  function drawTimes() {
    const box = el('times');
    box.innerHTML = (byDay[state.day] || []).map((s) => '<button class="time' + (Number(s.taken) ? ' off' : '') + '" data-time="' + s.time + '">' + s.time + '</button>').join('');
    box.querySelectorAll('.time').forEach(function (b) {
      if (b.classList.contains('off')) return;
      b.addEventListener('click', function () {
        box.querySelectorAll('.time').forEach((x) => x.classList.remove('on'));
        b.classList.add('on'); state.time = b.dataset.time;
      });
    });
  }
  drawTimes();
  el('days').querySelectorAll('.day').forEach(function (b) {
    b.addEventListener('click', function () {
      el('days').querySelectorAll('.day').forEach((x) => x.classList.remove('on'));
      b.classList.add('on'); state.day = b.dataset.day; state.time = null; drawTimes();
    });
  });

  async function fillPets() {
    const sel = el('pet');
    if (!S.user) { sel.innerHTML = '<option value="">سجل الدخول الأول</option>'; return; }
    const pets = (await api('/api/pets')).pets;
    sel.innerHTML = pets.length ? pets.map((p) => '<option value="' + p.id + '">' + esc(p.name) + ' (' + esc(p.species) + ')</option>').join('') : '<option value="">مفيش حيوانات مسجلة</option>';
  }
  fillPets();

  el('bookBtn').addEventListener('click', async function () {
    if (!S.user) { toast('سجل الدخول الأول'); return go('#/account'); }
    if (!state.time) return toast('اختر ميعاد');
    const petId = el('pet').value;
    if (!petId) { toast('ضيف حيوان أول'); return go('#/pets'); }
    const btn = el('bookBtn'); btn.disabled = true; btn.textContent = 'جاري الحجز…';
    try {
      await api('/api/appointments', { method: 'POST', body: { pet_id: Number(petId), vet_id: Number(id), service_id: Number(el('svc').value), day: state.day, time: state.time } });
      toast('تم الحجز ✅'); go('#/appointments');
    } catch (e) {
      toast(e.message); btn.disabled = false; btn.textContent = 'تأكيد الحجز';
      const fresh = await api('/api/vets/' + id);
      fresh.slots.forEach(function (s) { (byDay[s.day] = byDay[s.day] || []); });
      fresh.slots.forEach(function (s) { const arr = byDay[s.day]; const old = arr.find((x) => x.time === s.time); if (old) old.taken = s.taken; });
      drawTimes();
    }
  });
};

SCREENS.appointments = async (view) => {
  if (!S.user) {
    view.innerHTML = header('حجوزاتي') + '<div class="empty"><div class="big">' + ic('paw') + '</div>سجل الدخول عشان تشوف حجوزاتك.<br><br><button class="btn" style="max-width:220px;margin:0 auto" onclick="go(\'#/account\')">تسجيل الدخول</button></div>';
    return;
  }
  const appointments = (await api('/api/appointments')).appointments;
  const today = new Date().toISOString().slice(0, 10);
  const up = appointments.filter((a) => a.day >= today && a.status === 'confirmed');
  const past = appointments.filter((a) => !(a.day >= today && a.status === 'confirmed'));
  function card(a) {
    return '<div class="card"><div class="row"><div class="t" style="flex:1"><b>' + esc(a.service_name) + '</b>' +
      '<span class="muted">' + esc(a.pet_name) + ' · ' + esc(a.vet_name) + '</span>' +
      '<div class="muted">' + esc(dayLabel(a.day)) + ' · ' + esc(a.time) + '</div></div>' +
      '<div style="text-align:end"><div class="price">' + money(a.price) + '</div><span class="status ' + a.status + '">' + (a.status === 'confirmed' ? 'مؤكد' : 'ملغي') + '</span></div></div>' +
      (a.status === 'confirmed' && a.day >= today ? '<div class="hr"></div><button class="btn ghost small" style="width:100%" data-cancel="' + a.id + '">إلغاء الحجز</button>' : '') + '</div>';
  }
  view.innerHTML = header('حجوزاتي', appointments.length + ' حجز') + (appointments.length
    ? '<div class="wrap">' + up.map(card).join('') + (past.length ? '<div class="sec-title" style="margin-inline:0"><h3>السابقة</h3></div>' + past.map(card).join('') : '') + '</div>'
    : '<div class="empty"><div class="big">' + ic('paw') + '</div>مفيش حجوزات لسه.<br><br><button class="btn" style="max-width:220px;margin:0 auto" onclick="go(\'#/vets\')">احجز ميعاد</button></div>');
  view.querySelectorAll('[data-cancel]').forEach(function (b) {
    b.addEventListener('click', async function () {
      if (!confirm('تلغي الحجز؟')) return;
      try { await api('/api/appointments/' + b.dataset.cancel + '/cancel', { method: 'POST' }); toast('تم إلغاء الحجز'); route(); }
      catch (e) { toast(e.message); }
    });
  });
};

/* ===== Screens from Ahmed's design set (Dec 10) ===== */
const PAW_SVG = '<svg class="paw" viewBox="0 0 200 200" aria-hidden="true"><g fill="#fff"><ellipse cx="54" cy="76" rx="19" ry="24"/><ellipse cx="90" cy="54" rx="20" ry="26"/><ellipse cx="126" cy="54" rx="20" ry="26"/><ellipse cx="162" cy="76" rx="19" ry="24"/><ellipse cx="108" cy="132" rx="49" ry="41"/></g><ellipse cx="108" cy="148" rx="13" ry="17" fill="#1C8A6C"/></svg>';
const PAW_GREY = '<svg class="paw" viewBox="0 0 200 200" aria-hidden="true"><g fill="#DDE0DA"><ellipse cx="54" cy="76" rx="19" ry="24"/><ellipse cx="90" cy="54" rx="20" ry="26"/><ellipse cx="126" cy="54" rx="20" ry="26"/><ellipse cx="162" cy="76" rx="19" ry="24"/><ellipse cx="108" cy="132" rx="49" ry="41"/></g></svg>';
const SPECIES_LABEL = { cat: 'قطة', dog: 'كلب', goat: 'ماعز', sheep: 'أغنام' };
const SPECIES_EMOJI = { 'قطة': '🐱', 'كلب': '🐶', 'ماعز': '🐐', 'أغنام': '🐑', 'طائر': '🐦', 'أرنب': '🐰', 'أخرى': '🐾' };
const AGE_OPTS = ['أقل من سنة', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'أكثر من 10'];
const VAC_YEARS = [2026, 2025, 2024, 2023, 2022, 2021, 2020];

SCREENS.start = async (view) => {
  view.innerHTML = '<div class="onb"><div class="splash-logo"><span>🐈</span><i>+</i></div>' +
    '<h2 class="onb-t">سكة العلاج البيطرية</h2>' +
    '<p class="onb-p">كل ما تحتاجه لرعاية حيوانك..<br>في مكان واحد</p>' +
    '<div class="onb-b"><button class="btn pill" onclick="go(\'#/\')">ابدأ &#187;&#187;</button></div></div>';
};

SCREENS.welcome = async (view) => {
  view.innerHTML = '<div class="onb">' + PAW_SVG +
    '<h2 class="onb-t">هل تود إضافة بيانات حيوانك؟</h2>' +
    '<div class="onb-b"><button class="btn pill" onclick="go(\'#/kind\')">نعم</button>' +
    '<button class="btn line pill" onclick="go(\'#/\')">ليس الآن</button></div></div>';
};

SCREENS.kind = async (view) => {
  view.innerHTML = '<div class="onb">' + PAW_SVG +
    '<h2 class="onb-t">ما نوع حيوانك؟</h2>' +
    '<div class="grid2 kinds">' +
    '<button class="kcard on" onclick="go(\'#/type/pet\')"><span>حيوان أليف</span><span class="kemoji">🐾</span></button>' +
    '<button class="kcard" onclick="go(\'#/type/farm\')"><span>حيوان مزرعة</span><span class="kemoji">🐄</span></button>' +
    '</div></div>';
};

SCREENS.type = async (view, kind) => {
  const farm = kind === 'farm';
  const cards = farm
    ? [['goat', 'ماعز', '🐐'], ['sheep', 'أغنام', '🐑']]
    : [['cat', 'قطة', '🐱'], ['dog', 'كلب', '🐶']];
  view.innerHTML = '<div class="sheetwrap"><div class="top">' + PAW_SVG +
    '<h2 class="onb-t">ما نوع حيوانك؟</h2></div>' +
    '<div class="sheet"><div class="grab"></div>' +
    '<h3 class="sheet-h">' + (farm ? 'اختر حيوان المزرعة' : 'اختر نوع حيواناتك الأليف') + '</h3>' +
    '<p class="sheet-sub">' + (farm ? 'يمكنك إختيار إما خروف أو ماعز' : 'يمكنك إختيار إما قطة أو كلب') + '</p>' +
    '<div class="tcards">' + cards.map(function (c) {
      return '<button class="tcard" onclick="go(\'#/petform/' + c[0] + '\')"><span class="tphoto">' + c[2] + '</span>' +
        '<span class="tlabel">' + c[1] + '</span><span class="tarrow">&#8592;</span></button>';
    }).join('') + '</div></div></div>';
};

SCREENS.petform = async (view, key) => {
  if (!S.user) { go('#/account'); return; }
  const farm = key === 'goat' || key === 'sheep';
  const species = SPECIES_LABEL[key] || 'قطة';
  const mon = AR_MONTHS.map(function (m) { return '<option>' + m + '</option>'; }).join('');
  const yr = VAC_YEARS.map(function (y) { return '<option>' + y + '</option>'; }).join('');
  const head = '<div class="hd"><button class="icon-btn" onclick="go(\'#/pets\')">&#8249;</button>' +
    '<h1 class="hd-c">' + (farm ? 'بيانات الحيوان (فردي/قطيع)' : 'بيانات الحيوان') + '</h1><span class="hd-gap"></span></div>';
  const dual = function (label, id) {
    return '<div class="frow"><label>' + label + '</label><div class="dual">' +
      '<div class="fld"><select id="' + id + 'm"><option value="">الشهر</option>' + mon + '</select></div>' +
      '<div class="fld"><select id="' + id + 'y"><option value="">السنة</option>' + yr + '</select></div></div></div>';
  };
  const single = function (label, id, placeholder, icon) {
    return '<div class="frow"><label>' + label + '</label><div class="fld">' +
      '<input id="' + id + '" placeholder="' + placeholder + '" autocomplete="off">' +
      (icon ? '<span class="mic">' + icon + '</span>' : '') + '</div></div>';
  };
  const body = farm
    ? '<div class="photo-pick"><div class="ph">' + SPECIES_EMOJI[species] + '</div><span>صورة (اختياري)</span></div>' +
      single('اسم الحيوان:', 'pn', 'مثال: كيتي', '') +
      dual('أخر تطيمة الجدري', 'pox') + dual('أخر تطيمة حمى القلاعية', 'fmd') + dual('أخر تطيمة مايكوبلازما (أبو الرمح)', 'myco')
    : '<div class="photo-pick"><div class="ph">' + SPECIES_EMOJI[species] + '<span class="cam">📷</span></div><span>أضف صورة (اختياري)</span></div>' +
      single('اسم الحيوان:', 'pn', 'مثال: كيتي', '') +
      '<div class="frow"><label>الجنس:</label><div class="seg" id="pg">' +
      '<button type="button" data-g="أنثى">&#9792; أنثى</button><button type="button" data-g="ذكر">&#9794; ذكر</button></div></div>' +
      '<div class="frow"><label>العمر</label><div class="fld"><select id="pa"><option value="">اختر العمر</option>' +
      AGE_OPTS.map(function (a, i) { return '<option value="' + (i === 0 ? 0 : i) + '">' + a + '</option>'; }).join('') + '</select></div></div>' +
      dual('أخر تطيمة (ثلاثي/رباعي)', 'vac') +
      single('الفصيلة', 'pb', 'من فضلك أدخل فصيلة حيوانك..', '🎤') +
      dual('أخر تطيمة سعار', 'dew');
  view.innerHTML = head + '<div class="form">' + body +
    '<div class="frow" id="nameErr" style="display:none"><div class="fld bad" style="min-height:auto;padding:8px 14px"><span style="color:#C2453D;font-size:12.5px">اكتب اسم الحيوان (حرفين على الأقل).</span></div></div>' +
    '<div class="savebar"><button class="btn pill" id="savePet">حفظ</button></div></div>';
  let gender = '';
  view.querySelectorAll('#pg [data-g]').forEach(function (b) {
    b.addEventListener('click', function () {
      gender = b.dataset.g;
      view.querySelectorAll('#pg [data-g]').forEach(function (x) { x.classList.toggle('on', x === b); });
    });
  });
  view.querySelector('#savePet').addEventListener('click', async function () {
    const v = function (id) { const e = view.querySelector('#' + id); return e ? e.value : ''; };
    const name = v('pn').trim();
    if (name.length < 2) { view.querySelector('#nameErr').style.display = 'block'; view.querySelector('#pn').focus(); return; }
    view.querySelector('#nameErr').style.display = 'none';
    const payload = farm
      ? { name: name, species: species, farm_pox_month: v('poxm'), farm_fmd_month: v('fmdm'), farm_myco_month: v('mycom') }
      : { name: name, species: species, gender: gender, age_years: v('pa'), breed: v('pb'),
          last_vaccine_month: v('vacm'), last_vaccine_year: v('vacy'),
          last_deworm_month: v('dewm'), last_deworm_year: v('dewy') };
    const btn = view.querySelector('#savePet'); btn.disabled = true;
    try { await api('/api/pets', { method: 'POST', body: payload }); toast('تم حفظ بيانات ' + name); go('#/pets'); }
    catch (e) { toast(e.message); btn.disabled = false; }
  });
};

SCREENS.pets = async (view) => {
  if (!S.user) { go('#/account'); return; }
  const pets = (await api('/api/pets')).pets;
  if (!pets.length) {
    view.innerHTML = '<div class="empty-paw">' + PAW_GREY + '<p>لا توجد حيوانات مضافة</p>' +
      '<div style="width:100%;max-width:420px;margin-top:auto"><button class="btn pill" onclick="go(\'#/welcome\')">+ أضف حيوانك</button></div></div>';
    return;
  }
  view.innerHTML = header('حيواناتي', pets.length + ' مسجل', '<button class="icon-btn" onclick="go(\'#/welcome\')">+</button>') +
    '<div class="list">' + pets.map(function (p) {
      const em = SPECIES_EMOJI[p.species] || '🐾';
      const bits = [p.species];
      if (p.gender) bits.push(p.gender);
      if (p.age_years != null && p.age_years !== '') bits.push(p.age_years === 0 ? 'أقل من سنة' : p.age_years + ' سنة');
      return '<div class="item" onclick="go(\'#/pet/' + p.id + '\')"><div class="av">' + em + '</div><div class="t"><b>' + esc(p.name) + '</b>' +
        '<span>' + esc(bits.join(' · ')) + '</span>' +
        (p.last_vaccine_month ? '<div class="muted">آخر تطيمة: ' + esc(p.last_vaccine_month) + (p.last_vaccine_year ? ' ' + esc(String(p.last_vaccine_year)) : '') + '</div>' : '') +
        '</div><button class="icon-btn" data-del="' + p.id + '">🗑️</button></div>';
    }).join('') + '</div>';
  view.querySelectorAll('[data-del]').forEach(function (b) {
    b.addEventListener('click', async function () {
      if (!confirm('تحذف الحيوان؟')) return;
      try { await api('/api/pets/' + b.dataset.del, { method: 'DELETE' }); toast('تم الحذف'); route(); }
      catch (e) { toast(e.message); }
    });
  });
};

async function addToCart(productId) {
  if (!S.user) { toast('سجل الدخول الأول'); go('#/account'); return; }
  try { await api('/api/cart', { method: 'POST', body: { product_id: productId, qty: 1 } }); toast('اتضاف للسلة 🛒'); }
  catch (e) { toast(e.message); }
}

SCREENS.shop = async (view) => {
  const products = (await api('/api/products')).products;
  const cats = [['all', 'الكل'], ['food', 'أكل'], ['care', 'عناية'], ['health', 'صحة'], ['toys', 'مستلزمات']];
  const state = { cat: 'all' };
  function draw() {
    const list = state.cat === 'all' ? products : products.filter((p) => p.category === state.cat);
    el('plist').innerHTML = list.map((p) =>
      '<div class="card"><div class="row"><div class="thumb">' + art(p) + '</div><div class="t" style="flex:1;min-width:0">' +
      '<b style="display:block;font-size:14px">' + esc(p.name) + '</b><div class="muted" style="font-size:12px">' + esc(p.description) + '</div>' +
      '<div class="row" style="margin-top:8px"><div class="price">' + money(p.price) + (p.old_price ? '<s>' + money(p.old_price) + '</s>' : '') + '</div>' +
      '<div class="spacer"></div><button class="btn small" data-add="' + p.id + '">' + (p.stock > 0 ? 'أضف' : 'خلص') + '</button></div></div></div></div>').join('');
    el('plist').querySelectorAll('[data-add]').forEach(function (b) {
      b.addEventListener('click', function () { addToCart(Number(b.dataset.add)); });
    });
  }
  view.innerHTML = header('المتجر', 'أدوية ومستلزمات توصلك للبيت', '<button class="icon-btn" onclick="go(\'#/cart\')">🛒</button>') +
    '<div class="tabs" id="cats">' + cats.map((c) => '<button class="tab' + (c[0] === 'all' ? ' on' : '') + '" data-cat="' + c[0] + '">' + c[1] + '</button>').join('') + '</div>' +
    '<div class="wrap" id="plist"></div>';
  draw();
  el('cats').querySelectorAll('.tab').forEach(function (b) {
    b.addEventListener('click', function () {
      el('cats').querySelectorAll('.tab').forEach((x) => x.classList.remove('on'));
      b.classList.add('on'); state.cat = b.dataset.cat; draw();
    });
  });
};

SCREENS.cart = async (view) => {
  if (!S.user) { go('#/account'); return; }
  const d = await api('/api/cart');
  view.innerHTML = header('السلة', d.items.length + ' صنف', '<button class="icon-btn" onclick="go(\'#/shop\')">↩</button>') + (d.items.length
    ? '<div class="wrap"><div class="list" style="padding:0">' + d.items.map((it) =>
      '<div class="item"><div class="thumb" style="width:52px;height:52px;flex:0 0 52px;font-size:22px">' + art(it) + '</div>' +
      '<div class="t"><b>' + esc(it.name) + '</b><span>' + money(it.price) + '</span></div>' +
      '<div class="row" style="gap:6px"><button class="icon-btn" data-q="' + it.id + '" data-v="' + (Number(it.qty) - 1) + '">−</button>' +
      '<b>' + it.qty + '</b><button class="icon-btn" data-q="' + it.id + '" data-v="' + (Number(it.qty) + 1) + '">+</button></div></div>').join('') + '</div>' +
      '<div class="card" style="margin-top:12px"><div class="row"><b>الإجمالي</b><div class="spacer"></div><div class="price">' + money(d.total) + '</div></div></div>' +
      '<button class="btn" style="margin-top:12px" onclick="go(\'#/checkout\')">إتمام الطلب</button></div>'
    : '<div class="empty"><div class="big">' + ic('paw') + '</div>السلة فاضية.<br><br><button class="btn" style="max-width:220px;margin:0 auto" onclick="go(\'#/shop\')">تسوق</button></div>');
  view.querySelectorAll('[data-q]').forEach(function (b) {
    b.addEventListener('click', async function () {
      try { await api('/api/cart/update', { method: 'POST', body: { item_id: Number(b.dataset.q), qty: Number(b.dataset.v) } }); route(); }
      catch (e) { toast(e.message); }
    });
  });
};

SCREENS.checkout = async (view) => {
  if (!S.user) { go('#/account'); return; }
  const d = await api('/api/cart');
  if (!d.items.length) { go('#/cart'); return; }
  view.innerHTML = header('تأكيد الطلب', 'الدفع عند الاستلام', '<button class="icon-btn" onclick="go(\'#/cart\')">↩</button>') +
    '<div class="wrap"><div class="card"><div class="field"><label>رقم الموبايل</label><input id="cphone" inputmode="tel" value="' + esc(S.user.phone) + '"><div class="err">رقم غير صحيح</div></div>' +
    '<div class="field"><label>العنوان بالتفصيل</label><textarea id="caddr" rows="3" placeholder="المدينة، الشارع، رقم العمارة، الدور"></textarea><div class="err">اكتب العنوان بالتفصيل</div></div></div>' +
    '<div class="card"><div class="row"><span>عدد الأصناف</span><div class="spacer"></div><b>' + d.items.length + '</b></div>' +
    '<div class="hr"></div><div class="row"><b>الإجمالي</b><div class="spacer"></div><div class="price">' + money(d.total) + '</div></div></div>' +
    '<button class="btn" id="pay" style="margin-top:12px">تأكيد الطلب</button>' +
    '<p class="muted center" style="margin-top:10px">الدفع عند الاستلام، مفيش أي دفع أونلاين.</p></div>';
  el('pay').addEventListener('click', async function () {
    const btn = el('pay'); btn.disabled = true; btn.textContent = 'جاري التأكيد…';
    try {
      const r = await api('/api/checkout', { method: 'POST', body: { address: el('caddr').value, phone: el('cphone').value } });
      toast('تم الطلب #' + r.order.id + ' ✅'); go('#/account');
    } catch (e) { toast(e.message); btn.disabled = false; btn.textContent = 'تأكيد الطلب'; }
  });
};

SCREENS.chat = async (view) => {
  if (!S.user) { go('#/account'); return; }
  const threads = (await api('/api/threads')).threads;
  view.innerHTML = header('المحادثة', 'كلم العيادة مباشرة') + '<div class="list">' + threads.map((t) =>
    '<div class="item" onclick="go(\'#/chat/' + t.id + '\')"><div class="av">💬</div><div class="t"><b>' + esc(t.subject) + '</b><span>عيادة Vet Care</span></div><div>›</div></div>').join('') + '</div>';
};

SCREENS.thread = async (view, id) => {
  if (!S.user) { go('#/account'); return; }
  const messages = (await api('/api/threads/' + id + '/messages')).messages;
  view.innerHTML = header('عيادة Vet Care', 'الرد خلال دقائق', '<button class="icon-btn" onclick="go(\'#/chat\')">↩</button>') +
    '<div class="chat" id="msgs">' + messages.map((m) =>
      '<div class="msg ' + m.sender + '">' + esc(m.body) + '<span class="t">' + new Date(m.created_at).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) + '</span></div>').join('') + '</div>' +
    '<div style="height:70px"></div>' +
    '<div class="composer"><input id="mi" placeholder="اكتب رسالتك…"><button class="btn" id="send">إرسال</button></div>';
  const box = el('msgs'); box.scrollTop = box.scrollHeight;
  async function send() {
    const v = el('mi').value.trim(); if (!v) return;
    el('mi').value = '';
    try { await api('/api/threads/' + id + '/messages', { method: 'POST', body: { body: v } }); route(); }
    catch (e) { toast(e.message); }
  }
  el('send').addEventListener('click', send);
  el('mi').addEventListener('keydown', function (e) { if (e.key === 'Enter') send(); });
};

function menu(ic, title, sub, href) {
  return '<div class="item" onclick="go(\'' + href + '\')"><div class="av">' + ic + '</div><div class="t"><b>' + title + '</b><span>' + sub + '</span></div><div>›</div></div>';
}

SCREENS.account = async (view) => {
  if (!S.user) {
    view.innerHTML = header('حسابي', 'سجل الدخول أو اعمل حساب جديد') +
      '<div class="wrap"><div class="card"><div class="tabs" style="padding:0 0 10px"><button class="tab on" id="tLogin">تسجيل الدخول</button><button class="tab" id="tSignup">حساب جديد</button></div>' +
      '<div id="fLogin"><div class="field"><label>رقم الموبايل</label><input id="lphone" inputmode="tel" placeholder="01xxxxxxxxx"><div class="err">رقم غير صحيح</div></div>' +
      '<div class="field"><label>كلمة المرور</label><input id="lpass" type="password"><div class="err">كلمة المرور قصيرة</div></div>' +
      '<button class="btn" id="doLogin">دخول</button></div>' +
      '<div id="fSignup" style="display:none"><div class="field"><label>الاسم</label><input id="sname" placeholder="اسمك"><div class="err">الاسم قصير</div></div>' +
      '<div class="field"><label>رقم الموبايل</label><input id="sphone" inputmode="tel" placeholder="01xxxxxxxxx"><div class="err">رقم غير صحيح</div></div>' +
      '<div class="field"><label>كلمة المرور</label><input id="spass" type="password"><div class="err">6 حروف على الأقل</div></div>' +
      '<button class="btn" id="doSignup">إنشاء الحساب</button></div></div></div>';
    function swap(login) {
      el('fLogin').style.display = login ? '' : 'none';
      el('fSignup').style.display = login ? 'none' : '';
      el('tLogin').classList.toggle('on', login); el('tSignup').classList.toggle('on', !login);
    }
    el('tLogin').addEventListener('click', function () { swap(true); });
    el('tSignup').addEventListener('click', function () { swap(false); });
    function bad(id, on) { const f = el(id).closest('.field'); if (f) f.classList.toggle('bad', !!on); }
    el('doLogin').addEventListener('click', async function () {
      const phone = el('lphone').value.trim(), pass = el('lpass').value;
      bad('lphone', !/^01\d{9}$/.test(phone)); bad('lpass', pass.length < 6);
      if (!/^01\d{9}$/.test(phone) || pass.length < 6) return;
      try { const r = await api('/api/auth/login', { method: 'POST', body: { phone, password: pass } }); S.user = r.user; toast('أهلاً ' + r.user.name); route(); }
      catch (e) { toast(e.message); }
    });
    el('doSignup').addEventListener('click', async function () {
      const name = el('sname').value.trim(), phone = el('sphone').value.trim(), pass = el('spass').value;
      bad('sname', name.length < 3); bad('sphone', !/^01\d{9}$/.test(phone)); bad('spass', pass.length < 6);
      if (name.length < 3 || !/^01\d{9}$/.test(phone) || pass.length < 6) return;
      try { const r = await api('/api/auth/signup', { method: 'POST', body: { name, phone, password: pass } }); S.user = r.user; toast('تم إنشاء الحساب ✅'); route(); }
      catch (e) { toast(e.message); }
    });
    return;
  }
  const res = await Promise.all([api('/api/pets'), api('/api/appointments'), api('/api/orders')]);
  const pets = res[0].pets, appointments = res[1].appointments, orders = res[2].orders;
  const today = new Date().toISOString().slice(0, 10);
  const up = appointments.filter((a) => a.status === 'confirmed' && a.day >= today).length;
  view.innerHTML = header('حسابي', S.user.name) +
    '<div class="wrap"><div class="card"><div class="row"><div class="av" style="width:56px;height:56px;flex:0 0 56px;border-radius:16px;font-size:24px">👤</div>' +
    '<div class="t" style="flex:1"><b>' + esc(S.user.name) + '</b><span>' + esc(S.user.phone) + '</span></div></div></div>' +
    '<div class="grid3" style="margin-top:10px"><div class="stat"><b>' + pets.length + '</b><span>حيوان</span></div>' +
    '<div class="stat"><b>' + up + '</b><span>حجز قادم</span></div><div class="stat"><b>' + orders.length + '</b><span>طلب</span></div></div>' +
    '<div class="list" style="padding:0;margin-top:14px">' +
    menu('🐾', 'حيواناتي', pets.length + ' مسجل', '#/pets') +
    menu('📅', 'حجوزاتي', up + ' قادم', '#/appointments') +
    menu('🛒', 'السلة', 'إتمام الطلب', '#/cart') +
    menu('💬', 'المحادثة', 'كلم العيادة', '#/chat') + '</div>' +
    (orders.length ? '<div class="sec-title" style="margin-inline:0"><h3>طلباتي</h3></div><div class="list" style="padding:0">' + orders.map((o) =>
      '<div class="item"><div class="av">📦</div><div class="t"><b>طلب #' + o.id + '</b><span>' + esc(o.address) + '</span></div><div class="price">' + money(o.total) + '</div></div>').join('') + '</div>' : '') +
    '<button class="btn line" style="margin-top:16px" id="logout">تسجيل الخروج</button></div>';
  el('logout').addEventListener('click', async function () { await api('/api/auth/logout', { method: 'POST' }); S.user = null; toast('تم الخروج'); go('#/'); });
};

(async function boot() {
  try { const r = await api('/api/me'); S.user = r.user; } catch (e) { S.user = null; }
  window.addEventListener('hashchange', route);
  route();
})();

/* ===== round 3: built to Ahmed's screens (photos, line icons, timeline, shop) ===== */
const IC = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V21h13V9.5"/>',
  store: '<path d="M4 8h16l-1 12H5L4 8Z"/><path d="M8.5 8V6a3.5 3.5 0 0 1 7 0v2"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/>',
  bell: '<path d="M6.5 9.5a5.5 5.5 0 0 1 11 0c0 4 1.5 5.5 1.5 5.5H5s1.5-1.5 1.5-5.5Z"/><path d="M10 18a2.2 2.2 0 0 0 4 0"/>',
  dots: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  heart: '<path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.6-7 9-7 9Z"/>',
  shield: '<path d="M12 3l7 3v5c0 4.4-3 8-7 10-4-2-7-5.6-7-10V6l7-3Z"/><path d="M9 12l2 2 4-4"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 4v2M12 18v2M4 12h2M18 12h2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M17.7 6.3l-1.4 1.4M7.7 16.3l-1.4 1.4"/>',
  paw: '<ellipse cx="7" cy="9" rx="1.9" ry="2.5"/><ellipse cx="12" cy="7.2" rx="2" ry="2.7"/><ellipse cx="17" cy="9" rx="1.9" ry="2.5"/><path d="M12 12.2c3.3 0 5.4 2.1 5.4 4.5 0 1.9-1.6 2.9-3.3 2.9-1 0-1.6-.4-2.1-.4s-1.1.4-2.1.4c-1.7 0-3.3-1-3.3-2.9 0-2.4 2.1-4.5 5.4-4.5Z"/>',
  syringe: '<path d="M14.5 3.5 20.5 9.5"/><path d="M17.5 6.5 8 16l-4 1 1-4L14.5 3.5"/><path d="M9.5 10.5 13 14"/>',
  pill: '<rect x="3" y="9" width="18" height="7" rx="3.5" transform="rotate(-40 12 12)"/><path d="M9.2 14.8 14.8 9.2"/>',
  cart: '<path d="M4 5h2.2l2.1 9.5h8.9L19.5 8H7"/><circle cx="10" cy="19" r="1.3"/><circle cx="17" cy="19" r="1.3"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  filter: '<path d="M4 7h16M7 12h10M10 17h4"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  chev: '<path d="M14 6l-6 6 6 6"/>',
  heart: '<path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.6-7 9-7 9Z"/>',
  edit: '<path d="M4 20h4l10-10-4-4L4 16v4Z"/><path d="M14 6l4 4"/>',
  plus: '<path d="M12 6v12M6 12h12"/>',
  minus: '<path d="M6 12h12"/>'
};
function ic(name, cls) {
  return '<svg class="ic ' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[name] || '') + '</svg>';
}
const CAT_AR = { health: 'أدوية', care: 'عناية', food: 'أكل', toys: 'مستلزمات' };
const PET_PHOTO = { 'قطة': '/img/cat.jpg', 'كلب': '/img/dog.jpg' };
function petPhoto(p) { return (p && PET_PHOTO[p.species]) || ''; }
function ageLine(p) {
  if (p.age_years != null && p.age_years !== '') return p.age_years === 0 ? 'أقل من سنة' : p.age_years + ' سنة';
  if (p.birth_year) return 'مولود ' + p.birth_year;
  return '';
}
function nextDoseDate(mon, yr) {
  const i = AR_MONTHS.indexOf(mon);
  if (i < 0 || !yr) return null;
  const d = new Date(Number(yr), i, 1);
  d.setMonth(d.getMonth() + 12);
  return d;
}
function fmtDate(d) { return AR_MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }

paintNav = function (active) {
  const map = [['#/', 'home', 'الرئيسية', 'home'], ['#/shop', 'shop', 'المتجر', 'store'],
    ['#/appointments', 'appointments', 'المواعيد', 'calendar'], ['#/notifications', 'notifs', 'الإشعارات', 'bell'],
    ['#/account', 'account', 'المزيد', 'dots']];
  el('nav').innerHTML = map.map(function (it) {
    const on = it[1] === active ||
      (it[1] === 'shop' && (active === 'cart' || active === 'checkout' || active === 'product')) ||
      (it[1] === 'appointments' && (active === 'vets' || active === 'vet'));
    return '<button class="' + (on ? 'on' : '') + '" onclick="go(\'' + it[0] + '\')"><span class="ni">' + ic(it[3]) + '</span>' + it[2] + '</button>';
  }).join('');
};

SCREENS.home = async (view) => {
  const res = await Promise.all([
    S.user ? api('/api/pets').catch(() => ({ pets: [] })) : Promise.resolve({ pets: [] }),
    S.user ? api('/api/appointments').catch(() => ({ appointments: [] })) : Promise.resolve({ appointments: [] }),
    api('/api/products')
  ]);
  const pets = res[0].pets || [], appts = res[1].appointments || [], products = res[2].products || [];
  const today = new Date().toISOString().slice(0, 10);
  const next = appts.filter(function (a) { return a.status === 'confirmed' && a.day >= today; }).sort(function (a, b) { return a.day < b.day ? -1 : 1; })[0];
  const pet = pets[0];
  const name = S.user ? String(S.user.name || '').trim().split(' ')[0] : '';
  const tiles = [['#/pets', 'paw', 'الحيوانات', 'ملفاتي'], ['#/pets', 'syringe', 'اللقاحات', 'التطعيمات'],
    ['#/shop', 'pill', 'الأدوية', 'الصيدلية'], ['#/appointments', 'calendar', 'المواعيد', 'العيادات']];
  const photo = petPhoto(pet);
  view.innerHTML =
    '<div class="home-hd"><div class="avatar">' + (S.user ? esc(String(name || 'م').charAt(0)) : ic('dots')) + '</div>' +
    '<div class="t"><b>مرحبا' + (name ? ' ' + esc(name) : '') + '</b><span>نتمنى لحيواناتك صحة دائمة</span></div>' +
    '<div class="spacer"></div>' +
    '<button class="icon-btn bellwrap" onclick="go(\'#/notifications\')">' + ic('bell') + (next ? '<i class="dot"></i>' : '') + '</button></div>' +
    '<div class="wrap">' + (pet
      ? '<div class="phero" onclick="go(\'#/pet/' + pet.id + '\')">' +
        '<div class="txt"><b>' + esc(pet.name) + '</b><span>' + esc(pet.species) + (pet.breed ? ' · ' + esc(pet.breed) : '') + '</span>' +
        (ageLine(pet) ? '<span>' + esc(ageLine(pet)) + '</span>' : '') + '</div>' +
        '<div class="ph' + (photo ? '' : ' emoji') + '"' + (photo ? ' style="background-image:url(' + photo + ')"' : '') + '>' + (photo ? '' : (SPECIES_EMOJI[pet.species] || '🐾')) + '</div>' +
        '<span class="chev">' + ic('chev') + '</span></div>'
      : '<div class="phero" onclick="go(\'#/welcome\')"><div class="txt"><b>أضف حيوانك</b><span>عشان نتابع تطعيماته ومواعيده</span></div>' +
        '<div class="ph emoji">' + ic('paw') + '</div><span class="chev">' + ic('chev') + '</span></div>') + '</div>' +
    '<div class="wrap"><div class="grid2 tiles">' + tiles.map(function (t) {
      return '<button class="tile2" onclick="go(\'' + t[0] + '\')"><span class="ic2">' + ic(t[1]) + '</span>' +
        '<b>' + t[2] + '</b><span class="sm">(' + t[3] + ')</span></button>';
    }).join('') + '</div></div>' +
    (next ? '<div class="wrap"><div class="remind"><div class="rt"><b>موعد ' + esc(next.service_name) + ' قادم</b>' +
      '<span>' + esc(next.pet_name) + ' — ' + esc(dayLabel(next.day)) + '</span>' +
      '<button class="btn small" onclick="go(\'#/appointments\')">عرض التفاصيل</button></div>' +
      '<div class="ric">' + ic('calendar') + '</div></div></div>' : '') +
    '<div class="sec-title"><h3>منتجات مميزة</h3><a onclick="go(\'#/shop\')">عرض الكل</a></div>' +
    '<div class="prow">' + products.slice(0, 3).map(function (p) {
      return '<div class="pcard" onclick="go(\'#/product/' + p.id + '\')"><div class="pimg">' + art(p) + '</div>' +
        '<b>' + esc(p.name) + '</b><span class="price">' + money(p.price) + '</span></div>';
    }).join('') + '</div>';
};

SCREENS.petfile = async (view, id) => {
  if (!S.user) { go('#/account'); return; }
  const [petsRes, apptsRes] = await Promise.all([api('/api/pets'), api('/api/appointments').catch(() => ({ appointments: [] }))]);
  const pet = (petsRes.pets || []).filter(function (p) { return String(p.id) === String(id); })[0];
  if (!pet) { view.innerHTML = '<div class="empty"><div class="big">' + ic('paw') + '</div>الحيوان مش موجود.</div>'; return; }
  const appts = (apptsRes.appointments || []).filter(function (a) { return String(a.pet_id) === String(id); });
  const src = [['last_vaccine', 'التطعيم الثلاثي/الرباعي'], ['last_deworm', 'تطعيم السعار'],
    ['farm_pox', 'تطعيم الجدري'], ['farm_fmd', 'حمى القلاعية'], ['farm_myco', 'مايكوبلازما']];
  const now = new Date();
  const shots = src.filter(function (k) { return pet[k[0] + '_month']; }).map(function (k) {
    const mon = pet[k[0] + '_month'], yr = pet[k[0] + '_year'] || null;
    const nd = nextDoseDate(mon, yr);
    return { name: k[1], mon: mon, yr: yr, nd: nd, late: nd ? nd <= now : false };
  });
  const photo = petPhoto(pet);
  const tabs = [['data', 'البيانات'], ['med', 'التاريخ الطبي'], ['info', 'معلومات عامة']];
  const st = { t: 'med' };
  function body() {
    if (st.t === 'data') {
      return '<div class="wrap"><div class="chips" style="margin-bottom:10px">' +
        '<span class="chip"><b>النوع</b>' + esc(pet.species) + '</span>' +
        '<span class="chip"><b>العمر</b>' + esc(ageLine(pet) || '—') + '</span>' +
        '<span class="chip"><b>الوزن</b>' + (pet.weight ? esc(String(pet.weight)) + ' كجم' : '—') + '</span></div>' +
        '<div class="card"><div class="row"><span class="muted">الفصيلة</span><div class="spacer"></div><b>' + esc(pet.breed || '—') + '</b></div>' +
        '<div class="hr"></div><div class="row"><span class="muted">الجنس</span><div class="spacer"></div><b>' + esc(pet.gender || '—') + '</b></div>' +
        '<div class="hr"></div><div class="row"><span class="muted">سنة الميلاد</span><div class="spacer"></div><b>' + esc(pet.birth_year || '—') + '</b></div></div></div>';
    }
    if (st.t === 'info') {
      return '<div class="wrap"><div class="card"><b>عن الملف</b><div class="muted" style="margin-top:6px">' +
        'البيانات دي مسجلة منك وقت إضافة الحيوان. التطعيمات بتتسجل بالشهر والسنة، والتاريخ اللي جنبها هو آخر مرة اتسجل فيها التطعيم.' +
        '</div></div>' +
        '<div class="card"><b>ملاحظات</b><div class="muted" style="margin-top:6px">' + esc(pet.notes || 'مفيش ملاحظات مسجلة.') + '</div></div></div>';
    }
    return '<div class="tl">' + (shots.length ? shots.map(function (s) {
      return '<div class="tlrow done"><span class="dot">' + ic('check') + '</span><div class="tb"><b>' + esc(s.name) + '</b>' +
        '<span>تم في ' + esc(s.mon) + (s.yr ? ' ' + esc(s.yr) : '') + '</span></div></div>' +
        (s.nd ? '<div class="tlrow next"><span class="dot">' + ic('clock') + '</span><div class="tb"><b>' + esc(s.name) + ' — الجرعة التالية</b>' +
          '<span class="' + (s.late ? 'late' : '') + '">' + esc(fmtDate(s.nd)) + (s.late ? ' · متأخرة' : ' · قادمة') + '</span></div></div>' : '');
    }).join('') : '<div class="empty"><div class="big">' + ic('paw') + '</div>مفيش تطعيمات مسجلة للحيوان ده لسه.</div>') + '</div>' +
      '<div class="sec-title"><h3>الزيارات</h3></div>' +
      '<div class="list">' + (appts.length ? appts.map(function (a) {
        return '<div class="item"><div class="av">' + ic('calendar') + '</div><div class="t"><b>' + esc(a.service_name) + '</b>' +
          '<span>' + esc(dayLabel(a.day)) + ' · ' + esc(a.time) + '</span>' +
          '<div class="muted">' + esc(a.status === 'confirmed' ? 'محجوز' : a.status === 'cancelled' ? 'ملغي' : a.status) + '</div></div></div>';
      }).join('') : '<div class="empty"><div class="big">' + ic('paw') + '</div>مفيش زيارات مسجلة.</div>') + '</div>';
  }
  view.innerHTML =
    '<div class="hd"><button class="icon-btn" onclick="go(\'#/pets\')">' + ic('chev') + '</button>' +
    '<h1 class="hd-c">الملف الصحي للحيوان</h1><button class="icon-btn" onclick="go(\'#/pets\')">' + ic('dots') + '</button></div>' +
    '<div class="wrap"><div class="fhero">' + (photo ? '<img src="' + photo + '" alt="">' : '<div class="ph-emoji">' + (SPECIES_EMOJI[pet.species] || '🐾') + '</div>') +
    '<span class="nm">' + esc(pet.name) + '</span>' +
    '<button class="ed" onclick="go(\'#/pets\')">' + ic('edit') + '</button></div></div>' +
    '<div class="tabs" id="ftabs">' + tabs.map(function (t) { return '<button class="tab' + (t[0] === st.t ? ' on' : '') + '" data-t="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>' +
    '<div id="fbody">' + body() + '</div>';
  el('ftabs').querySelectorAll('.tab').forEach(function (b) {
    b.addEventListener('click', function () {
      st.t = b.dataset.t;
      el('ftabs').querySelectorAll('.tab').forEach(function (x) { x.classList.toggle('on', x === b); });
      el('fbody').innerHTML = body();
    });
  });
};

SCREENS.shop = async (view) => {
  const products = (await api('/api/products')).products;
  const st = { cat: 'all', q: '', cart: {} };
  if (S.user) { try { const c = await api('/api/cart'); (c.items || []).forEach(function (it) { st.cart[it.product_id] = it; }); } catch (e) { } }
  const cats = [['all', 'الكل'], ['health', 'الأدوية'], ['care', 'العناية'], ['food', 'الأكل'], ['toys', 'المستلزمات']];
  async function refreshCart() {
    if (!S.user) return;
    try { const c = await api('/api/cart'); st.cart = {}; (c.items || []).forEach(function (it) { st.cart[it.product_id] = it; }); } catch (e) { }
  }
  function card(p) {
    const inCart = st.cart[p.id];
    return '<div class="shopcard" data-open="' + p.id + '"><div class="pimg">' + art(p) + '</div>' +
      '<div class="t"><b>' + esc(p.name) + '</b><div class="d">' + esc(p.description || '') + '</div>' +
      '<div class="bot"><span class="price">' + money(p.price) + (p.old_price ? '<s>' + money(p.old_price) + '</s>' : '') + '</span>' +
      '<div class="spacer"></div>' +
      (inCart ? '<span class="qty" data-p="' + p.id + '"><button data-dec="' + inCart.id + '" data-v="' + (Number(inCart.qty) - 1) + '">' + ic('minus') + '</button><b>' + inCart.qty + '</b><button data-inc="' + inCart.id + '" data-v="' + (Number(inCart.qty) + 1) + '">' + ic('plus') + '</button></span>'
        : '<button class="addb" data-add="' + p.id + '">' + ic('plus') + ' أضف</button>') + '</div>' +
      '<span class="stock' + (Number(p.stock) > 0 ? '' : ' out') + '">' + (Number(p.stock) > 0 ? 'متوفر' : 'خلص من المخزن') + '</span></div></div>';
  }
  function draw() {
    const q = st.q.trim();
    const list = products.filter(function (p) {
      return (st.cat === 'all' || p.category === st.cat) && (!q || String(p.name).indexOf(q) >= 0 || String(p.description || '').indexOf(q) >= 0);
    });
    el('plist').innerHTML = (list.length ? list.map(card).join('') : '<div class="empty"><div class="big">' + ic('paw') + '</div>مفيش نتايج للبحث ده.</div>') + '<div class="promo"><div class="pt"><b>منتجات معتمدة لجميع أنواع الحيوانات</b><span>اختيارات بيطرية آمنة لكل بيت فيه حيوان</span><button class="btn small" data-promo>اتفرج على كل المنتجات</button></div><div class="pic">' + ic('paw') + '</div></div>';
    el('plist').querySelectorAll('[data-add]').forEach(function (b) {
      b.addEventListener('click', async function (ev) {
        ev.stopPropagation();
        if (!S.user) { toast('سجل الدخول الأول'); go('#/account'); return; }
        try { await api('/api/cart', { method: 'POST', body: { product_id: Number(b.dataset.add), qty: 1 } }); toast('اتضاف للسلة'); await refreshCart(); draw(); }
        catch (e) { toast(e.message); }
      });
    });
    el('plist').querySelectorAll('[data-inc],[data-dec]').forEach(function (b) {
      b.addEventListener('click', async function (ev) {
        ev.stopPropagation();
        const v = Number(b.dataset.v);
        try { await api('/api/cart/update', { method: 'POST', body: { item_id: Number(b.dataset.inc || b.dataset.dec), qty: v } }); await refreshCart(); draw(); }
        catch (e) { toast(e.message); }
      });
    });
    el('plist').querySelectorAll('[data-open]').forEach(function (c) {
      c.addEventListener('click', function () { go('#/product/' + c.dataset.open); });
    });
  }
  const count = Object.keys(st.cart).reduce(function (n, k) { return n + Number(st.cart[k].qty); }, 0);
  view.innerHTML =
    '<div class="hd"><div><h1>الصيدلية البيطرية</h1><div class="sub">منتجات أصلية توصلك للبيت</div></div><div class="spacer"></div>' +
    '<button class="icon-btn bellwrap" onclick="go(\'#/cart\')">' + ic('cart') + (count ? '<i class="dot"></i>' : '') + '</button></div>' +
    '<div class="shopsearch"><div class="sf">' + ic('search') + '<input id="pq" placeholder="ابحث عن منتج أو اسم دواء..." inputmode="search"></div>' +
    '<button class="fb">' + ic('filter') + '</button></div>' +
    '<div class="tabs" id="cats">' + cats.map(function (c) { return '<button class="tab' + (c[0] === 'all' ? ' on' : '') + '" data-cat="' + c[0] + '">' + c[1] + '</button>'; }).join('') + '</div>' +
    '<div class="pgrid" id="plist"></div>';
  draw();
  el('pq').addEventListener('input', function (e) { st.q = e.target.value; draw(); });
  el('cats').querySelectorAll('.tab').forEach(function (b) {
    b.addEventListener('click', function () {
      el('cats').querySelectorAll('.tab').forEach(function (x) { x.classList.remove('on'); });
      b.classList.add('on'); st.cat = b.dataset.cat; draw();
    });
  });
};

SCREENS.product = async (view, id) => {
  const products = (await api('/api/products')).products;
  const p = products.filter(function (x) { return String(x.id) === String(id); })[0];
  if (!p) { view.innerHTML = '<div class="empty"><div class="big">' + ic('paw') + '</div>المنتج مش موجود.</div>'; return; }
  const st = { qty: 1 };
  view.innerHTML =
    '<div class="hd"><button class="icon-btn" onclick="go(\'#/shop\')">' + ic('chev') + '</button>' +
    '<h1 class="hd-c">' + esc(p.name) + '</h1><button class="icon-btn" id="wish">' + ic('heart') + '</button><button class="icon-btn" onclick="go(\'#/cart\')">' + ic('cart') + '</button></div>' +
    '<div class="pdet"><div class="big">' + art(p) + '</div>' +
    '<div class="wrap"><div class="row"><h2 style="flex:1;min-width:0">' + esc(p.name) + '</h2></div>' +
    '<div class="rate"><span class="stars">★★★★★</span> <b>4.8</b> <span>(124 تقييم)</span> · ' + esc(CAT_AR[p.category] || p.category) +
    ' · <span class="stock' + (Number(p.stock) > 0 ? '' : ' out') + '">' + (Number(p.stock) > 0 ? 'متوفر (' + p.stock + ')' : 'خلص من المخزن') + '</span></div>' +
    '<div class="muted" style="margin:8px 0 6px">' + esc(p.description || '') + '</div><div class="trust">' + ic('shield') + ' شركة بيطرية معتمدة · منتجات أصلية</div>' +
    '<div class="row"><div class="price" style="font-size:19px">' + money(p.price) + (p.old_price ? '<s>' + money(p.old_price) + '</s>' : '') + '</div>' +
    '<div class="spacer"></div><span class="qty"><button id="dec">' + ic('minus') + '</button><b id="q">1</b><button id="inc">' + ic('plus') + '</button></span></div>' +
    '<button class="btn" id="add" style="margin-top:14px;border-radius:999px">' + ic('cart') + ' أضف إلى السلة</button><button class="btn ghost" id="buy" style="margin-top:10px;border-radius:999px">اشتري الآن</button>' +
    '<div class="card sum" style="margin-top:14px"><b>ملخص الطلب</b><div class="spec"><span>المنتج</span><span>' + esc(String(p.name).slice(0,24)) + '</span></div><div class="spec"><span>الكمية</span><span id="sumq">1</span></div><div class="spec"><span>الإجمالي</span><span class="price">' + money(p.price) + '</span></div></div><div class="card" style="margin-top:14px"><b>تفاصيل المنتج</b>' +
    '<div class="spec"><span>القسم</span><span>' + esc(CAT_AR[p.category] || p.category) + '</span></div>' +
    '<div class="spec"><span>الحالة</span><span>' + (Number(p.stock) > 0 ? 'متوفر' : 'غير متوفر') + '</span></div>' +
    '<div class="spec"><span>السعر</span><span>' + money(p.price) + '</span></div></div>' +
    '<div class="muted" style="margin-top:10px;font-size:11.5px">المنتجات والأسعار دي بيانات تجريبية للعرض مش كتالوج حقيقي.</div>' +
    '</div></div>';
  el('inc').addEventListener('click', function () { st.qty = Math.min(20, st.qty + 1); el('q').textContent = st.qty; if (el('sumq')) el('sumq').textContent = st.qty; });
  el('dec').addEventListener('click', function () { st.qty = Math.max(1, st.qty - 1); el('q').textContent = st.qty; if (el('sumq')) el('sumq').textContent = st.qty; });
  el('add').addEventListener('click', async function () {
    if (!S.user) { toast('سجل الدخول الأول'); go('#/account'); return; }
    try { await api('/api/cart', { method: 'POST', body: { product_id: p.id, qty: st.qty } }); toast('اتضاف للسلة'); go('#/cart'); }
    catch (e) { toast(e.message); }
  });
  if (el('buy')) el('buy').addEventListener('click', function () { el('add').click(); setTimeout(function () { go('#/checkout'); }, 700); });
  if (el('wish')) el('wish').addEventListener('click', function () { toast('اتضاف للمفضلة'); });
};

SCREENS.cart = async (view) => {
  if (!S.user) { go('#/account'); return; }
  const d = await api('/api/cart');
  const items = d.items || [];
  view.innerHTML = '<div class="hd"><button class="icon-btn" onclick="go(\'#/shop\')">' + ic('chev') + '</button>' +
    '<h1 class="hd-c">السلة</h1><span class="hd-gap"></span></div>' + (items.length
      ? '<div class="pgrid">' + items.map(function (it) {
        return '<div class="shopcard"><div class="pimg">' + art(it) + '</div><div class="t"><b>' + esc(it.name) + '</b>' +
          '<div class="bot"><span class="price">' + money(it.price) + '</span><div class="spacer"></div>' +
          '<span class="qty"><button data-q="' + it.id + '" data-v="' + (Number(it.qty) - 1) + '">' + ic('minus') + '</button><b>' + it.qty + '</b>' +
          '<button data-q="' + it.id + '" data-v="' + (Number(it.qty) + 1) + '">' + ic('plus') + '</button></span></div></div></div>';
      }).join('') + '</div>' +
      '<div class="wrap"><div class="card" style="margin-top:12px"><div class="row"><b>الإجمالي</b><div class="spacer"></div>' +
      '<div class="price" style="font-size:18px">' + money(d.total) + '</div></div></div>' +
      '<button class="btn" style="margin-top:12px;border-radius:999px" onclick="go(\'#/checkout\')">متابعة الشراء</button></div>'
      : '<div class="empty"><div class="big">' + ic('cart') + '</div>السلة فاضية.<br><br><button class="btn" style="max-width:220px;margin:0 auto" onclick="go(\'#/shop\')">تسوق</button></div>');
  view.querySelectorAll('[data-q]').forEach(function (b) {
    b.addEventListener('click', async function () {
      try { await api('/api/cart/update', { method: 'POST', body: { item_id: Number(b.dataset.q), qty: Number(b.dataset.v) } }); route(); }
      catch (e) { toast(e.message); }
    });
  });
};

ROUTES.push([/^#\/product\/(\d+)$/, 'product']);
route();
