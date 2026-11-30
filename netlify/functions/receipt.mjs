/**
 * POST /api/receipt
 *
 * Reads a photographed bill with the ILMU vision model and returns structured
 * line items. The API key lives only in the Netlify environment
 * (ILMU_API_KEY); it is never sent to a phone or a browser.
 */
const ILMU_URL = "https://api.ilmu.ai/anthropic/v1/messages";
const MODEL = "ilmu-glm-5.3-flash";
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 12;

// Best-effort per-instance throttle so a leaked endpoint cannot burn the quota.
const hits = new Map();

export const config = { path: ["/api/receipt"] };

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

export default async function handler(request) {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  const headers = {
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    Vary: "Origin",
  };
  const fail = (status, error) => Response.json({ error }, { status, headers });

  if (origin && origin !== url.origin && origin !== "capacitor://localhost") return fail(403, "Origin unavailable");
  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Headers"] = "Content-Type";
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
  }
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return fail(405, "Method not allowed");

  const key = process.env.ILMU_API_KEY;
  if (!key) return fail(503, "Receipt scanning is not configured");

  const ip = request.headers.get("x-nf-client-connection-ip") || request.headers.get("client-ip") || "local";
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
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|heic));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return fail(400, "Send a dataUrl image");
  const mediaType = match[1] === "image/jpg" ? "image/jpeg" : match[1];
  const raw = Buffer.from(match[2], "base64");
  if (raw.length === 0) return fail(400, "Empty image");
  if (raw.length > MAX_IMAGE_BYTES) return fail(413, "Photo is too large");

  let response;
  try {
    response = await fetch(ILMU_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 4000,
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: mediaType, data: raw.toString("base64") } },
              { type: "text", text: PROMPT },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    return fail(504, "The reading service did not answer");
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    // Fingerprint only: length, head, tail, whitespace. Never the key itself.
    const keyInfo = {
      length: key.length,
      prefix: key.slice(0, 7),
      suffix: key.slice(-4),
      hasWhitespace: /\s/.test(key),
      hasQuotes: /["']/.test(key),
    };
    console.error("ILMU returned", response.status, detail.slice(0, 300));
    // Surface the upstream reason so a broken key or model name is obvious
    // from the client instead of only in the function logs.
    return Response.json(
      { error: "The reading service failed", upstreamStatus: response.status, keyInfo, upstream: detail.slice(0, 400) },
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
