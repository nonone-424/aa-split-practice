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
  saveImage(options:{dataUrl:string}):Promise<void>;
  readQr(options:{dataUrl:string}):Promise<{value:string}>;
};

const ReceiptOcr = registerPlugin<ReceiptOcrPlugin>("ReceiptOcr");
export const saveNativeImage = (dataUrl:string) => ReceiptOcr.saveImage({dataUrl});
export const readNativeQr = (dataUrl:string) => ReceiptOcr.readQr({dataUrl});

/** Real recognition runs in the iOS app (Apple Vision); browsers fall back to sample data. */
export const canReadReceipts = () => Capacitor.getPlatform() === "ios";

export async function readReceiptLines(dataUrl: string): Promise<OcrLine[]> {
  const result = await ReceiptOcr.recognize({ dataUrl });
  return Array.isArray(result?.lines) ? result.lines : [];
}
