import type { BillItem } from "./bill";
import type { OcrLine } from "./receipt-ocr";

export type ParsedReceipt = {
  items: BillItem[];
  serviceCents: number;
  sstCents: number;
  totalCents: number | null;
};

/** A trailing column that looks like money or a quantity: 18, 18.00, 1,200.00, 1.200,00. */
const TRAILING_NUMBER = /^-?(?:\d{1,3}(?:[.,]\d{3})+|\d+)(?:[.,]\d{1,2})?$/;

const SERVICE_LINE = /SERVICE|CAJ\s+PERKHIDMATAN|SVC|服务费|服務費|餐位费|餐位費|茶位费|茶位費|开台费/i;
const TAX_LINE = /SST|GST|VAT|TAX|CUKAI|税|稅/i;
const TOTAL_LINE = /(?:^|\b)TOTAL|JUMLAH|AMOUNT\s+DUE|合计|合計|总计|總計|小计|小計|应付|應付|应收|應收|总额|總額/i;
const SUBTOTAL_OR_NOISE = /SUB\s*TOTAL|CASH|CHANGE|CARD|VISA|MASTER|DEBIT|CREDIT|BALANCE|TENDER|ROUND|PAID|REFUND/i;
const DATE_OR_TIME = /\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{1,2}:\d{2}/;
const HEADER_OR_META = /收银员|收銀員|桌号|桌號|餐位|时间|時間|日期|电话|電話|数量|數量|单价|單價|金额|金額|单号|單號|发票|發票|地址|门店|門店|欢迎|歡迎|谢谢|謝謝|QTY|TABLE|INVOICE|RECEIPT\s*NO|TEL\b/i;
/** "incl. GST" / "含税" means the tax is already inside the printed prices. */
const TAX_INCLUDED = /INCL|INCLUSIVE|含税|含稅|已含/i;

function toCents(raw: string): number {
  const normalised = raw
    .replace(/[^\d.,-]/g, "")
    .replace(/\s/g, "")
    .replace(/,(\d{3})/g, "$1")
    .replace(",", ".");
  return Math.round(Number(normalised) * 100);
}

/**
 * Splits the trailing columns off a line.
 * "爽口拍黄瓜 1 18 18" -> label "爽口拍黄瓜", numbers ["1", "18", "18"]
 * "Masala chai 80.00"  -> label "Masala chai", numbers ["80.00"]
 */
function splitTrailingNumbers(line: string): { label: string; numbers: string[] } {
  const parts = line.split(/\s+/);
  const numbers: string[] = [];
  while (parts.length > 1) {
    const candidate = parts[parts.length - 1].replace(/^[¥￥$]|RM/gi, "");
    if (!TRAILING_NUMBER.test(candidate)) break;
    numbers.unshift(candidate);
    parts.pop();
  }
  return { label: parts.join(" ").replace(/[.·:=\-…\s]+$/g, "").trim(), numbers };
}

/**
 * Vision often returns one observation per column, so "爽口拍黄瓜 | 1 | 18 | 18"
 * arrives as four boxes. Rebuild the printed rows from their Y position before
 * looking for prices.
 */
export function rowsFromLines(lines: OcrLine[]): string[] {
  const boxed = lines.filter(line => typeof line.y === "number" && typeof line.x === "number");
  if (boxed.length === 0) return lines.map(line => line.text);

  const rows: { top: number; height: number; parts: { x: number; text: string }[] }[] = [];
  for (const line of boxed) {
    const top = 1 - ((line.y ?? 0) + (line.h ?? 0));
    const height = line.h ?? 0.02;
    const row = rows.find(candidate => Math.abs(candidate.top - top) <= Math.max(height, candidate.height) * 0.6);
    if (row) {
      row.parts.push({ x: line.x ?? 0, text: line.text });
      row.top = Math.min(row.top, top);
      row.height = Math.max(row.height, height);
    } else {
      rows.push({ top, height, parts: [{ x: line.x ?? 0, text: line.text }] });
    }
  }

  return rows
    .sort((a, b) => a.top - b.top)
    .map(row => row.parts.sort((a, b) => a.x - b.x).map(part => part.text).join(" ").trim())
    .filter(Boolean);
}

const hasName = (value: string) => /[a-zA-Z]{2}/.test(value) || /[\u3400-\u9fff]{2}/.test(value);

/**
 * Turns raw OCR lines into receipt items plus the service charge, SST and total.
 * Handles both "name ... amount" and "name qty unit amount" receipts, in English,
 * Malay and Chinese. Deliberately forgiving: the user can edit every line.
 */
export function parseReceipt(lines: string[]): ParsedReceipt {
  const items: BillItem[] = [];
  let serviceCents = 0;
  let sstCents = 0;
  let totalCents: number | null = null;
  let sequence = 0;

  for (const raw of lines) {
    const line = raw.replace(/\s+/g, " ").trim();
    if (line.length < 2) continue;

    const { label, numbers } = splitTrailingNumbers(line);
    if (numbers.length === 0) continue;

    const cents = toCents(numbers[numbers.length - 1]);
    if (!Number.isSafeInteger(cents) || cents < 0) continue;
    const cleaned = label.replace(/^[*#·\-\s]+/, "").trim();

    if (DATE_OR_TIME.test(cleaned)) continue;
    if (TAX_INCLUDED.test(cleaned)) continue;
    if (SUBTOTAL_OR_NOISE.test(cleaned)) continue;
    if (SERVICE_LINE.test(cleaned)) {
      serviceCents = Math.max(serviceCents, cents);
      continue;
    }
    if (HEADER_OR_META.test(cleaned)) continue;
    if (TAX_LINE.test(cleaned)) {
      sstCents = Math.max(sstCents, cents);
      continue;
    }
    if (TOTAL_LINE.test(cleaned)) {
      totalCents = Math.max(totalCents ?? 0, cents);
      continue;
    }
    if (cents === 0) continue;
    if (!hasName(cleaned)) continue;
    if (cleaned.length > 60) continue;


    sequence += 1;
    const quantity = numbers.length === 3 ? Number(numbers[0]) : undefined;
    const unitCents = quantity !== undefined && Number.isInteger(quantity) ? toCents(numbers[1]) : undefined;
    items.push({ id: `scan-${sequence}`, name: cleaned, cents, quantity, unitCents });
  }

  return {
    items,
    serviceCents,
    sstCents,
    totalCents,
  };
}
