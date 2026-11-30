import type { Bill } from "./bill";

export const HOME_CONTINUE_WINDOW_MS = 5 * 60 * 1000;
const activityKey = (code: string) => `tablesplit.activity-${code}`;

// Only local user activity extends the shortcut, never background room polling.
export function rememberRoomActivity(code: string, now = Date.now()) {
  try { localStorage.setItem(activityKey(code), String(now)); } catch {}
}

export function isRecentBill(bill: Pick<Bill, "roomCode" | "createdAt">, now = Date.now()) {
  let last = bill.createdAt;
  try {
    const saved = Number(localStorage.getItem(activityKey(bill.roomCode)));
    if (Number.isFinite(saved) && saved > last) last = saved;
  } catch {}
  const age = now - last;
  return age >= 0 && age < HOME_CONTINUE_WINDOW_MS;
}
