// حالة الجو للمشي — Open-Meteo (https://open-meteo.com/, مفيش مفتاح، HTTPS + CORS)
// الملف ده بيتبعت من /live.js وبيحط كارت في الصفحة الرئيسية.
// لو الـ API وقع أو اتأخر، الكارت مش بيظهر خالص والصفحة بتفضل زي ما هي.
module.exports = `
(function () {
  'use strict';
  var URL_FORECAST = 'https://api.open-meteo.com/v1/forecast?latitude=30.0444&longitude=31.2357' +
    '&current=temperature_2m,apparent_temperature,uv_index,weather_code,precipitation' +
    '&hourly=apparent_temperature,precipitation_probability&timezone=Africa%2FCairo&forecast_days=2';
  var CACHE_KEY = 'vc-walk-weather-v1';
  var TTL = 30 * 60 * 1000;
  var TIMEOUT = 7000;

  function num(n, digits) {
    var v = Number(n);
    if (isNaN(v)) return '—';
    try { return v.toLocaleString('ar-EG', { maximumFractionDigits: digits == null ? 0 : digits }); }
    catch (e) { return String(Math.round(v)); }
  }

  function cacheGet() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var box = JSON.parse(raw);
      if (!box || !box.at || Date.now() - box.at > TTL) return null;
      return box.data;
    } catch (e) { return null; }
  }
  function cacheSet(data) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), data: data })); } catch (e) {}
  }

  function fetchWeather() {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, TIMEOUT);
    var opts = ctrl ? { signal: ctrl.signal } : {};
    return fetch(URL_FORECAST, opts).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (json) {
      clearTimeout(timer);
      if (!json || !json.current) throw new Error('bad payload');
      return {
        temp: json.current.temperature_2m,
        feels: json.current.apparent_temperature,
        uv: json.current.uv_index,
        code: json.current.weather_code,
        rain: json.current.precipitation,
        hourly: json.hourly || {}
      };
    }).catch(function (e) { clearTimeout(timer); throw e; });
  }

  function verdict(feels, uv, rainProb) {
    var a = Number(feels);
    var out;
    if (isNaN(a)) return null;
    if (a >= 33) out = { tone: 'hot', title: 'متخرجش دلوقتي', line: 'الإسفلت سخن وممكن يحرق باطن الرجل. امشي قبل ٩ الصبح أو بعد المغرب.' };
    else if (a >= 28) out = { tone: 'warm', title: 'مشي قصير وفي الظل', line: 'الحر عالي شوية: مشي قصير، ظل، ومية معاك.' };
    else if (a >= 22) out = { tone: 'ok', title: 'الوقت مناسب للمشي', line: 'جو معقول. خد مية وامشي في مكان فيه ظل.' };
    else if (a >= 10) out = { tone: 'ok', title: 'الوقت مثالي للمشي', line: 'حرارة مريحة للكلب، تقدر تمشي براحتك.' };
    else out = { tone: 'cold', title: 'برد — خد بالك', line: 'لو الكلب صغير أو شعره قصير، لبّسه قبل الخروج ومتطوّلش.' };
    if (Number(uv) >= 8) out.note = 'الأشعة فوق البنفسجي عالية: الكلاب الفاتحة أو قصيرة الشعر ممكن تتحرق مناخيرها وأودانها.';
    else if (Number(rainProb) >= 60) out.note = 'احتمال مطر عالي في الساعتين الجايين — خد المظلة أو أجّل المشي.';
    return out;
  }

  function bestWindow(hourly) {
    if (!hourly || !hourly.time || !hourly.apparent_temperature) return null;
    var now = new Date();
    var times = hourly.time, temps = hourly.apparent_temperature, rain = hourly.precipitation_probability || [];
    var startIdx = -1;
    for (var i = 0; i < times.length; i++) {
      var d = new Date(times[i]);
      if (d.getTime() >= now.getTime() - 30 * 60 * 1000) { startIdx = i; break; }
    }
    if (startIdx < 0) return null;
    var runStart = -1, runEnd = -1;
    for (var k = startIdx; k < Math.min(startIdx + 14, times.length); k++) {
      var t = Number(temps[k]);
      var wet = Number(rain[k] || 0);
      var good = !isNaN(t) && t >= 10 && t <= 27 && wet < 50;
      if (good && runStart < 0) runStart = k;
      if (runStart >= 0 && (!good || k === Math.min(startIdx + 14, times.length) - 1)) {
        runEnd = good ? k : k - 1;
        break;
      }
    }
    if (runStart < 0 || runEnd < runStart) return null;
    var from = new Date(times[runStart]);
    var to = new Date(times[runEnd]);
    to.setHours(to.getHours() + 1);
    return { from: from, to: to, temp: Math.round(Number(temps[runStart])) };
  }

  function hh(d) {
    var h = d.getHours();
    var suffix = h < 12 ? 'ص' : 'م';
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return num(h12) + ' ' + suffix;
  }

  function card(w) {
    var v = verdict(w.feels, w.uv, (w.hourly.precipitation_probability || [])[0]);
    if (!v) return null;
    var win = bestWindow(w.hourly);
    var wrap = document.createElement('div');
    wrap.className = 'wrap';
    wrap.id = 'vc-walk';
    var html = '<div class="card vc-walk ' + v.tone + '">' +
      '<div class="vc-walk-hd"><b>حالة الجو للمشي</b>' +
      '<span class="vc-walk-now">' + num(w.temp) + '° · حاسسها ' + num(w.feels) + '°</span></div>' +
      '<div class="vc-walk-verdict">' + v.title + '</div>' +
      '<div class="vc-walk-line">' + v.line + '</div>';
    if (win) {
      html += '<div class="vc-walk-win">أحسن وقت للمشي: <b>' + hh(win.from) + ' — ' + hh(win.to) + '</b></div>';
    }
    if (v.note) html += '<div class="vc-walk-note">' + v.note + '</div>';
    html += '<div class="vc-walk-src">بيانات الطقس: Open-Meteo</div></div>';
    wrap.innerHTML = html;
    return wrap;
  }

  var STYLE = '.vc-walk{padding:14px;margin-top:10px}' +
    '.vc-walk-hd{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13px}' +
    '.vc-walk-hd b{font-size:14px}' +
    '.vc-walk-now{color:var(--muted);font-size:12px;white-space:nowrap}' +
    '.vc-walk-verdict{font-weight:800;font-size:15px;margin-top:8px;color:var(--green-ink)}' +
    '.vc-walk.warm .vc-walk-verdict,.vc-walk.cold .vc-walk-verdict{color:#B4791F}' +
    '.vc-walk.hot .vc-walk-verdict{color:var(--danger)}' +
    '.vc-walk-line{font-size:13px;color:var(--muted);margin-top:2px}' +
    '.vc-walk-win{margin-top:10px;font-size:12.5px;background:var(--green-soft);color:var(--green-ink);border-radius:10px;padding:8px 10px}' +
    '.vc-walk-note{margin-top:8px;font-size:12px;color:#8A5A12;background:#FFF6E6;border-radius:10px;padding:8px 10px}' +
    '.vc-walk-src{margin-top:8px;font-size:10.5px;color:var(--muted);opacity:.8}';

  function ensureStyle() {
    if (document.getElementById('vc-walk-style')) return;
    var s = document.createElement('style');
    s.id = 'vc-walk-style';
    s.textContent = STYLE;
    document.head.appendChild(s);
  }

  function insert(data) {
    var tiles = document.querySelector('#view .tiles');
    if (!tiles) return;
    if (document.getElementById('vc-walk')) return;
    var node = card(data);
    if (!node) return;
    var host = tiles.closest('.wrap') || tiles.parentNode;
    if (!host || !host.parentNode) return;
    host.parentNode.insertBefore(node, host.nextSibling);
    ensureStyle();
  }

  var pending = null;
  function refresh() {
    if (pending) return pending;
    pending = fetchWeather().then(function (data) {
      cacheSet(data);
      insert(data);
      pending = null;
    }).catch(function () { pending = null; /* API مش رادّ: مفيش كارت، ومفيش رسالة خطأ */ });
    return pending;
  }

  function boot() {
    var cached = cacheGet();
    if (cached) insert(cached);
    if (!cached) refresh();
  }

  var t = null;
  function schedule() {
    clearTimeout(t);
    t = setTimeout(function () { if (!document.getElementById('vc-walk')) boot(); }, 120);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', schedule);
  else schedule();

  var view = document.getElementById('view');
  if (view && window.MutationObserver) {
    new MutationObserver(schedule).observe(view, { childList: true, subtree: true });
  }
  window.addEventListener('hashchange', schedule);
})();
`;
