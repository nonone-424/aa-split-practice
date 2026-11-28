import type { Bill } from "./bill";
import { payerMemberId } from "./bill";
import { loadBill } from "./practice-room";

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
  return bill.members.every(member => member.id === payer || member.paid);
}

export function billTitle(bill: Bill) {
  return bill.title || bill.payer.name + "’s table";
}
