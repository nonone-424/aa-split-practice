"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BillHeader } from "../../../components/BillHeader";
import { computeSplit, payerMemberId, type Bill } from "../../../lib/bill";
import { billTitle, paymentComplete } from "../../../lib/bill-history";
import { loadBill } from "../../../lib/practice-room";
import { useResume } from "../../../lib/use-resume";
import { rm } from "../../../lib/money";
import "../../new/table/summary/summary.css";
import "../history.css";

export default function BillRecord() {
  const [bill,setBill] = useState<Bill | null | undefined>(undefined);
  const refresh = useCallback(() => {
    const room = new URLSearchParams(location.search).get("room");
    const saved = room ? loadBill(room) : null;
    setBill(saved?.settled ? saved : null);
  }, []);
  useEffect(refresh,[refresh]);
  useResume(refresh);
  const split = bill && computeSplit(bill);
  return <main className="summary-screen">
    <BillHeader backHref="/history" backLabel="Back to bill history" title={bill ? billTitle(bill) : "Bill record"}
      description={bill ? new Date(bill.createdAt).toLocaleDateString() + " · Room " + bill.roomCode : ""} />
    {bill === null && <p>No saved record for this bill on this device.</p>}
    {bill && split && <>
      <div className="summary-total"><span>Table total</span><strong>{rm(bill.receiptTotalCents)}</strong></div>
      <p className="summary-note">{paymentComplete(bill) ? "All shares marked paid" : "Awaiting payments"} · Paid upfront by {bill.payer.name}</p>
      <section className="summary-who"><h2>Everyone’s share</h2><ul>
        {bill.members.map(member => <li key={member.id}><span>{member.name}<small className="history-meta">
          {member.id === payerMemberId(bill) ? "Paid upfront" : member.paid ? "Marked paid" : "Payment pending"}
        </small></span><strong>{rm(split.shares.find(s => s.memberId === member.id)?.totalCents ?? 0)}</strong></li>)}
      </ul></section>
      <section className="summary-who"><h2>{bill.mode === "equal" ? "Bill breakdown" : "Dishes and prices"}</h2><ul>
        {bill.items.map(item => <li key={item.id}><span>{item.name}<small className="history-meta">{bill.mode === "equal" ? "Split equally" :
          bill.members.filter(m => m.claims.includes(item.id)).map(m => m.name).join(", ")}</small></span><strong>{rm(item.cents)}</strong></li>)}
        {([["Service charge",bill.serviceCents],["SST",bill.sstCents],["Rounding",bill.roundingCents],
          ["Receipt difference",split.shares.reduce((sum,s) => sum+s.adjustmentCents,0)]] as const).filter(([,amount]) => amount !== 0).map(([label,amount]) =>
          <li key={label}><span>{label}</span><strong>{rm(amount)}</strong></li>)}
      </ul></section>
    </>}
    <div className="summary-footer"><Link href="/" replace className="button button--primary">Back to home</Link></div>
  </main>;
}
