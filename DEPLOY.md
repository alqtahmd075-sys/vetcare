# Deploying Vet Care

The app is one Vercel serverless function (`api/index.js`) plus static assets that
`build-assets.js` embeds into `api/assets.js` (`public/style.css`, `public/client.js`,
`public/img/*.jpg` as base64, plus the Search Console verification file, robots and
sitemap). There is no framework build step and no database migration to run: the schema
and the `migrate()` calls run inside the function on first request.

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

## Verify

```bash
curl -s https://vetcare-lake.vercel.app/api/health                 # {"ok":true,...,"db":true}
curl -s https://vetcare-lake.vercel.app/app.css | grep -o 'object-position:center [0-9]*%' | head -2
curl -s https://vetcare-lake.vercel.app/app.js  | grep -c 'const IC ='
curl -s -o /dev/null -w '%{http_code}\n' https://vetcare-lake.vercel.app/img/cat.jpg
```

Expected: `object-position:center 50%` twice (pet file hero and home hero), `const IC`
found, and `200` for the image.

## Notes

- Vercel Hobby caps deployments at 100 per 24h per team; when it trips the API returns
  `payment_required` with `api-deployments-young-hobby-team-24h`.
- `deploy.py` skips binary files on purpose; the JPEGs reach the site through
  `api/assets.js`, so always run `node build-assets.js` before deploying.
- Do not commit real patient data, secrets or `.env` files. `api/db.js` reads the Turso
  credentials from the environment only.
