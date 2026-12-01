import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { roomOrigin } from "./shared-room";
import { PRACTICE_ROOM_CODE } from "./practice-room";

export type ServerScan = {
  items: { name: string; cents: number }[];
  serviceCents: number;
  sstCents: number;
  totalCents: number | null;
  model?: string;
};

function normalise(payload: unknown): ServerScan | null {
  const data = payload as Partial<ServerScan> | null;
  if (!data || !Array.isArray(data.items)) return null;
  const items = data.items
    .filter(item => item && typeof item.name === "string" && Number.isSafeInteger(item.cents) && item.cents > 0)
    .map(item => ({ name: item.name, cents: item.cents }));
  if (items.length === 0) return null;
  return {
    items,
    serviceCents: Number.isSafeInteger(data.serviceCents) ? (data.serviceCents as number) : 0,
    sstCents: Number.isSafeInteger(data.sstCents) ? (data.sstCents as number) : 0,
    totalCents: Number.isSafeInteger(data.totalCents) ? (data.totalCents as number) : null,
    model: typeof data.model === "string" ? data.model : undefined,
  };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("image"));
    image.src = src;
  });
}

/**
 * Phone photos are several megabytes, which makes the upload and the model
 * slow. A 1400px long edge is still plenty for a receipt and cuts the wait by
 * more than half.
 */
async function shrinkPhoto(dataUrl: string, maxSide = 1400): Promise<string> {
  if (typeof document === "undefined") return dataUrl;
  try {
    const image = await loadImage(dataUrl);
    const longest = Math.max(image.naturalWidth, image.naturalHeight);
    if (!longest || longest <= maxSide) return dataUrl;
    const scale = maxSide / longest;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    const context = canvas.getContext("2d");
    if (!context) return dataUrl;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.82);
  } catch {
    return dataUrl;
  }
}

/**
 * Reads a bill with the ILMU vision model through our own room server.
 * The API key never reaches the phone; the server holds it.
 * Returns null when the service is unavailable so the caller can fall back.
 */
export async function scanReceiptOnServer(code: string, dataUrl: string): Promise<ServerScan | null> {
  if (!dataUrl.startsWith("data:image/")) return null;
  const photo = await shrinkPhoto(dataUrl);
  // Prefer the origin the app is actually served from: a room code from an
  // older session can still carry a stored origin that no longer answers.
  const served = typeof location !== "undefined" && location.protocol === "https:" ? location.origin : "";
  const origin = served || roomOrigin(code || PRACTICE_ROOM_CODE);
  if (!origin) return null;
  const url = `${origin.replace(/\/$/, "")}/api/receipt`;

  try {
    if (Capacitor.isNativePlatform()) {
      const response = await CapacitorHttp.request({
        url,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        data: { dataUrl: photo },
        connectTimeout: 8000,
        readTimeout: 70000,
      });
      if (response.status !== 200) return null;
      return normalise(response.data);
    }
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dataUrl: photo }),
      signal: AbortSignal.timeout(70000),
    });
    if (!response.ok) return null;
    return normalise(await response.json());
  } catch {
    return null;
  }
}
