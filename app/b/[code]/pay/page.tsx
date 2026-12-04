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
import { canReadReceipts,saveNativeImage } from "../../../../lib/receipt-ocr";
import { useResume } from "../../../../lib/use-resume";
import { shared, roomRequest } from "../../../../lib/shared-room";
import "./pay.css";

export default function PayPage() {

  const router = useRouter();
  const code = useSearchParams().get("room") || "K7M4";
  const [bill, setBill] = useState<Bill | null>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [copied, setCopied] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note,setNote] = useState("");
  const [qrNotice,setQrNotice] = useState("");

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

  async function pay() {
    if (!bill || !memberId || busy) return;
    setBusy(true);
    const latest = loadBill(code);
    if (!latest?.settled || latest.payer.memberId === memberId) { setBusy(false); refresh(); return; }
    if (shared(code)) {
      try { await roomRequest(code,"paid",{paid:true,note}); router.push(memberUrl(code,"/paid")); }
      catch { setBusy(false); window.alert("Payment status could not be saved."); }
      return;
    }
    const next = markPaid(latest, memberId, true,note);
    saveBill(next);
    setBill(next);
    router.push(memberUrl(code, "/paid"));
  }

  if (!ready) return <main className="pay-screen" />;

  if (!bill || !share) {
    return (
      <main className="pay-screen">
        <BillHeader backHref={memberUrl(code)} backLabel="Back to the table" navigationTitle={`Room ${code}`} title="Pay" description="Join the table and pick your dishes first." />
      </main>
    );
  }

  if (!bill.settled || memberId === payerMemberId(bill)) return <main className="pay-screen"><BillHeader backHref={memberUrl(code, "/share")} backLabel="Back to your share" title="No transfer due" description="See your share for the current status." /></main>;
  if (share.totalCents<=0 || bill.members.find(m=>m.id===memberId)?.paid) return <main className="pay-screen"><BillHeader backHref="/" backLabel="Back to home" title={share.totalCents<=0?"No payment required":"Transfer already reported"} description="See your saved bill." /><Button onClick={()=>router.replace(memberUrl(code,share.totalCents<=0?"/share":"/paid"))}>View payment details</Button></main>;

  const payerName = bill.payer.name || "the payer";
  const amount = rm(share.totalCents);

  return (
    <main className="pay-screen">
      <BillHeader
        backHref={memberUrl(code, "/share")}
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
      {bill.payer.qrDataUrl && (canReadReceipts() ? <Button variant="secondary" onClick={async()=>{try{await saveNativeImage(bill.payer.qrDataUrl);setQrNotice("QR saved to Photos.");}catch{setQrNotice("Could not save QR. Check Photos permission.");}}}>Save payment QR</Button> : <a className="button button--secondary" download="payment-qr.png" href={bill.payer.qrDataUrl}>Save payment QR</a>)}
      {qrNotice&&<p role="status">{qrNotice}</p>}

      <div className="pay-meta">
        <div>
          <span>{bill.payer.phone || "Phone not shared"}</span>
          <button type="button" onClick={() => copy(bill.payer.phone, "phone")} disabled={!bill.payer.phone}>
            {copied === "phone" ? "Copied" : "Copy phone"}
          </button>
        </div>
        <div>
          <span>{amount}</span>
          <button type="button" onClick={() => copy(money(share.totalCents), "amount")}>
            {copied === "amount" ? "Copied" : "Copy amount"}
          </button>
        </div>
      </div>

      <div className="pay-footer">
        <label className="manual-field">Transfer note (optional)<input value={note} maxLength={200} onChange={e=>setNote(e.target.value)} className="join-link-input" /></label>
        <p className="pay-note">Only mark this after you have transferred the money.</p>
        <Button onClick={pay} disabled={busy}>I’ve transferred</Button>
      </div>
    </main>
  );
}
