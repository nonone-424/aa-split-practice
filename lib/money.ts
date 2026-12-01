export function money(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(Math.round(cents));
  return `${sign}${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, "0")}`;
}

export function rm(cents: number): string {
  return `RM ${money(cents)}`;
}

export function parseAmount(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, fraction = ""] = trimmed.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2,"0"));
  return Number.isSafeInteger(cents) && cents <= 100000000 ? cents : null;
}

/**
 * The rate printed next to a fee, so diners can check "10% service, 6% SST".
 * Returns an empty string when there is no sensible base to divide by.
 */
export function feeRate(cents: number, baseCents: number): string {
  if (!Number.isFinite(cents) || !Number.isFinite(baseCents) || cents <= 0 || baseCents <= 0) return "";
  const percent = Math.round((cents / baseCents) * 1000) / 10;
  return `${Number.isInteger(percent) ? percent : percent.toFixed(1)}%`;
}
