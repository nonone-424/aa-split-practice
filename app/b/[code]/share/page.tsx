"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { BillHeader } from "../../../../components/BillHeader";
import { Button } from "../../../../components/Button";
import { SavedBillSheet } from "../../../../components/SavedBillDetails";
import { payerMemberId, computeSplit, distributeRemainder, shareFor } from "../../../../lib/bill";
import type { Bill } from "../../../../lib/bill";
import { money, rm } from "../../../../lib/money";
import { getCurrentMemberId, memberUrl, loadBill, membersClaiming, clearCurrentMemberId, saveBill, isRoomOwner, safeRoomCode,
} from "../../../../lib/practice-room";
import { shared,roomRequest } from "../../../../lib/shared-room";
import { useResume } from "../../../../lib/use-resume";
import "./share.css";

export default function SharePage() {

  const router = useRouter();
  const code = safeRoomCode(useSearchParams().get("room") || "K7M4");
  const [bill, setBill] = useState<Bill | null>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(true);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(() => {
    const loaded = loadBill(code);
    const current = getCurrentMemberId(code);
    if (loaded && current) {
      setBill(loaded);
      setMemberId(current);
    } else {setBill(null);setMemberId(null);}
    setReady(true);
  }, [code]);
  useEffect(refresh, [refresh]);
  useResume(refresh);

  const me = bill && memberId ? bill.members.find(member => member.id === memberId) ?? null : null;
  const split = useMemo(() => (bill ? computeSplit(bill) : null), [bill]);
  const share = bill && split && memberId ? shareFor(split, memberId) : null;
  const paidGuest = Boolean(bill?.settled && me?.paid && me.id !== payerMemberId(bill));
  useEffect(() => { if (paidGuest) router.replace(memberUrl(code,"/paid")); }, [paidGuest, code, router]);

  const lines = useMemo(() => {
    if (!bill || !me) return [];
    return bill.items
      .filter(item => me.claims.includes(item.id))
      .map(item => {
        const claimers = membersClaiming(bill, item.id);
        const parts = distributeRemainder(item.cents, claimers.map(() => 1), bill.items.indexOf(item));
        const index = claimers.findIndex(member => member.id === me.id);
        return {
          id: item.id,
          name: item.name,
          cents: parts[index] ?? 0,
          ways: claimers.length,
          price: item.cents,
        };
      });
  }, [bill, me]);

  if (!ready || paidGuest) return <main className="share-screen" />;

  if (!bill || !me || !share) {
    return (
      <main className="share-screen">
        <BillHeader backHref={memberUrl(code)} backLabel="Back to the table" navigationTitle={`Room ${code}`} title="Your share" description="Join the table and pick your dishes first." />
        <div className="share-empty"><Button onClick={() => router.push(memberUrl(code))}>Join the table</Button></div>
      </main>
    );
  }

  const payerName = bill.payer.name || "the payer";
  const payer = me.id === payerMemberId(bill);
  const equal = bill.mode === "equal";

  return (
    <main className="share-screen">
      <BillHeader
        backHref={payer && bill.settled ? `/new/table/summary?room=${code}` : payer && equal ? `/new/invite?room=${code}` : memberUrl(code, equal || bill.settled ? "" : "/dishes")}
        backLabel={payer && bill.settled ? "Back to bill summary" : payer && equal ? "Back to the invitation" : equal || bill.settled ? "Back to the table" : "Back to your dishes"}
        navigationTitle={`Room ${bill.roomCode}`}
        title="Your share"
        description=""
      />

      <section className={`share-banner ${me.paid ? "share-banner--paid" : ""}`} aria-label="Amount due">
        <p className="share-banner-label">{!bill.settled ? "Estimated share" : payer ? "Your own share" : share.totalCents<=0 ? "No payment required" : `You owe ${payerName}`}</p>
        <p key={share.totalCents} className="share-banner-amount motion-amount">{rm(share.totalCents)}</p>
      </section>

      {equal ? (
        <section className="share-lines" aria-label="How your share is calculated">
          <ul>
            <li>
              <span>{bill.title} <em>· split {bill.members.length} ways</em></span>
              <span className="share-value">{money(share.totalCents)}</span>
            </li>
          </ul>
        </section>
      ) : (
        <>
      <button type="button" className="share-toggle" onClick={() => setExpanded(value => !value)} aria-expanded={expanded}>
        <span>Your breakdown</span>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={expanded ? "share-chevron share-chevron--open" : "share-chevron"} aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>

      {expanded ? (
        <section className="share-lines" aria-label="How your share is calculated">
          <ul>
            {lines.map(line => (
              <li key={line.id}>
                <span>{line.name}{line.ways > 1 ? <em> · 1/{line.ways} share</em> : null}</span>
                <span className="share-value">{money(line.cents)}</span>
              </li>
            ))}
            {share.adjustmentCents !== 0 && <li><span>Receipt difference</span><span className="share-value">{money(share.adjustmentCents)}</span></li>}
            {share.serviceCents > 0 && <li><span>Service charge</span><span className="share-value">{money(share.serviceCents)}</span></li>}
            {share.sstCents > 0 && <li><span>SST</span><span className="share-value">{money(share.sstCents)}</span></li>}
          </ul>
        </section>
      ) : (
        <section className="share-collapsed" aria-label="Items and fees">
          <span>Items and fees</span>
          <span className="share-value">{rm(share.totalCents)}</span>
        </section>
      )}
        </>
      )}

      {!payer && <div className="share-footer">
        {
          !bill.settled ? <><p role="status">Waiting for {payerName} to settle the bill.</p>{!isRoomOwner(code)&&<Button variant="text" onClick={async()=>{if(!window.confirm("Leave this table?"))return;try{if(shared(code))await roomRequest(code,"leave",{});else saveBill({...bill,members:bill.members.filter(m=>m.id!==me.id)});clearCurrentMemberId(code);router.replace("/");}catch{window.alert("Could not leave table.");}}}>Leave table</Button>}</> : share.totalCents<=0 ? <><Button onClick={()=>router.replace("/")}>Done · Back to home</Button><SavedBillSheet bill={bill}/></> : (
          <Button onClick={() => router.push(memberUrl(code, "/pay"))}>Pay {payerName} {rm(share.totalCents)}</Button>
        )}
      </div>}
    </main>
  );
}
