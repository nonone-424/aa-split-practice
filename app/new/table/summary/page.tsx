"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BillHeader } from "../../../../components/BillHeader";
import { Button } from "../../../../components/Button";
import { SavedBillSheet } from "../../../../components/SavedBillDetails";
import { payerMemberId, computeSplit } from "../../../../lib/bill";
import type { Bill } from "../../../../lib/bill";
import { rm } from "../../../../lib/money";
import { memberUrl, isRoomOwner, loadBill, activeRoomCode } from "../../../../lib/practice-room";
import { inviteLink } from "../../../../lib/shared-room";
import { copyText } from "../../../../lib/clipboard";
import { useResume } from "../../../../lib/use-resume";
import "./summary.css";

export default function BillSummaryPage() {
  const router = useRouter();
  const [bill, setBill] = useState<Bill | null>(null);
  const [ready, setReady] = useState(false);
  const [reshareNotice, setReshareNotice] = useState("");

  async function reshareInvite() {
    const link = inviteLink(activeRoomCode());
    if (!link) return;
    const copied = await copyText(link);
    setReshareNotice(copied ? "Invite link copied — send it to your friends." : "Open the invitation from the history to reshare.");
  }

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
  const transfers=split.shares.filter(s=>s.memberId!==payerMemberId(bill)&&s.totalCents>0);
  const reported=transfers.filter(s=>bill.members.find(m=>m.id===s.memberId)?.paid);
  const awaitingCents=transfers.filter(s=>!bill.members.find(m=>m.id===s.memberId)?.paid).reduce((sum,s)=>sum+s.totalCents,0);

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

      <div className="summary-awaiting">
        <span>Awaiting transfer updates</span>
        <strong>{rm(awaitingCents)}</strong>
        <small>{reported.length} of {transfers.length} reported</small>
      </div>

      <section className="summary-who" aria-label="Who owes what">
        <h2>Who owes what</h2>
        <ul>
          {bill.members.map((member) => {
            const share = split.shares.find(entry => entry.memberId === member.id);
            const role = member.id === payerMemberId(bill) ? "You paid" : (share?.totalCents??0)<=0 ? "No payment required" : member.paid ? "Transfer reported" : "Awaiting transfer";
            const tone = member.id === payerMemberId(bill) || (share?.totalCents??0)<=0 ? "payer" : member.paid ? "paid" : "awaiting";
            return (
              <li key={member.id}>
                <span className={`summary-name summary-status--${tone}`}><span className="summary-status-dot" aria-hidden="true" />{member.name}<small> · {role}</small></span>
                <span className="summary-value">{rm(share?.totalCents ?? 0)}</span>
              </li>
            );
          })}
          {bill.members.length === 0 && <li><span className="summary-name">Nobody has joined yet.</span></li>}
        </ul>
      </section>

      <div className="summary-footer">
        <Button onClick={() => router.replace("/")}>Done · Back to home</Button>
        {bill.settled && <SavedBillSheet bill={bill}/>}
        {isRoomOwner(bill.roomCode) && inviteLink(bill.roomCode) && (
          <>
            <Button variant="secondary" onClick={reshareInvite}>Reshare invite link</Button>
            {reshareNotice && <p className="notice" role="status">{reshareNotice}</p>}
          </>
        )}
      </div>
    </main>
  );
}
