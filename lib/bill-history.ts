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
