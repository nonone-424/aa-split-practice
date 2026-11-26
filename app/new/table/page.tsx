"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BillHeader } from "../../../components/BillHeader";
import { Button } from "../../../components/Button";
import { computeSplit } from "../../../lib/bill";
import type { Bill } from "../../../lib/bill";
import { money, rm } from "../../../lib/money";
import {
  loadBill, membersClaiming, PRACTICE_ROOM_CODE, saveBill,
} from "../../../lib/practice-room";
import "./table.css";

export default function TablePage() {
  const router = useRouter();
  const [bill, setBill] = useState<Bill | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setBill(loadBill(PRACTICE_ROOM_CODE));
    setLoaded(true);
  }, []);

  const split = useMemo(() => (bill ? computeSplit(bill) : null), [bill]);
  const unclaimed = split?.unclaimedItemIds ?? [];
  const claimedCount = bill ? bill.items.filter(item => membersClaiming(bill, item.id).length > 0).length : 0;
  const paidCount = bill ? bill.members.filter(member => member.paid).length : 0;
  const canSettle = Boolean(bill && bill.members.length > 0 && unclaimed.length === 0 && !bill.settled);

  function settle() {
    if (!bill || !canSettle) return;
    const next = { ...bill, settled: true };
    saveBill(next);
    setBill(next);
  }

  async function copySummary() {
    if (!bill || !split) return;
    const lines = bill.members.map(member => {
      const share = split.shares.find(entry => entry.memberId === member.id);
      return `${member.name}: ${rm(share?.totalCents ?? 0)}${member.paid ? " (marked paid)" : ""}`;
    });
    const text = [`Table ${bill.roomCode}`, `Total ${rm(bill.receiptTotalCents)}`, ...lines].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  if (!loaded) return <main className="table-screen" />;

  if (!bill || !split) {
    return (
      <main className="table-screen">
        <BillHeader backHref="/" backLabel="Back to home" title="Table progress" description="Start a bill before opening the table." />
        <div className="table-empty">
          <Button onClick={() => router.push("/")}>Start a bill</Button>
        </div>
      </main>
    );
  }

  return (
    <main className="table-screen">
      <BillHeader
        backHref="/new/invite"
        backLabel="Back to the invitation"
        navigationTitle={`Room ${bill.roomCode}`}
        title="Table progress"
        description={bill.settled ? "This table is settled. Everyone can see their share." : "Settle once every dish has been claimed."}
      />

      <section className="table-summary" aria-label="Table summary">
        <div className="table-summary-main">
          <span>Receipt total</span>
          <strong>{rm(bill.receiptTotalCents)}</strong>
        </div>
        <div className="table-summary-meta">
          <span>{claimedCount}/{bill.items.length} dishes claimed</span>
          <span>{bill.members.length} at the table</span>
          <span>{paidCount} marked paid</span>
        </div>
      </section>

      {unclaimed.length > 0 && (
        <section className="table-alert" role="status">
          <strong>Waiting on {unclaimed.length} {unclaimed.length === 1 ? "dish" : "dishes"}</strong>
          <p>{bill.items.filter(item => unclaimed.includes(item.id)).map(item => item.name).join(", ")}</p>
          <p className="table-alert-hint">Share the room link again so nobody is charged for a dish they did not eat.</p>
        </section>
      )}

      <section className="table-members" aria-label="People at the table">
        <h2>Who owes what</h2>
        {bill.members.length === 0 ? (
          <p className="table-members-empty">Nobody has joined yet. Send them room {bill.roomCode}.</p>
        ) : (
          <ul>
            {bill.members.map(member => {
              const share = split.shares.find(entry => entry.memberId === member.id);
              const claimed = bill.items.filter(item => member.claims.includes(item.id)).length;
              return (
                <li key={member.id}>
                  <span className="table-avatar" style={{ backgroundColor: member.colour }}>{Array.from(member.name)[0]?.toUpperCase()}</span>
                  <span className="table-member-body">
                    <span className="table-member-name">{member.name}</span>
                    <span className="table-member-meta">
                      {claimed} {claimed === 1 ? "dish" : "dishes"}
                      {member.paid ? <span className="table-paid"> · marked paid</span> : <span className="table-unpaid"> · not marked</span>}
                    </span>
                  </span>
                  <span className="table-amount">{rm(share?.totalCents ?? 0)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="table-footer">
        {bill.settled ? (
          <>
            <p className="table-settled" role="status">Settled · everyone can open their own share.</p>
            <Button variant="secondary" onClick={copySummary}>{copied ? "Summary copied" : "Copy the summary"}</Button>
            <Link className="table-link" href="/new/invite">Share the room again</Link>
          </>
        ) : (
          <>
            {bill.members.length === 0 && <p className="table-hint">At least one friend has to join before you can settle.</p>}
            {unclaimed.length > 0 && <p className="table-hint">Unclaimed dishes are still waiting. Everything must be claimed to settle.</p>}
            <Button onClick={settle} disabled={!canSettle}>Settle the table</Button>
            <Link className="table-link" href={`/new/invite`}>Invite more friends</Link>
          </>
        )}
      </div>
    </main>
  );
}
