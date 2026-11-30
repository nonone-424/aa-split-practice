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

const QTY_HEADER = /数量|數量|QTY|COUNT|PCS/i;
const UNIT_HEADER = /单价|單價|PRICE|RATE|UNIT/i;
const AMOUNT_HEADER = /金额|金額|AMOUNT|小计|小計|SUM|TOTAL/i;

const SERVICE_LINE = /SERVICE|CAJ\s+PERKHIDMATAN|SVC|服务费|服務費|餐位费|餐位費|茶位费|茶位費|开台费/i;
const TAX_LINE = /SST|GST|VAT|TAX|CUKAI|税|稅/i;
const TOTAL_LINE = /(?:^|\b)TOTAL|JUMLAH|AMOUNT\s+DUE|合计|合計|总计|總計|小计|小計|应付|應付|应收|應收|总额|總額/i;
const NOT_AN_ITEM = /SUB\s*TOTAL|CASH|CHANGE|CARD|VISA|MASTER|DEBIT|CREDIT|BALANCE|TENDER|ROUND|PAID|REFUND/i;
const HEADER_OR_META = /收银员|收銀員|桌号|桌號|餐位|时间|時間|日期|电话|電話|数量|數量|单价|單價|金额|金額|单号|單號|发票|發票|地址|门店|門店|欢迎|歡迎|谢谢|謝謝|QTY|TABLE|INVOICE|RECEIPT\s*NO|TEL\b/i;
const TAX_INCLUDED = /INCL|INCLUSIVE|含税|含稅|已含/i;
const DATE_OR_TIME = /\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{1,2}:\d{2}/;

/** Common OCR slips inside a price column. Only applied when the result is a number. */
function repairDigits(raw: string): string {
  return raw
    .replace(/[Oo]/g, "0")
    .replace(/[Il]/g, "1")
    .replace(/[Ss]/g, "5")
    .replace(/[Bb]/g, "8");
}

function toCents(raw: string): number | null {
  const candidate = NUMBER.test(raw) ? raw : NUMBER.test(repairDigits(raw)) ? repairDigits(raw) : null;
  if (!candidate) return null;
  const normalised = candidate.replace(/[^\d.,-]/g, "").replace(/,(\d{3})/g, "$1").replace(",", ".");
  const value = Math.round(Number(normalised) * 100);
  return Number.isSafeInteger(value) ? value : null;
}

const isNumeric = (cell: OcrCell) => toCents(cell.text) !== null;
const rowText = (row: OcrRow) => row.cells.map(cell => cell.text).join(" ").trim();

/**
 * Vision returns one observation per column on table-style receipts. Group the
 * boxes into printed rows and keep each cell's horizontal position, so a value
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

type Roles = { qty: number | null; unit: number | null; amount: number | null };

/** Reads the printed column titles to learn what each column means. */
function headerRoles(rows: OcrRow[]): Roles {
  for (const row of rows) {
    const qty = row.cells.find(cell => QTY_HEADER.test(cell.text));
    const unit = row.cells.find(cell => UNIT_HEADER.test(cell.text));
    const amount = row.cells.find(cell => AMOUNT_HEADER.test(cell.text));
    if ([qty, unit, amount].filter(Boolean).length >= 2) {
      return { qty: qty?.x ?? null, unit: unit?.x ?? null, amount: amount?.x ?? null };
    }
  }
  return { qty: null, unit: null, amount: null };
}

type Column = { x: number; total: number; count: number };

/** Clusters numeric cells into vertical columns by their horizontal position. */
function numericColumns(rows: OcrRow[], skip: (row: OcrRow) => boolean): Column[] {
  const columns: Column[] = [];
  for (const row of rows) {
    if (skip(row)) continue;
    for (const cell of row.cells) {
      const cents = toCents(cell.text);
      if (cents === null || cents <= 0) continue;
      const column = columns.find(candidate => Math.abs(candidate.x - cell.x) <= 0.04);
      if (column) {
        column.total += cents;
        column.count += 1;
        column.x = (column.x * (column.count - 1) + cell.x) / column.count;
      } else {
        columns.push({ x: cell.x, total: cents, count: 1 });
      }
    }
  }
  return columns.sort((a, b) => a.x - b.x);
}

const isSummaryRow = (row: OcrRow) => {
  const text = rowText(row);
  return TOTAL_LINE.test(text) || NOT_AN_ITEM.test(text) || SERVICE_LINE.test(text) || TAX_LINE.test(text);
};

/**
 * Decides which column holds the line amount:
 *   1. the column under the printed 金额/AMOUNT header;
 *   2. otherwise the column whose sum is closest to the printed total, which
 *      rescues receipts where the header itself was misread;
 *   3. otherwise the right-most numeric column.
 */
function amountColumnFor(rows: OcrRow[], roles: Roles, printedTotal: number | null): number | null {
  const columns = numericColumns(rows, isSummaryRow);
  const bestByTotal = printedTotal !== null && printedTotal > 0
    ? columns
        .map(column => ({ column, diff: Math.abs(column.total - printedTotal) }))
        .filter(entry => entry.diff / printedTotal < 0.05)
        .sort((a, b) => a.diff - b.diff)[0]?.column ?? null
    : null;

  if (roles.amount !== null) {
    // Guard against a column titled 金额 whose values were misread: if its sum
    // is nowhere near the printed total but another column matches, trust the
    // total. This is the case where every price came out as 11111.
    const headerColumn = columns.find(column => Math.abs(column.x - (roles.amount ?? 0)) <= 0.06);
    if (headerColumn && printedTotal && bestByTotal && headerColumn !== bestByTotal) {
      const off = Math.abs(headerColumn.total - printedTotal) / printedTotal;
      if (off > 0.05) return bestByTotal.x;
    }
    return roles.amount;
  }

  if (bestByTotal) return bestByTotal.x;
  return columns.length ? columns[columns.length - 1].x : null;
}

type Picked = { cents: number; cell: OcrCell; consumed?: string };

function cellAt(row: OcrRow, x: number | null): OcrCell | null {
  if (x === null) return null;
  const candidates = row.cells
    .filter(cell => toCents(cell.text) !== null)
    .map(cell => ({ cell, distance: Math.abs(cell.x - x) }))
    .sort((a, b) => a.distance - b.distance);
  return candidates.length && candidates[0].distance <= 0.06 ? candidates[0].cell : null;
}

/** Price printed inside a longer line: "2 x Masala chai 80.00". */
function trailingPrice(cell: OcrCell): { cents: number; consumed: string } | null {
  const match = cell.text.match(/((?:\d{1,3}(?:[,\s]\d{3})+|\d+)[.,]\d{2})\s*$/);
  if (!match) return null;
  const cents = toCents(match[1]);
  return cents === null ? null : { cents, consumed: match[0] };
}

function pickAmount(row: OcrRow, amountX: number | null): Picked | null {
  const cell = cellAt(row, amountX);
  if (cell) {
    const cents = toCents(cell.text);
    if (cents !== null) return { cents, cell };
  }
  // No column to point at: a bare number on its own wins, then a trailing price.
  const bare = [...row.cells].reverse().find(entry => toCents(entry.text) !== null);
  if (bare) return { cents: toCents(bare.text) as number, cell: bare };
  for (let index = row.cells.length - 1; index >= 0; index -= 1) {
    const found = trailingPrice(row.cells[index]);
    if (found) return { cents: found.cents, cell: row.cells[index], consumed: found.consumed };
  }
  return null;
}

/**
 * Turns OCR rows into receipt items plus service charge, SST and total.
 * Understands "name amount", four column tables (name qty unit amount) and a
 * few OCR digit slips. A quantity of two or more is kept in the name as "×2"
 * so the bill shows how many were ordered. Every line stays editable.
 */
export function parseReceipt(input: OcrRow[] | string[]): ParsedReceipt {
  const rows: OcrRow[] = input.map(row => (typeof row === "string" ? { cells: [{ text: row, x: 0 }] } : row));

  // First pass: totals, service and tax.
  let serviceCents = 0;
  let sstCents = 0;
  let printedTotal: number | null = null;
  for (const row of rows) {
    const text = rowText(row);
    const picked = pickAmount(row, null);
    if (!picked || picked.cents <= 0) continue;
    const label = text.replace(picked.cell.text, "").trim() || picked.cell.text.replace(picked.consumed ?? "", "").trim();
    if (TAX_INCLUDED.test(text)) continue;
    if (SERVICE_LINE.test(text)) serviceCents = Math.max(serviceCents, picked.cents);
    else if (TAX_LINE.test(text)) sstCents = Math.max(sstCents, picked.cents);
    else if (TOTAL_LINE.test(text)) printedTotal = Math.max(printedTotal ?? 0, picked.cents);
    void label;
  }

  const roles = headerRoles(rows);
  const amountX = amountColumnFor(rows, roles, printedTotal);
  const qtyX = roles.qty;

  const items: BillItem[] = [];
  let sequence = 0;

  for (const row of rows) {
    const text = rowText(row);
    if (text.length < 3) continue;
    if (TOTAL_LINE.test(text) || SERVICE_LINE.test(text) || TAX_LINE.test(text)) continue;
    if (NOT_AN_ITEM.test(text) || TAX_INCLUDED.test(text)) continue;
    if (HEADER_OR_META.test(text) || DATE_OR_TIME.test(text)) continue;

    const picked = pickAmount(row, amountX);
    if (!picked) continue;
    const cents = picked.cents;
    if (!Number.isSafeInteger(cents) || cents <= 0) continue;

    // Quantity: from the qty column when the table has one, or from a "2 x" prefix.
    let quantity: number | null = null;
    const qtyCell = cellAt(row, qtyX);
    const qtyFromColumn = qtyCell ? toCents(qtyCell.text) : null;
    const qtyValue = qtyFromColumn === null ? null : qtyFromColumn / 100;
    if (qtyValue !== null && Number.isInteger(qtyValue) && qtyValue >= 1 && qtyValue <= 99) {
      quantity = qtyValue;
    }

    const parts = row.cells
      .filter(cell => cell !== picked.cell && !isNumeric(cell))
      .map(cell => cell.text);
    if (picked.consumed) {
      const rest = picked.cell.text.slice(0, picked.cell.text.length - picked.consumed.length).trim();
      if (rest) parts.push(rest);
    }
    let name = parts
      .join(" ")
      .replace(/\s+/g, " ")
      .replace(/[.·:=\-…\s]+$/g, "")
      .trim();

    const prefix = name.match(/^(\d{1,3})\s*[xX*×]\s*/);
    if (prefix) {
      quantity = Number(prefix[1]);
      name = name.slice(prefix[0].length).trim();
    }

    if (!(/[a-zA-Z]{2}/.test(name) || /[\u3400-\u9fff]{2}/.test(name))) continue;
    if (name.length > 60) continue;
    if (quantity !== null && quantity >= 2) name = `${name} ×${quantity}`;
    if (items.some(item => item.name === name && item.cents === cents)) continue;

    sequence += 1;
    items.push({ id: `scan-${sequence}`, name, cents });
  }

  return {
    items,
    serviceCents,
    sstCents,
    totalCents: printedTotal ?? (items.length ? items.reduce((sum, item) => sum + item.cents, 0) + serviceCents + sstCents : null),
  };
}
