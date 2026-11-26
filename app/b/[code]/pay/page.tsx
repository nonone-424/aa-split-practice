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
import "./pay.css";

export default function PayPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = (params?.code ?? "").toString().toUpperCase();
  const [bill, setBill] = useState<Bill | null>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [copied, setCopied] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    const loaded = loadBill(code);
    const current = getCurrentMemberId(code);
    if (loaded && current) {
      setBill(loaded);
      setMemberId(current);
    }
    setReady(true);
  }, [code]);
  useEffect(refresh, [refresh]);
  useResume(refresh);

  const split = useMemo(() => (bill ? computeSplit(bill) : null), [bill]);
  const share = bill && split && memberId ? shareFor(split, memberId) : null;

  async function copy(value: string, label: string) {
    const copied = await copyText(value);
    setCopied(copied ? label : "failed");
    window.setTimeout(() => setCopied(""), 2000);
  }

  function pay() {
    if (!bill || !memberId || busy) return;
    setBusy(true);
    const next = markPaid(bill, memberId, true);
    saveBill(next);
    setBill(next);
    router.push(`/b/${code}/paid`);
  }

  if (!ready) return <main className="pay-screen" />;

  if (!bill || !share) {
    return (
      <main className="pay-screen">
        <BillHeader backHref={`/b/${code}`} backLabel="Back to the table" navigationTitle={`Room ${code}`} title="Pay" description="Join the table and pick your dishes first." />
      </main>
    );
  }

  const payerName = bill.payer.name || "the payer";
  const amount = rm(share.totalCents);

  return (
    <main className="pay-screen">
      <BillHeader
        backHref={`/b/${code}/share`}
        backLabel="Back to your share"
        navigationTitle={`Room ${bill.roomCode}`}
        title={`Pay ${payerName}`}
        description="Amount to transfer"
      />

      <p className="pay-amount">{amount}</p>

      <div className="pay-qr">
        {bill.payer.qrDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={bill.payer.qrDataUrl} alt={`${payerName}’s payment QR`} />
        ) : (
          <p>Ask {payerName} for their payment QR.</p>
        )}
      </div>

      <div className="pay-meta">
        <div>
          <span>{bill.payer.phone || "Phone not shared"}</span>
          <button type="button" onClick={() => copy(bill.payer.phone, "phone")} disabled={!bill.payer.phone}>
            {copied === "phone" ? "Copied" : "Copy phone"}
          </button>
        </div>
        <div>
          <span>{amount}</span>
          <button type="button" onClick={() => copy(`RM ${money(share.totalCents)}`, "amount")}>
            {copied === "amount" ? "Copied" : "Copy amount"}
          </button>
        </div>
      </div>

      <div className="pay-footer">
        <p className="pay-note">Only mark this after you have transferred the money.</p>
        <Button onClick={pay} disabled={busy}>I have paid</Button>
      </div>
    </main>
  );
}
