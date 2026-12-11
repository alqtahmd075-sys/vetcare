// Embeds public/style.css and public/client.js into api/assets.js so the
// Vercel function needs no static file bundling.
const fs = require('fs');
const css = fs.readFileSync('public/style.css', 'utf8');
const js = fs.readFileSync('public/client.js', 'utf8');
const verifyHtml = fs.readFileSync('public/google1eb400381aa94107.html', 'utf8').replace(/\s+$/, '');
const robots = fs.readFileSync('public/robots.txt', 'utf8');
const sitemap = fs.readFileSync('public/sitemap.xml', 'utf8');
function img64(name) {
  const bin = 'public/img/' + name + '.jpg';
  if (fs.existsSync(bin)) return fs.readFileSync(bin).toString('base64');
  return fs.readFileSync(bin + '.b64', 'utf8').replace(/\s+/g, '');
}
const imgs = {};
for (const f of fs.readdirSync('public/img')) {
  const m = f.match(/^([a-z0-9-]+)\.jpg(\.b64)?$/);
  if (m) imgs[m[1]] = img64(m[1]);
}
const imgCat = img64('cat');
const imgDog = img64('dog');
const shell = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#17695A">
<meta name="description" content="عيادة Vet Care البيطرية — حجز مواعيد، متابعة حيواناتك، وأدوية توصلك للبيت.">
<title>Vet Care — عيادة بيطرية</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/app.css">
</head>
<body>
<div class="app"><div id="view"></div></div>
<nav class="nav" id="nav"></nav>
<div class="toast" id="toast"></div>
<script src="/app.js"></script>
</body>
</html>`;
fs.writeFileSync('api/assets.js', 'module.exports = ' + JSON.stringify({ shell, css, js, verifyHtml, robots, sitemap, imgCat, imgDog, imgs }) + ';\n');
console.log('assets.js written', fs.statSync('api/assets.js').size, 'bytes');
