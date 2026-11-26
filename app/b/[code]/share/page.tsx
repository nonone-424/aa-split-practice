"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { BillHeader } from "../../../../components/BillHeader";
import { Button } from "../../../../components/Button";
import { computeSplit, distributeRemainder, shareFor } from "../../../../lib/bill";
import type { Bill } from "../../../../lib/bill";
import { money, rm } from "../../../../lib/money";
import {
  getCurrentMemberId, loadBill, markPaid, membersClaiming, saveBill,
} from "../../../../lib/practice-room";
import "./share.css";

export default function SharePage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = (params?.code ?? "").toString().toUpperCase();
  const [bill, setBill] = useState<Bill | null>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const loaded = loadBill(code);
    const current = getCurrentMemberId(code);
    if (!loaded || !current) return;
    setBill(loaded);
    setMemberId(current);
  }, [code]);

  const me = bill && memberId ? bill.members.find(member => member.id === memberId) ?? null : null;
  const split = useMemo(() => (bill ? computeSplit(bill) : null), [bill]);
  const share = bill && split && memberId ? shareFor(split, memberId) : null;

  const lines = useMemo(() => {
    if (!bill || !me) return [];
    return bill.items
      .filter(item => me.claims.includes(item.id))
      .map(item => {
        const claimers = membersClaiming(bill, item.id);
        const parts = distributeRemainder(item.cents, claimers.map(() => 1));
        const index = claimers.findIndex(member => member.id === me.id);
        return {
          id: item.id,
          name: item.name,
          cents: parts[index] ?? 0,
          full: claimers.length === 1,
          ways: claimers.length,
          price: item.cents,
        };
      });
  }, [bill, me]);

  function togglePaid() {
    if (!bill || !memberId || !me) return;
    const next = markPaid(bill, memberId, !me.paid);
    saveBill(next);
    setBill({ ...next });
  }

  async function copyAmount() {
    if (!share) return;
    const text = `RM ${money(share.totalCents)}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  if (!bill || !me || !share || !split) {
    return (
      <main className="share-screen">
        <BillHeader backHref={`/b/${code}`} backLabel="Back to the table" navigationTitle={`Room ${code}`} title="Your share" description="Join the table and pick your dishes first." />
        <div className="share-empty"><Button onClick={() => router.push(`/b/${code}`)}>Join the table</Button></div>
      </main>
    );
  }

  const payerName = bill.payer.name || "the payer";

  return (
    <main className="share-screen">
      <BillHeader
        backHref={`/b/${code}/dishes`}
        backLabel="Back to your dishes"
        navigationTitle={`Room ${code}`}
        title="Your share"
        description={`Transfer to ${payerName} when you are ready.`}
      />

      <section className="share-hero" aria-label="Amount due">
        <p className="share-hero-label">You owe</p>
        <p className="share-hero-amount">{rm(share.totalCents)}</p>
        <p className="share-hero-sub">{lines.length} {lines.length === 1 ? "dish" : "dishes"} · service charge and SST included</p>
      </section>

      <section className="share-breakdown" aria-label="How your share is calculated">
        <h2>How it adds up</h2>
        <ul>
          {lines.map(line => (
            <li key={line.id}>
              <span className="share-line-name">
                {line.name}
                <span className="share-line-meta">
                  {line.full ? "You had this" : `${1}/${line.ways} of ${money(line.price)}`}
                </span>
              </span>
              <span className="share-line-value">{money(line.cents)}</span>
            </li>
          ))}
          <li className="share-line-sub">
            <span>Your dishes</span>
            <span className="share-line-value">{money(share.subtotalCents)}</span>
          </li>
          <li>
            <span>Service charge</span>
            <span className="share-line-value">{money(share.serviceCents)}</span>
          </li>
          <li>
            <span>SST</span>
            <span className="share-line-value">{money(share.sstCents)}</span>
          </li>
        </ul>
      </section>

      <section className="share-pay" aria-label="Pay the payer">
        <h2>Pay {payerName}</h2>
        {bill.payer.qrDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="share-qr" src={bill.payer.qrDataUrl} alt={`${payerName}’s payment QR`} />
        ) : (
          <p className="share-qr-empty">Ask {payerName} for their payment QR.</p>
        )}
        {bill.payer.phone && <p className="share-phone">{bill.payer.phone}</p>}
        <Button variant="secondary" onClick={copyAmount}>{copied ? "Amount copied" : `Copy RM ${money(share.totalCents)}`}</Button>
      </section>

      <div className="share-footer">
        <Button variant={me.paid ? "secondary" : "primary"} onClick={togglePaid}>
          {me.paid ? "You marked this as paid" : "I’ve marked it as paid"}
        </Button>
        {me.paid && (
          <p className="share-paid-note" role="status">
            {payerName} can see this in the table view. Money is only confirmed once it reaches their account.
          </p>
        )}
        <Link className="share-table-link" href={`/new/table`}>View the whole table</Link>
      </div>
    </main>
  );
}
