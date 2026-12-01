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

1. Hyperdrive must point at the **direct connection** (port 5432). The Supabase
   transaction pooler (6543) fails with "proxy request failed".
2. `pg.Pool` must set `prepareThreshold: 0`. Hyperdrive does not support the
   extended query protocol; without it any write path that runs enough queries
   for pg to auto-prepare (settle) hangs until the runtime cancels the request.
