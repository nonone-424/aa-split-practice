import { Capacitor, registerPlugin } from "@capacitor/core";

export type OcrLine = {
  text: string;
  confidence: number;
  /** Normalised Vision bounding box; origin is the bottom-left corner. */
  x?: number;
  y?: number;
  w?: number;
  h?: number;
};

type ReceiptOcrPlugin = {
  recognize(options: { dataUrl: string }): Promise<{ lines: OcrLine[] }>;
};

const ReceiptOcr = registerPlugin<ReceiptOcrPlugin>("ReceiptOcr");

/** Real recognition runs in the iOS app (Apple Vision); browsers fall back to sample data. */
export const canReadReceipts = () => Capacitor.getPlatform() === "ios";

export async function readReceiptLines(dataUrl: string): Promise<OcrLine[]> {
  const result = await ReceiptOcr.recognize({ dataUrl });
  return Array.isArray(result?.lines) ? result.lines : [];
}
