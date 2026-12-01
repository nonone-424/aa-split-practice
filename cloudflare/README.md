# AA Split — Cloudflare Workers deployment

The whole app (static web export + room API) ships as one Worker, replacing the
Netlify site (account usage-limited). Live at https://aa-split.a215445.workers.dev

## Layout

- `worker.js` — Worker entry: serves static assets and the `/api/rooms` API.
  Ported from the Netlify function in `../aa-split-backend/netlify/functions/rooms.mjs`;
  the shared logic (`room-actions.mjs` / `bill-calculation.mjs`) lives in
  `functions/api/rooms/` and is imported from the worker entry.
- `functions/api/rooms/` — room action logic (unchanged protocol).
- `web/` — built static export (not committed; build with `TABLE_SPLIT_IOS=1 npm run build`
  in `../aa-split-practice` and copy `out/` here).
- `wrangler.toml` — Hyperdrive binding `HYPERDRIVE` (direct connection, port 5432;
  Supabase pooler 6543 is NOT compatible with Hyperdrive).

## Deploy

```bash
npm install
# refresh the web export if frontend changed:
(cd ../aa-split-practice && TABLE_SPLIT_IOS=1 npm run build) && rm -rf web && cp -R ../aa-split-practice/out web
npx wrangler deploy
```

Secrets: the database connection string is managed by Hyperdrive in the Cloudflare
dashboard (never commit it). Local dev needs
`CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE=<postgres url>`.

## Gotchas (both cost us hours)

1. Hyperdrive + node-postgres is gone: Hyperdrive intermittently hangs queries
   under concurrent polling and exhausts the pool. The worker now talks to
   Supabase's REST API (PostgREST) with two secrets (`SUPABASE_URL`,
   `SUPABASE_SECRET_KEY`) — plain HTTP, no pool to leak.
2. Historical: even on Hyperdrive's direct 5432 connection, `pg` needed
   `prepareThreshold: 0` (settle hung on the extended query protocol).
