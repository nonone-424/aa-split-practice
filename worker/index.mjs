/**
 * Cloudflare Worker for the Table Split web app.
 *
 * Serves the static export from ./out and handles POST /api/receipt with the
 * ILMU vision model. The API key lives in a Worker secret (ILMU_API_KEY) and
 * never reaches a phone or a browser.
 */
import { Room } from "./room-do.mjs";

export { Room };

const ROOM_PATH = /^\/api\/rooms\/([A-F0-9]{8})(?:\/(publish|join|claim|ready|settle|paid|review|remove|leave))?$/;
const ILMU_URL = "https://api.ilmu.ai/anthropic/v1/messages";
const MODEL = "ilmu-glm-5.3-flash";
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 12;

const hits = new Map();

const PROMPT = `Read this restaurant bill photo and return ONLY minified JSON, no prose and no markdown:
{"items":[{"name":"<dish exactly as printed>","qty":<integer>,"amount":"<line total>"}],"service":"<service charge, else 0>","tax":"<tax/SST/GST, else 0>","total":"<printed bill total>"}
Rules:
- amount is the line total (the right-most money column). Never use the unit price.
- Skip subtotal, rounding, cash, change, card and payment rows; keep every real dish.
- Keep the dish name in its printed language.
- Copy amounts exactly as printed, as strings.`;

function cents(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).replace(/[^\d.,-]/g, "").replace(/,(\d{3})/g, "$1").replace(",", ".");
  const amount = Number(text);
  if (!Number.isFinite(amount) || amount < 0) return null;
  return Math.round(amount * 100);
}

function firstJson(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

function corsHeaders(request, url) {
  const origin = request.headers.get("origin");
  const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", Vary: "Origin" };
  if (origin && (origin === url.origin || origin === "capacitor://localhost")) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Headers"] = "Content-Type";
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
  }
  return headers;
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function rooms(request, env, url) {
  const headers = corsHeaders(request, url);
  const fail = (status, error) => Response.json({ error }, { status, headers });

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  const match = url.pathname.match(ROOM_PATH);
  if (!match) return fail(404, "Unknown room");
  const [, code, action = ""] = match;
  if (request.method !== (action ? "POST" : "GET")) return fail(405, "Method not allowed");

  const token = (request.headers.get("authorization") || "").replace(/^Bearer /, "");
  if (!/^[a-f0-9]{48}$/.test(token)) return fail(403, "Missing device identity");

  let body = "";
  if (action) {
    body = await request.text();
    if (new TextEncoder().encode(body).length > 8 * 1024 * 1024) return fail(413, "Payment QR is too large");
  }

  const callerId = "member-" + (await sha256Hex(token)).slice(0, 32);
  const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
  const inner = new URL("https://room.internal/");
  inner.searchParams.set("code", code);
  if (action) inner.searchParams.set("action", action);
  inner.searchParams.set("caller", callerId);

  const result = await stub.fetch(new Request(inner, {
    method: "POST",
    headers: {
      "x-token": token,
      "x-invite": request.headers.get("x-invite") || "",
      "content-type": "application/json",
    },
    body: action ? body : undefined,
  }));
  const data = await result.json().catch(() => ({ error: "Unavailable" }));
  if (!result.ok) return Response.json(data, { status: result.status, headers });
  if (!action && url.searchParams.get("revision") === String(data.revision)) {
    return Response.json({ unchanged: true, revision: data.revision }, { headers });
  }
  return Response.json(data, { headers });
}

async function receipt(request, url, env) {
  const headers = corsHeaders(request, url);
  const fail = (status, error) => Response.json({ error }, { status, headers });

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return fail(405, "Method not allowed");

  const key = env.ILMU_API_KEY;
  if (!key) return fail(503, "Receipt scanning is not configured");

  const ip = request.headers.get("cf-connecting-ip") || "local";
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter(time => now - time < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) return fail(429, "Too many scans, try again in a minute");
  recent.push(now);
  hits.set(ip, recent);

  let data;
  try {
    data = await request.json();
  } catch {
    return fail(400, "Invalid request");
  }
  const dataUrl = typeof data?.dataUrl === "string" ? data.dataUrl : "";
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return fail(400, "Send a dataUrl image");
  const mediaType = match[1] === "image/jpg" ? "image/jpeg" : match[1];
  const binary = atob(match[2]);
  if (binary.length === 0) return fail(400, "Empty image");
  if (binary.length > MAX_IMAGE_BYTES) return fail(413, "Photo is too large");

  let response;
  try {
    response = await fetch(ILMU_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 4000,
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: mediaType, data: match[2] } },
              { type: "text", text: PROMPT },
            ],
          },
        ],
      }),
    });
  } catch {
    return fail(504, "The reading service did not answer");
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    return Response.json(
      {
        error: "The reading service failed",
        upstreamStatus: response.status,
        keyInfo: { length: key.length, prefix: key.slice(0, 7), suffix: key.slice(-4), hasWhitespace: /\s/.test(key) },
        upstream: detail.slice(0, 300),
      },
      { status: 502, headers },
    );
  }

  const payload = await response.json().catch(() => null);
  const text = (payload?.content || []).map(block => block?.text || "").join("");
  const parsed = firstJson(text);
  if (!parsed || !Array.isArray(parsed.items)) return fail(502, "Could not read that photo");

  const items = [];
  for (const row of parsed.items) {
    const name = typeof row?.name === "string" ? row.name.trim() : "";
    const amount = cents(row?.amount);
    if (!name || amount === null || amount <= 0) continue;
    const qty = Number.isInteger(row?.qty) && row.qty > 0 && row.qty <= 99 ? row.qty : undefined;
    items.push(qty && qty >= 2 ? { name: `${name} ×${qty}`, cents: amount } : { name, cents: amount });
  }
  if (items.length === 0) return fail(422, "No priced items found");

  const serviceCents = cents(parsed.service) ?? 0;
  const sstCents = cents(parsed.tax) ?? 0;
  const printedTotal = cents(parsed.total);
  return Response.json(
    {
      items,
      serviceCents,
      sstCents,
      totalCents: printedTotal ?? items.reduce((sum, item) => sum + item.cents, 0) + serviceCents + sstCents,
      model: payload?.model || MODEL,
    },
    { status: 200, headers },
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/receipt") return receipt(request, url, env);
    if (url.pathname.startsWith("/api/rooms/")) return rooms(request, env, url);
    const asset = await env.ASSETS.fetch(request);
    const type = asset.headers.get("content-type") || "";
    if (!type.includes("text/html")) return asset;
    // The iPhone shell loads this URL, so never let a stale HTML document keep
    // pointing at old chunks.
    const headers = new Headers(asset.headers);
    headers.set("Cache-Control", "no-cache, must-revalidate");
    return new Response(asset.body, { status: asset.status, headers });
  },
};
