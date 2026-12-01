"use client";

import { useId, useRef, useState } from "react";
import { computeSplit, distributeRemainder, payerMemberId, type Bill } from "../lib/bill";
import { billTitle, paymentComplete } from "../lib/bill-history";
import { feeRate, rm } from "../lib/money";
import { copyText } from "../lib/clipboard";
import { Button } from "./Button";
import "../app/new/table/summary/summary.css";
import "../app/history/history.css";

export function SavedBillDetails({ bill, memberId }: { bill: Bill; memberId?: string }) {
  const split = computeSplit(bill);
  const dishesCents = bill.items.reduce((sum, item) => sum + item.cents, 0);
  const rateFor = (label: string) => label === "Service charge"
    ? feeRate(bill.serviceCents, dishesCents)
    : label === "SST" ? feeRate(bill.sstCents, dishesCents + bill.serviceCents) : "";
  const own = split.shares.find(share=>share.memberId===memberId);
  return <>
    <div className="summary-total"><span>Table total</span><strong>{rm(bill.receiptTotalCents)}</strong></div>
    <p className="summary-note">{paymentComplete(bill) ? "All transfer updates received" : "Awaiting transfers"} · Paid upfront by {bill.payer.name}</p>
    <section className="summary-who"><h2>Everyone’s share</h2><ul>
      {bill.members.map(member => <li key={member.id}><span>{member.name}<small className="history-meta">
        {member.id === payerMemberId(bill) ? "Paid upfront" : (split.shares.find(s=>s.memberId===member.id)?.totalCents??0)<=0 ? "No payment required" : member.paid ? "Transfer reported" : "Payment pending"}{member.transferredAt ? ` · ${new Date(member.transferredAt).toLocaleString()}` : ""}
      </small></span><strong>{rm(split.shares.find(s => s.memberId === member.id)?.totalCents ?? 0)}</strong></li>)}
    </ul></section>
    {own && bill.mode === "dishes" && <section className="summary-who"><h2>Your breakdown</h2><ul>
      {bill.items.map((item,index)=>{
        const claimers=bill.members.filter(m=>m.claims.includes(item.id));
        const position=claimers.findIndex(m=>m.id===memberId);
        if(position<0)return null;
        return <li key={item.id}><span>{item.name}{claimers.length>1&&<small className="history-meta">1/{claimers.length} share</small>}</span><strong>{rm(distributeRemainder(item.cents,claimers.map(()=>1),index)[position])}</strong></li>;
      })}
      {([["Service charge",own.serviceCents],["SST",own.sstCents],["Rounding",own.roundingCents],["Receipt difference",own.adjustmentCents]] as const).filter(([,amount])=>amount!==0).map(([label,amount])=><li key={label}><span>{label}</span><strong>{rm(amount)}</strong></li>)}
      <li><strong>Your total</strong><strong>{rm(own.totalCents)}</strong></li>
    </ul></section>}
    <section className="summary-who"><h2>{bill.mode === "equal" ? "Bill breakdown" : "Dishes and prices"}</h2><ul>
      {bill.items.map(item => <li key={item.id}><span>{item.name}<small className="history-meta">{bill.mode === "equal" ? "Split equally" :
        bill.members.filter(m => m.claims.includes(item.id)).map(m => m.name).join(", ")}</small></span><strong>{rm(item.cents)}</strong></li>)}
      {([["Service charge",bill.serviceCents],["SST",bill.sstCents],["Rounding",bill.roundingCents],
        ["Receipt difference",split.shares.reduce((sum,s) => sum+s.adjustmentCents,0)]] as const).filter(([,amount]) => amount !== 0).map(([label,amount]) =>
        <li key={label}><span>{label}{rateFor(label) && <small className="history-meta"> {rateFor(label)}</small>}</span><strong>{rm(amount)}</strong></li>)}
    </ul></section>
  </>;
}

export function ShareBillBreakdown({ bill }: { bill: Bill }) {
  const [copied,setCopied] = useState(false);
  const split = computeSplit(bill);
  async function share() {
    const text = [billTitle(bill), `Total ${rm(bill.receiptTotalCents)}`, ...bill.items.map(i=>`${i.name}: ${rm(i.cents)}`), ...split.shares.map(s=>`${bill.members.find(m=>m.id===s.memberId)?.name}: ${rm(s.totalCents)}`)].join("\n");
    try { if(navigator.share) await navigator.share({text}); else setCopied(await copyText(text)); }
    catch { setCopied(false); }
  }
  return <Button variant="secondary" onClick={share}>{copied ? "Copied" : "Share bill breakdown"}</Button>;
}

export function SavedBillSheet({ bill, memberId }: { bill: Bill; memberId?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  return <>
    <Button variant="secondary" aria-haspopup="dialog" onClick={()=>dialog.current?.showModal()}>View saved bill</Button>
    <dialog ref={dialog} className="saved-bill-sheet" aria-labelledby={titleId} onClick={e=>{if(e.target===e.currentTarget) dialog.current?.close();}}>
      <div className="saved-bill-sheet-layout">
        <header className="saved-bill-sheet-header">
          <button className="join-panel-close" type="button" aria-label="Close saved bill" onClick={()=>dialog.current?.close()}>‹</button>
          <div><h2 id={titleId}>Saved bill</h2><p>{billTitle(bill)} · Room {bill.roomCode}</p></div>
        </header>
        <div className="saved-bill-sheet-body"><SavedBillDetails bill={bill} memberId={memberId}/><div className="saved-bill-share"><ShareBillBreakdown bill={bill}/></div></div>
      </div>
    </dialog>
  </>;
}
