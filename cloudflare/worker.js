// AA Split — Workers entry: static assets + /api/rooms functions.
//
// The room store is Supabase Postgres accessed over its REST API (PostgREST).
// An earlier revision used Hyperdrive + node-postgres, but Hyperdrive
// intermittently hangs queries under concurrent polling, which exhausted the
// connection pool. Plain HTTP has no pool to exhaust.
import { applyRoomAction, fail, roomPath } from "./functions/api/rooms/room-actions.mjs";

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

async function rest(env, path, options = {}) {
  const response = await fetch(env.SUPABASE_URL + "/rest/v1/" + path, {
    ...options,
    headers: {
      apikey: env.SUPABASE_SECRET_KEY,
      Authorization: "Bearer " + env.SUPABASE_SECRET_KEY,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  if (!response.ok) throw Object.assign(new Error("REST " + response.status + " " + (await response.text()).slice(0, 200)), { status: 502 });
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

const loadRoom = async (env, code) => {
  const rows = await rest(env, `table_rooms?code=eq.${encodeURIComponent(code)}&expires_at=gt.${new Date().toISOString()}&select=state&limit=1`);
  return rows?.[0]?.state ?? null;
};

const saveRoom = (env, code, room) => rest(env, "table_rooms", {
  method: "POST",
  headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
  body: JSON.stringify({ code, state: room, expires_at: new Date(room.expires).toISOString() }),
});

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
    let room = await loadRoom(env, code);
    const result = applyRoomAction(room, { code, action, token, invite: request.headers.get("x-invite"), data });
    if (result.changed) {
      // Concurrent writers both computed a room from the same snapshot; the
      // last upsert wins on roomCode collision, so retry once against the
      // stored revision when we did not build on top of it.
      if (room && result.room.revision !== room.revision + 1) {
        room = await loadRoom(env, code);
        const retried = applyRoomAction(room, { code, action, token, invite: request.headers.get("x-invite"), data });
        if (retried.changed) await saveRoom(env, code, retried.room);
        return json(200, retried.response);
      }
      await saveRoom(env, code, result.room);
    }
    return json(200, !action && url.searchParams.get("revision") === String(result.response.revision) ? { unchanged: true, revision: result.response.revision } : result.response);
  } catch (error) {
    if (!error.status) console.error("Room operation failed", error.code || error.name, error.message);
    return json(error.status || 500, { error: error.status ? error.message : "Unavailable" });
  }
}
