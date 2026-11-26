import type { BillItem } from "./bill";

export type ParsedReceipt = {
  items: BillItem[];
  serviceCents: number;
  sstCents: number;
  totalCents: number | null;
};

const PRICE_AT_END = /((?:\d{1,3}(?:[,\s]\d{3})+|\d+)[.,]\d{2})\s*$/;
const SERVICE_LINE = /SERVICE|CAJ\s+PERKHIDMATAN|SVC/i;
const TAX_LINE = /SST|GST|VAT|TAX|CUKAI/i;
const TOTAL_LINE = /TOTAL|JUMLAH|AMOUNT\s+DUE/i;
const IGNORE_LINE = /SUB\s*TOTAL|CASH|CHANGE|CARD|VISA|MASTER|DEBIT|CREDIT|BALANCE|TENDER|ROUND|PAID|REFUND|QTY|TABLE|INVOICE|RECEIPT\s*NO/i;
const QUANTITY_PREFIX = /^\s*\d+\s*[xX*]\s*/;

function toCents(raw: string): number {
  const normalised = raw.replace(/\s/g, "").replace(/,(\d{3})/g, "$1").replace(",", ".");
  return Math.round(Number(normalised) * 100);
}

/**
 * Turns raw OCR lines into receipt items plus the service charge, SST and total.
 * Deliberately forgiving: receipts vary a lot, and the user can edit every line.
 */
export function parseReceipt(lines: string[]): ParsedReceipt {
  const items: BillItem[] = [];
  let serviceCents = 0;
  let sstCents = 0;
  let totalCents: number | null = null;
  let sequence = 0;

  for (const raw of lines) {
    const line = raw.replace(/\s+/g, " ").trim();
    if (line.length < 3) continue;

    const price = line.match(PRICE_AT_END);
    if (!price) continue;
    const cents = toCents(price[1]);
    if (!Number.isSafeInteger(cents) || cents <= 0) continue;

    const label = line.slice(0, line.length - price[0].length).replace(/[.:=\-·…\s]+$/g, "").trim();

    // "incl. GST 5% 18.10" means the tax is already inside the printed prices.
    if (/INCL|INCLUSIVE/i.test(label)) continue;
    if (IGNORE_LINE.test(label)) {
      if (/SUB\s*TOTAL/i.test(label)) continue;
      continue;
    }
    if (SERVICE_LINE.test(label)) {
      serviceCents = Math.max(serviceCents, cents);
      continue;
    }
    if (TAX_LINE.test(label)) {
      sstCents = Math.max(sstCents, cents);
      continue;
    }
    if (TOTAL_LINE.test(label)) {
      totalCents = Math.max(totalCents ?? 0, cents);
      continue;
    }

    const name = label.replace(QUANTITY_PREFIX, "").replace(/^[*#·\-\s]+/, "").trim();
    if (!/[a-zA-Z]{2}/.test(name)) continue;
    if (name.length > 60) continue;
    if (items.some(item => item.name.toLowerCase() === name.toLowerCase() && item.cents === cents)) continue;

    sequence += 1;
    items.push({ id: `scan-${sequence}`, name, cents });
  }

  return {
    items,
    serviceCents,
    sstCents,
    totalCents: totalCents ?? (items.length ? items.reduce((sum, item) => sum + item.cents, 0) + serviceCents + sstCents : null),
  };
}
