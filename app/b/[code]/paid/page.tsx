"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { BillHeader } from "../../../../components/BillHeader";
import { Button } from "../../../../components/Button";
import { payerMemberId, computeSplit, shareFor } from "../../../../lib/bill";
import type { Bill } from "../../../../lib/bill";
import { money, rm } from "../../../../lib/money";
import { getCurrentMemberId, memberUrl, loadBill, markPaid, saveBill } from "../../../../lib/practice-room";
import { copyText } from "../../../../lib/clipboard";
import { useResume } from "../../../../lib/use-resume";
import { shared, roomRequest } from "../../../../lib/shared-room";
import "./paid.css";

export default function PaidPage() {

  const router = useRouter();
  const code = useSearchParams().get("room") || "K7M4";
  const [bill, setBill] = useState<Bill | null>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(() => {
    const loaded = loadBill(code);
    const current = getCurrentMemberId(code);
    if (loaded && current) {
      setMemberId(current);
      setBill(loaded);
    }
    setReady(true);
  }, [code]);
  useEffect(refresh, [refresh]);
  useResume(refresh);

  const split = useMemo(() => (bill ? computeSplit(bill) : null), [bill]);
  const share = bill && split && memberId ? shareFor(split, memberId) : null;
  const me = bill && memberId ? bill.members.find(member => member.id === memberId) ?? null : null;

  async function shareSummary() {
    if (!bill || !share || !me) return;
    const text = `${me.name} → ${bill.payer.name}: ${rm(share.totalCents)} marked as paid. Room ${bill.roomCode}.`;
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        setCopied(await copyText(text));
        window.setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      setCopied(false);
    }
  }

  async function undo() {
    if (!bill || !memberId) return;
    const latest = loadBill(code);
    if (!latest) return;
    if (shared(code)) {
      try { await roomRequest(code,"paid",{paid:false}); router.push(memberUrl(code,"/pay")); }
      catch { window.alert("Payment status could not be saved."); }
      return;
    }
    const next = markPaid(latest, memberId, false);
    saveBill(next);
    setBill(next);
    router.push(memberUrl(code, "/pay"));
  }

  if (!ready) return <main className="paid-screen" />;

  if (!bill?.settled || !share || !me?.paid || me.id === payerMemberId(bill)) {
    return (
      <main className="paid-screen">
        <BillHeader backHref={memberUrl(code)} backLabel="Back to the table" navigationTitle={`Room ${code}`} title="No payment recorded" description="Return to your share to check the bill." />
      </main>
    );
  }

  const payerName = bill.payer.name || "the payer";

  return (
    <main className="paid-screen">
      <BillHeader
        backHref={memberUrl(code, "/share")}
        backLabel="Back to your share"
        navigationTitle={`Room ${bill.roomCode}`}
        title="Transfer reported"
        description=""
      />

      <section className="paid-card" aria-label="Payment marked">
        <span className="paid-stamp">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg>
          PAID
        </span>
        <p className="paid-route">{me.name} → {payerName}</p>
        <p className="paid-amount">{rm(share.totalCents)}</p>
      </section>

      <p className="paid-note">{me.needsReview ? `${payerName} flagged this transfer for review. Check your transfer receipt and contact them.` : `Your transfer update has been shared with ${payerName}. You can return home.`}</p>

      <div className="paid-footer">
        <Button onClick={() => router.replace("/")}>Done · Back to home</Button>
        <Button variant="secondary" onClick={() => router.push(`/history/record?room=${bill.roomCode}`)}>View saved bill</Button>
        <Button variant="text" onClick={() => router.push(memberUrl(code, "/share"))}>View my breakdown</Button>
        <Button variant="secondary" onClick={shareSummary}>{copied ? "Summary copied" : "Share summary"}</Button>
        <button type="button" className="paid-undo" onClick={undo}>Not paid yet? Go back</button>
      </div>
    </main>
  );
}
