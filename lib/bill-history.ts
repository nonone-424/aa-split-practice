import type { Bill } from "./bill";
import { payerMemberId, computeSplit } from "./bill";
import { getCurrentMemberId, isRoomOwner, loadBill, memberUrl } from "./practice-room";

export function listSavedBills(): Bill[] {
  const bills: Bill[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith("tablesplit.bill-")) continue;
    const bill = loadBill(key.slice("tablesplit.bill-".length));
    if (bill) bills.push(bill);
  }
  return bills.sort((a,b) => b.createdAt - a.createdAt);
}

export const listSettledBills = () => listSavedBills().filter(bill => bill.settled);

export function paymentComplete(bill: Bill) {
  const payer = payerMemberId(bill);
  const shares = computeSplit(bill).shares;
  return bill.members.every(member => member.id === payer || (shares.find(s=>s.memberId===member.id)?.totalCents ?? 0) <= 0 || member.paid);
}

export function billTitle(bill: Bill) {
  return bill.title || bill.payer.name + "’s table";
}

export function canContinueBill(bill: Bill) {
  if (!bill.payer.name) return false;
  if (isRoomOwner(bill.roomCode)) return !bill.settled || !paymentComplete(bill);
  const member = bill.members.find(m => m.id === getCurrentMemberId(bill.roomCode));
  return Boolean(member && (!bill.settled || (!member.paid && (computeSplit(bill).shares.find(s=>s.memberId===member.id)?.totalCents ?? 0)>0)));
}

export function continuationHref(bill: Bill) {
  return isRoomOwner(bill.roomCode)
    ? `/new/table${bill.settled ? "/summary" : ""}?room=${bill.roomCode}`
    : memberUrl(bill.roomCode,bill.settled || bill.mode === "equal" ? "/share" : "/dishes");
}

/**
 * One search box for the history: table name, payer, room code, dish names and
 * a date written in the forms people actually type (2026-11-30, 30/11/2026,
 * 30 Nov, Nov 30, 11/2026 …).
 */
export function billMatchesQuery(bill: Bill, rawQuery: string): boolean {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return true;

  const created = new Date(bill.createdAt);
  const day = created.getDate();
  const month = created.getMonth() + 1;
  const year = created.getFullYear();
  const pad = (value: number) => String(value).padStart(2, "0");
  const shortMonth = created.toLocaleDateString("en-GB", { month: "short" }).toLowerCase();
  const longMonth = created.toLocaleDateString("en-GB", { month: "long" }).toLowerCase();

  const dateForms = [
    `${year}-${pad(month)}-${pad(day)}`,
    `${pad(day)}/${pad(month)}/${year}`,
    `${pad(day)}-${pad(month)}-${year}`,
    `${pad(month)}/${pad(day)}/${year}`,
    `${day} ${shortMonth} ${year}`,
    `${shortMonth} ${day} ${year}`,
    `${day} ${longMonth} ${year}`,
    `${longMonth} ${day}`,
    `${day} ${shortMonth}`,
    `${shortMonth} ${day}`,
    `${pad(day)}/${pad(month)}`,
    `${pad(day)}-${pad(month)}`,
    `${pad(month)}/${year}`,
    `${year}/${pad(month)}/${pad(day)}`,
  ];

  const haystack = [
    billTitle(bill),
    bill.payer.name,
    bill.title,
    bill.roomCode,
    ...bill.items.map(item => item.name),
    ...dateForms,
  ]
    .join(" ")
    .toLowerCase();

  return haystack.includes(query);
}
