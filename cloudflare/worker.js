// AA Split — Workers entry: static assets + /api/rooms functions.
import pg from "pg";
import { applyRoomAction, fail, roomPath } from "./functions/api/rooms/room-actions.mjs";

let pool;

function getPool(env) {
  if (!pool) {
    // Hyperdrive does not support the extended query protocol, so keep every
    // statement in the simple text path (pg prepares automatically after 5 uses).
    pool = new pg.Pool({ connectionString: env.HYPERDRIVE.connectionString, max: 3, prepareThreshold: 0 });
    pool.on("error", error => console.error("Idle database connection failed", error.code || error.name));
  }
  return pool;
}

const CORS = origin => ({
  "Access-Control-Allow-Origin": origin || "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Invite",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
});

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return handleApi(request, env, url);
    return env.ASSETS.fetch(request);
  },
};

async function handleApi(request, env, url) {
  const origin = request.headers.get("origin");
  const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "Vary": "Origin" };
  const json = (status, data) => Response.json(data, { status, headers });
  try {
    if (origin && origin !== url.origin && origin !== "capacitor://localhost") return fail(403, "Origin unavailable");
    if (origin) Object.assign(headers, CORS(origin));
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    const [, code, action] = url.pathname.match(roomPath) || [];
    if (!code) return fail(404, "Unknown room");
    if (request.method !== (action ? "POST" : "GET")) return fail(405, "Method not allowed");
    const token = request.headers.get("authorization")?.replace(/^Bearer /, "") || "";
    if (!/^[a-f0-9]{48}$/.test(token)) return fail(403, "Missing device identity");
    let data = {};
    if (action) {
      const body = await request.text();
      if (body.length > 4 * 1024 * 1024) return fail(413, "Payment QR is too large");
      try { data = JSON.parse(body); } catch { return fail(400, "Invalid request"); }
      if (!data || typeof data !== "object" || Array.isArray(data)) return fail(400, "Invalid request");
    }
    const database = getPool(env);
    const client = await database.connect();
    try {
      await client.query("BEGIN");
      if (action) await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [code]);
      const { rows } = await client.query("SELECT state FROM table_rooms WHERE code=$1 AND expires_at > now()", [code]);
      const result = applyRoomAction(rows[0]?.state, { code, action, token, invite: request.headers.get("x-invite"), data });
      if (result.changed) {
        await client.query(`INSERT INTO table_rooms(code,state,expires_at) VALUES ($1,$2,$3)
          ON CONFLICT (code) DO UPDATE SET state=excluded.state,expires_at=excluded.expires_at`, [code, JSON.stringify(result.room), new Date(result.room.expires)]);
      }
      await client.query("COMMIT");
      return json(200, !action && url.searchParams.get("revision") === String(result.response.revision) ? { unchanged: true, revision: result.response.revision } : result.response);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  } catch (error) {
    if (!error.status) console.error("Room operation failed", error.code || error.name);
    return json(error.status || 500, { error: error.status ? error.message : "Unavailable" });
  }
}
