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

const ROUTES = [
  [/^#?\/?$/, 'home'], [/^#\/services$/, 'services'], [/^#\/vets$/, 'vets'],
  [/^#\/vet\/(\d+)$/, 'vet'], [/^#\/pets$/, 'pets'], [/^#\/appointments$/, 'appointments'],
  [/^#\/shop$/, 'shop'], [/^#\/cart$/, 'cart'], [/^#\/checkout$/, 'checkout'],
  [/^#\/chat$/, 'chat'], [/^#\/chat\/(\d+)$/, 'thread'], [/^#\/account$/, 'account'],
];

async function route() {
  const hash = location.hash || '#/';
  let name = 'home', arg = null;
  for (const pair of ROUTES) { const m = hash.match(pair[0]); if (m) { name = pair[1]; arg = m[1] || null; break; } }
  const view = el('view');
  view.innerHTML = '<div class="loading">جاري التحميل…</div>';
  try { await SCREENS[name](view, arg); }
  catch (e) { view.innerHTML = '<div class="empty"><div class="big">😿</div>' + esc(e.message) + '</div>'; }
  paintNav(name); window.scrollTo(0, 0);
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
  const res = await Promise.all([api('/api/services'), api('/api/vets'), S.user ? api('/api/appointments').catch(() => ({ appointments: [] })) : Promise.resolve({ appointments: [] })]);
  const services = res[0].services, vets = res[1].vets, appts = res[2].appointments || [];
  const today = new Date().toISOString().slice(0, 10);
  const next = appts.filter((a) => a.status === 'confirmed' && a.day >= today).pop();
  view.innerHTML = header('Vet Care', 'عيادة بيطرية · القاهرة') +
    '<div class="hero"><h2>رعاية كاملة لحيوانك</h2><p>كشف، تطعيمات، جراحة، وأدوية توصلك للبيت.</p>' +
    '<button class="btn" onclick="go(\'#/vets\')">احجز ميعاد دلوقتي</button></div>' +
    (next ? '<div class="wrap"><div class="card"><div class="row"><div class="av" style="width:44px;height:44px;flex:0 0 44px;border-radius:12px">📅</div>' +
      '<div class="t" style="flex:1"><b>' + esc(next.service_name) + ' — ' + esc(next.pet_name) + '</b><span class="muted">' + esc(dayLabel(next.day)) + ' · ' + esc(next.time) + ' · ' + esc(next.vet_name) + '</span></div></div></div></div>' : '') +
    '<div class="sec-title"><h3>الخدمات</h3><a onclick="go(\'#/services\')">الكل</a></div>' +
    '<div class="grid3" style="padding:0 var(--pad)">' + services.slice(0, 6).map((s) => '<div class="tile" onclick="go(\'#/services\')"><div class="ic">' + (ICONS[s.icon] || '🐾') + '</div><span>' + esc(s.name) + '</span></div>').join('') + '</div>' +
    '<div class="sec-title"><h3>الأطباء</h3><a onclick="go(\'#/vets\')">الكل</a></div>' +
    '<div class="list">' + vets.slice(0, 2).map(vetRow).join('') + '</div>';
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
    view.innerHTML = header('حجوزاتي') + '<div class="empty"><div class="big">🔐</div>سجل الدخول عشان تشوف حجوزاتك.<br><br><button class="btn" style="max-width:220px;margin:0 auto" onclick="go(\'#/account\')">تسجيل الدخول</button></div>';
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
    : '<div class="empty"><div class="big">📅</div>مفيش حجوزات لسه.<br><br><button class="btn" style="max-width:220px;margin:0 auto" onclick="go(\'#/vets\')">احجز ميعاد</button></div>');
  view.querySelectorAll('[data-cancel]').forEach(function (b) {
    b.addEventListener('click', async function () {
      if (!confirm('تلغي الحجز؟')) return;
      try { await api('/api/appointments/' + b.dataset.cancel + '/cancel', { method: 'POST' }); toast('تم إلغاء الحجز'); route(); }
      catch (e) { toast(e.message); }
    });
  });
};

SCREENS.pets = async (view) => {
  if (!S.user) { go('#/account'); return; }
  const pets = (await api('/api/pets')).pets;
  view.innerHTML = header('حيواناتي', pets.length + ' مسجل', '<button class="icon-btn" onclick="go(\'#/account\')">👤</button>') +
    '<div class="list">' + (pets.length ? pets.map((p) =>
      '<div class="item"><div class="av">' + (p.species === 'قطة' ? '🐱' : p.species === 'كلب' ? '🐶' : '🐾') + '</div>' +
      '<div class="t"><b>' + esc(p.name) + '</b><span>' + esc(p.species) + (p.breed ? ' · ' + esc(p.breed) : '') + '</span>' +
      '<div class="muted">' + (p.weight ? p.weight + ' كجم' : '') + (p.birth_year ? ' · ' + (new Date().getFullYear() - p.birth_year) + ' سنة' : '') + '</div></div>' +
      '<button class="icon-btn" data-del="' + p.id + '">🗑️</button></div>').join('') : '<div class="empty"><div class="big">🐾</div>ضيف حيوانك الأول من تحت.</div>') + '</div>' +
    '<div class="wrap" style="margin-top:14px"><div class="card"><b>إضافة حيوان</b>' +
    '<div class="field" style="margin-top:10px"><label>الاسم</label><input id="pn" placeholder="مثال: سيمبا"><div class="err">اكتب الاسم</div></div>' +
    '<div class="field"><label>النوع</label><select id="ps"><option>قطة</option><option>كلب</option><option>طائر</option><option>أرنب</option><option>أخرى</option></select></div>' +
    '<div class="field"><label>السلالة (اختياري)</label><input id="pb" placeholder="مثال: شيرازي"></div>' +
    '<div class="grid2"><div class="field"><label>سنة الميلاد</label><input id="py" type="number" inputmode="numeric" placeholder="2022"></div>' +
    '<div class="field"><label>الوزن (كجم)</label><input id="pw" type="number" inputmode="decimal" placeholder="4.5"></div></div>' +
    '<button class="btn" id="addPet">إضافة</button></div></div>';
  view.querySelectorAll('[data-del]').forEach(function (b) {
    b.addEventListener('click', async function () {
      if (!confirm('تحذف الحيوان؟')) return;
      try { await api('/api/pets/' + b.dataset.del, { method: 'DELETE' }); toast('تم الحذف'); route(); }
      catch (e) { toast(e.message); }
    });
  });
  el('addPet').addEventListener('click', async function () {
    const btn = el('addPet'); btn.disabled = true;
    try {
      await api('/api/pets', { method: 'POST', body: { name: el('pn').value, species: el('ps').value, breed: el('pb').value, birth_year: el('py').value || null, weight: el('pw').value || null } });
      toast('تمت الإضافة ✅'); route();
    } catch (e) { toast(e.message); btn.disabled = false; }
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
      '<div class="card"><div class="row"><div class="thumb">' + esc(p.emoji) + '</div><div class="t" style="flex:1;min-width:0">' +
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
      '<div class="item"><div class="thumb" style="width:52px;height:52px;flex:0 0 52px;font-size:22px">' + esc(it.emoji) + '</div>' +
      '<div class="t"><b>' + esc(it.name) + '</b><span>' + money(it.price) + '</span></div>' +
      '<div class="row" style="gap:6px"><button class="icon-btn" data-q="' + it.id + '" data-v="' + (Number(it.qty) - 1) + '">−</button>' +
      '<b>' + it.qty + '</b><button class="icon-btn" data-q="' + it.id + '" data-v="' + (Number(it.qty) + 1) + '">+</button></div></div>').join('') + '</div>' +
      '<div class="card" style="margin-top:12px"><div class="row"><b>الإجمالي</b><div class="spacer"></div><div class="price">' + money(d.total) + '</div></div></div>' +
      '<button class="btn" style="margin-top:12px" onclick="go(\'#/checkout\')">إتمام الطلب</button></div>'
    : '<div class="empty"><div class="big">🛒</div>السلة فاضية.<br><br><button class="btn" style="max-width:220px;margin:0 auto" onclick="go(\'#/shop\')">تسوق</button></div>');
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
