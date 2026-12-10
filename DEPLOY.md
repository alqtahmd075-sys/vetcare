# Deploying Vet Care

The app is one Vercel serverless function (`api/index.js`) plus static assets that
`build-assets.js` embeds into `api/assets.js` (`public/style.css`, `public/client.js`,
`public/img/*.jpg` as base64, plus the Search Console verification file, robots and
sitemap). There is no framework build step and no migration to run: the schema and the
`migrate()` calls run inside the function on first request.

## Steps

```bash
git clone https://github.com/alqtahmd075-sys/vetcare.git
cd vetcare
node build-assets.js                       # regenerates api/assets.js (required after editing public/)
export VERCEL_TOKEN=$(cat /home/sandbox/.vault/vercel-deploy-token-alhady-10-dec-0bb356/password)
python3 deploy.py                          # uploads the tree, waits for READY, prints the alias
```

`deploy.py` deploys to the existing Vercel project `vetcare` (Hobby, no card). The
database env vars (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`) are already stored on the
project, so the script does not touch them. Find the vault entry with
`ls /home/sandbox/.vault | grep -i vercel` if the directory name changes.

Pet photos are committed as `public/img/cat.jpg.b64` and `dog.jpg.b64`; `build-assets.js`
decodes them when the binary `.jpg` is absent, so a fresh clone builds identical assets.

## Verify

```bash
curl -s https://vetcare-lake.vercel.app/api/health
curl -s https://vetcare-lake.vercel.app/app.css | grep -o 'object-position:center [0-9]*%' | head -2
curl -s https://vetcare-lake.vercel.app/app.js  | grep -c 'const IC ='
curl -s -o /dev/null -w '%{http_code}\n' https://vetcare-lake.vercel.app/img/cat.jpg
curl -s -D - -o /dev/null -X POST https://vetcare-lake.vercel.app/api/auth/login \
  -H 'content-type: application/json' -d '{"phone":"01000000000","password":"x"}' | grep -i set-cookie
```

Expected: health ok with db true, `object-position:center 50%` twice, `const IC` found,
`200` for the image, and the `Set-Cookie` header contains `HttpOnly; SameSite=Lax; Secure`.

## Security already in the code

- `vc_session` cookie: `Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=2592000`
  (logout clears it with `Max-Age=0`).
- Login throttle in `api/index.js`: `LOGIN_WINDOW_MIN = 15`, `LOGIN_MAX_FAILS = 8`. Every
  attempt is recorded in `login_attempts` (ip, phone, ok, ts) so the limit holds across
  serverless instances. A request is refused with HTTP 429 and `Retry-After: 900` when the
  IP or the account has 8 failures inside the window. Proven live: 8 wrong passwords
  return 401 and the 9th returns 429, and a correct password is also refused while locked.

## Notes

- Vercel Hobby caps deployments at 100 per 24h per team; when it trips the API returns
  `payment_required` with `api-deployments-young-hobby-team-24h`.
- `deploy.py` skips binary files on purpose; images reach the site through `api/assets.js`,
  so always run `node build-assets.js` before deploying.
- Do not commit real patient data, secrets or `.env` files. `api/db.js` reads the Turso
  credentials from the environment only.
