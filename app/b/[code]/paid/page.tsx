"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { BillHeader } from "../../../../components/BillHeader";
import { Button } from "../../../../components/Button";
import { computeSplit, shareFor } from "../../../../lib/bill";
import type { Bill } from "../../../../lib/bill";
import { money, rm } from "../../../../lib/money";
import { getCurrentMemberId, loadBill, markPaid, saveBill } from "../../../../lib/practice-room";
import { copyText } from "../../../../lib/clipboard";
import { useResume } from "../../../../lib/use-resume";
import "./paid.css";

export default function PaidPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = (params?.code ?? "").toString().toUpperCase();
  const [bill, setBill] = useState<Bill | null>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(() => {
    const loaded = loadBill(code);
    const current = getCurrentMemberId(code);
    if (loaded && current) {
      setMemberId(current);
      if (!loaded.members.find(member => member.id === current)?.paid) {
        const next = markPaid(loaded, current, true);
        saveBill(next);
        setBill(next);
      } else {
        setBill(loaded);
      }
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

  function undo() {
    if (!bill || !memberId) return;
    const next = markPaid(bill, memberId, false);
    saveBill(next);
    setBill(next);
    router.push(`/b/${code}/pay`);
  }

  if (!ready) return <main className="paid-screen" />;

  if (!bill || !share || !me) {
    return (
      <main className="paid-screen">
        <BillHeader backHref={`/b/${code}`} backLabel="Back to the table" navigationTitle={`Room ${code}`} title="Marked as paid" description="Join the table and pick your dishes first." />
      </main>
    );
  }

  const payerName = bill.payer.name || "the payer";

  return (
    <main className="paid-screen">
      <BillHeader
        backHref={`/b/${code}/share`}
        backLabel="Back to your share"
        navigationTitle={`Room ${bill.roomCode}`}
        title="Marked as paid"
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

      <p className="paid-note">You marked your share as paid. {payerName} still has to confirm the transfer in their account.</p>

      <div className="paid-footer">
        <Button onClick={() => router.push("/new/table/summary")}>View bill summary</Button>
        <Button variant="secondary" onClick={shareSummary}>{copied ? "Summary copied" : "Share summary"}</Button>
        <button type="button" className="paid-undo" onClick={undo}>Not paid yet? Go back</button>
      </div>
    </main>
  );
}
