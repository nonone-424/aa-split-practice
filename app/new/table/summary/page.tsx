"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BillHeader } from "../../../../components/BillHeader";
import { Button } from "../../../../components/Button";
import { SavedBillSheet } from "../../../../components/SavedBillDetails";
import { payerMemberId, computeSplit } from "../../../../lib/bill";
import type { Bill } from "../../../../lib/bill";
import { paymentComplete } from "../../../../lib/bill-history";
import { rm } from "../../../../lib/money";
import { memberUrl, isRoomOwner, loadBill, activeRoomCode } from "../../../../lib/practice-room";
import { useResume } from "../../../../lib/use-resume";
import "./summary.css";

export default function BillSummaryPage() {
  const router = useRouter();
  const [bill, setBill] = useState<Bill | null>(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(() => {
    const loaded = loadBill(activeRoomCode());
    setBill(loaded);
    setReady(true);
    if (loaded && !isRoomOwner(activeRoomCode())) {
      router.replace(memberUrl(loaded.roomCode, "/share"));
    }
  }, [router]);
  useEffect(refresh, [refresh]);
  useResume(refresh);

  const split = useMemo(() => (bill ? computeSplit(bill) : null), [bill]);

  if (!ready) return <main className="summary-screen" />;

  if (!bill || !split) {
    return (
      <main className="summary-screen">
        <BillHeader backHref="/" backLabel="Back to home" title="Bill summary" description="No bill has been started yet." />
        <div className="summary-empty"><Button onClick={() => router.push("/")}>Start a bill</Button></div>
      </main>
    );
  }

  const payerName = bill.payer.name || "You";
  const equal = bill.mode === "equal";
  const own = split.shares.find(s=>s.memberId===payerMemberId(bill))?.totalCents ?? 0;
  const transfers=split.shares.filter(s=>s.memberId!==payerMemberId(bill)&&s.totalCents>0);
  const reported=transfers.filter(s=>bill.members.find(m=>m.id===s.memberId)?.paid);

  return (
    <main className="summary-screen">
      <BillHeader
        backHref="/"
        backLabel="Back to home"
        navigationTitle={`Room ${bill.roomCode}`}
        title="Bill summary"
        description={equal ? `${bill.title} · Equal split` : "You paid for this table."}
      />

      <div className="summary-total">
        <span>Table total</span>
        <strong>{rm(bill.receiptTotalCents)}</strong>
      </div>

      <div className="summary-total"><span>Awaiting transfer updates</span><strong>{rm(split.shares.reduce((sum, share) =>
        share.memberId === payerMemberId(bill) || bill.members.find(member => member.id === share.memberId)?.paid ? sum : sum + share.totalCents, 0))}</strong></div>
      <div className="summary-note">Your share <strong>{rm(own)}</strong> · Transfers reported <strong>{rm(reported.reduce((sum,s)=>sum+s.totalCents,0))}</strong></div>

      <p className="summary-note" role="status">{reported.length} of {transfers.length} transfers reported. {paymentComplete(bill) && "All transfer updates received."}</p>
      <section className="summary-who" aria-label="Who owes what">
        <h2>Who owes what</h2>
        <ul>
          {bill.members.map((member) => {
            const share = split.shares.find(entry => entry.memberId === member.id);
            const role = member.id === payerMemberId(bill) ? "You paid" : (share?.totalCents??0)<=0 ? "No payment required" : member.paid ? "Transfer reported" : "Awaiting transfer";
            return (
              <li key={member.id}>
                <span className="summary-name">{member.name}<small> · {role}</small>{member.transferNote&&<small className="history-meta">{member.transferNote}</small>}{member.transferredAt&&<small className="history-meta">{new Date(member.transferredAt).toLocaleString()}</small>}</span>
                <span className="summary-value">{rm(share?.totalCents ?? 0)}</span>
              </li>
            );
          })}
          {bill.members.length === 0 && <li><span className="summary-name">Nobody has joined yet.</span></li>}
        </ul>
      </section>

      <p className="summary-note">
        {equal
          ? `The bill is split equally between ${bill.members.length} ${bill.members.length === 1 ? "member" : "members"}.`
          : "Each person pays for their own dishes plus a share of the service charge and SST."}
      </p>

      <div className="summary-footer">
        <Button onClick={() => router.replace("/")}>Done · Back to home</Button>
        {bill.settled && <SavedBillSheet bill={bill}/>}
        <Button variant="secondary" onClick={() => router.push(`/new/table?room=${bill.roomCode}`)}>View room</Button>
      </div>
    </main>
  );
}
