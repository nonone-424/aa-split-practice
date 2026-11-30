import type { BillItem } from "./bill";
import type { OcrLine } from "./receipt-ocr";

export type ParsedReceipt = {
  items: BillItem[];
  serviceCents: number;
  sstCents: number;
  totalCents: number | null;
};

export type OcrCell = { text: string; x: number };
export type OcrRow = { cells: OcrCell[] };

/** A number as printed: 18, 18.00, 1,200.00, 1.200,00, and OCR slips like 1O.00. */
const NUMBER = /^-?(?:\d{1,3}(?:[.,]\d{3})+|\d+)(?:[.,]\d{1,2})?$/;
const LOOKS_NUMERIC = /^[-0-9OoIlSsBb,.]{1,12}$/;

const SERVICE_LINE = /SERVICE|CAJ\s+PERKHIDMATAN|SVC|服务费|服務費|餐位费|餐位費|茶位费|茶位費|开台费/i;
const TAX_LINE = /SST|GST|VAT|TAX|CUKAI|税|稅/i;
const TOTAL_LINE = /(?:^|\b)TOTAL|JUMLAH|AMOUNT\s+DUE|合计|合計|总计|總計|小计|小計|应付|應付|应收|應收|总额|總額/i;
const NOT_AN_ITEM = /SUB\s*TOTAL|CASH|CHANGE|CARD|VISA|MASTER|DEBIT|CREDIT|BALANCE|TENDER|ROUND|PAID|REFUND/i;
const HEADER_OR_META = /收银员|收銀員|桌号|桌號|餐位|时间|時間|日期|电话|電話|数量|數量|单价|單價|金额|金額|单号|單號|发票|發票|地址|门店|門店|欢迎|歡迎|谢谢|謝謝|QTY|TABLE|INVOICE|RECEIPT\s*NO|TEL\b/i;
const TAX_INCLUDED = /INCL|INCLUSIVE|含税|含稅|已含/i;
const DATE_OR_TIME = /\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{1,2}:\d{2}/;

/** Common OCR slips inside a price column. Only applied when the result is a number. */
function repairDigits(raw: string): string {
  const fixed = raw
    .replace(/[Oo]/g, "0")
    .replace(/[Il]/g, "1")
    .replace(/[Ss]/g, "5")
    .replace(/[Bb]/g, "8");
  return fixed;
}

function toCents(raw: string): number | null {
  const candidate = NUMBER.test(raw) ? raw : NUMBER.test(repairDigits(raw)) ? repairDigits(raw) : null;
  if (!candidate) return null;
  const normalised = candidate.replace(/[^\d.,-]/g, "").replace(/,(\d{3})/g, "$1").replace(",", ".");
  const value = Math.round(Number(normalised) * 100);
  return Number.isSafeInteger(value) ? value : null;
}

/**
 * Vision returns one observation per column on table-style receipts. Group the
 * boxes into printed rows and keep each cell's horizontal position, so a price
 * can be matched to the column it belongs to instead of "the last number".
 */
export function rowsFromLines(lines: OcrLine[]): OcrRow[] {
  const boxed = lines.filter(line => typeof line.y === "number" && typeof line.x === "number");
  if (boxed.length === 0) {
    return lines.map(line => ({ cells: [{ text: line.text, x: 0 }] }));
  }

  const rows: { top: number; height: number; cells: OcrCell[] }[] = [];
  for (const line of boxed) {
    const top = 1 - ((line.y ?? 0) + (line.h ?? 0));
    const height = line.h ?? 0.02;
    const row = rows.find(candidate => Math.abs(candidate.top - top) <= Math.max(height, candidate.height) * 0.6);
    if (row) {
      row.cells.push({ text: line.text, x: line.x ?? 0 });
      row.top = Math.min(row.top, top);
      row.height = Math.max(row.height, height);
    } else {
      rows.push({ top, height, cells: [{ text: line.text, x: line.x ?? 0 }] });
    }
  }

  return rows
    .sort((a, b) => a.top - b.top)
    .map(row => ({ cells: row.cells.sort((a, b) => a.x - b.x) }));
}

const rowText = (row: OcrRow) => row.cells.map(cell => cell.text).join(" ").trim();

/** Finds the x position of the printed amount column from the header row. */
function amountColumn(rows: OcrRow[]): number | null {
  for (const row of rows) {
    const text = rowText(row);
    if (!/数量|数量|QTY|单价|單價|PRICE|RATE|金额|金額|AMOUNT/i.test(text)) continue;
    const amountCell = row.cells.find(cell => /金额|金額|AMOUNT|TOTAL/i.test(cell.text));
    if (amountCell) return amountCell.x;
  }
  return null;
}

const isNumericCell = (cell: OcrCell) => toCents(cell.text) !== null;

/** Price printed inside a longer line: "2 x Masala chai 80.00". */
function trailingPrice(cell: OcrCell): { cents: number; consumed: string } | null {
  const match = cell.text.match(/((?:\d{1,3}(?:[,\s]\d{3})+|\d+)[.,]\d{2})\s*$/);
  if (!match) return null;
  const cents = toCents(match[1]);
  return cents === null ? null : { cents, consumed: match[0] };
}

function pickAmountCell(
  row: OcrRow,
  column: number | null,
  qtyColumn: boolean,
): { cents: number; cell: OcrCell; consumed?: string } | null {
  const numeric = row.cells
    .map(cell => ({ cell, cents: toCents(cell.text) }))
    .filter((entry): entry is { cell: OcrCell; cents: number } => entry.cents !== null && entry.cents >= 0);
  if (numeric.length === 0) {
    for (let index = row.cells.length - 1; index >= 0; index -= 1) {
      const found = trailingPrice(row.cells[index]);
      if (found) return { cents: found.cents, cell: row.cells[index], consumed: found.consumed };
    }
    return null;
  }

  if (column !== null) {
    return numeric.reduce((best, entry) =>
      Math.abs(entry.cell.x - column) < Math.abs(best.cell.x - column) ? entry : best,
    );
  }

  if (qtyColumn && numeric.length >= 2) {
    // "2 x 90.00 180.00": prefer a value that equals qty * the value before it.
    const last = numeric[numeric.length - 1];
    const before = numeric[numeric.length - 2];
    const qty = numeric[numeric.length - 3]?.cents ?? null;
    if (qty && qty >= 1 && qty <= 20) {
      const expected = Math.round((qty * before.cents) / 100);
      if (Math.abs(expected - last.cents) <= 2) return last;
      if (Math.abs(expected - before.cents) <= 2) return before;
    }
  }

  return numeric[numeric.length - 1];
}

/**
 * Turns OCR rows into receipt items plus service charge, SST and total.
 * Handles "name amount" rows, four column tables (name qty unit amount), and a
 * few common OCR digit slips. The user can still edit every line.
 */
export function parseReceipt(input: OcrRow[] | string[]): ParsedReceipt {
  const rows: OcrRow[] = input.map(row => (typeof row === "string" ? { cells: [{ text: row, x: 0 }] } : row));
  const column = amountColumn(rows);
  const hasQtyColumn = rows.some(row => /数量|數量|QTY/i.test(rowText(row)));

  const items: BillItem[] = [];
  let serviceCents = 0;
  let sstCents = 0;
  let totalCents: number | null = null;
  let sequence = 0;

  for (const row of rows) {
    const text = rowText(row);
    if (text.length < 3) continue;

    const picked = pickAmountCell(row, column, hasQtyColumn);
    if (!picked) continue;
    const cents = picked.cents;
    if (!Number.isSafeInteger(cents) || cents < 0) continue;

    // The label is what is left once the amount, the quantity and the unit price
    // cells are taken out, so a four column row reads just "爽口拍黄瓜".
    const parts = row.cells
      .filter(cell => cell !== picked.cell && !isNumericCell(cell))
      .map(cell => cell.text);
    if (picked.consumed) {
      const rest = picked.cell.text.slice(0, picked.cell.text.length - picked.consumed.length).trim();
      if (rest) parts.push(rest);
    }
    const label = parts
      .join(" ")
      .replace(/\s+/g, " ")
      .replace(/^\s*\d+\s*[xX*]\s*/, "")
      .replace(/[.·:=\-…\s]+$/g, "")
      .trim();

    if (HEADER_OR_META.test(label)) continue;
    if (DATE_OR_TIME.test(label)) continue;
    if (TAX_INCLUDED.test(label)) continue;
    if (NOT_AN_ITEM.test(label)) continue;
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
    if (cents === 0) continue;
    if (!(/[a-zA-Z]{2}/.test(label) || /[\u3400-\u9fff]{2}/.test(label))) continue;
    if (label.length > 60) continue;
    if (items.some(item => item.name === label && item.cents === cents)) continue;

    sequence += 1;
    items.push({ id: `scan-${sequence}`, name: label, cents });
  }

  return {
    items,
    serviceCents,
    sstCents,
    totalCents: totalCents ?? (items.length ? items.reduce((sum, item) => sum + item.cents, 0) + serviceCents + sstCents : null),
  };
}
