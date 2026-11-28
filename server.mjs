import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { scanOfficialReceipt } from "./official-receipt.mjs";

const limit = 10 * 1024 * 1024;
const imageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);
const cents = n => Number.isSafeInteger(n) && n >= 0;
function validDraft(d) {
  return d?.currency === "MYR" && Array.isArray(d.items) && d.items.length > 0 &&
    d.items.every(i => typeof i?.name === "string" && i.name.trim() && cents(i.cents)) &&
    cents(d.serviceCents) && cents(d.sstCents) && Number.isSafeInteger(d.roundingCents) &&
    (d.receiptTotalCents === null || cents(d.receiptTotalCents));
}

export function receiptServer(scan = scanOfficialReceipt) {
  return createServer(async (req, res) => {
    function reply(status, payload) {
      res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(payload));
    }
    if (req.url !== "/receipts/scan") return reply(404, { error: "NOT_FOUND" });
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return reply(405, { error: "METHOD_NOT_ALLOWED" });
    }
    if (!scan) return reply(503, { error: "OFFICIAL_API_NOT_CONFIGURED" });
    const type = req.headers["content-type"] ?? "";
    if (!/^multipart\/form-data\s*;/i.test(type)) return reply(415, { error: "EXPECTED_MULTIPART" });
    let image;
    try {
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > limit) return reply(413, { error: "UPLOAD_TOO_LARGE" });
        chunks.push(chunk);
      }
      const form = await new Response(Buffer.concat(chunks), { headers: { "Content-Type": type } }).formData();
      image = form.get("image");
      if (!(image instanceof File) || !image.size || !imageTypes.has(image.type)) {
        return reply(400, { error: "INVALID_RECEIPT_IMAGE" });
      }
    } catch {
      return reply(400, { error: "INVALID_UPLOAD" });
    }
    try {
      const draft = await scan(image);
      if (!validDraft(draft)) return reply(502, { error: "INVALID_SCAN_RESULT" });
      reply(200, { draft });
    } catch {
      reply(502, { error: "SCAN_FAILED" });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 3816);
  receiptServer().listen(port, "127.0.0.1", () => console.log(`Receipt API listening on localhost:${port}`));
}
