"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BillHeader } from "../../../../components/BillHeader";
import { Button } from "../../../../components/Button";
import { computeSplit } from "../../../../lib/bill";
import type { Bill } from "../../../../lib/bill";
import { rm } from "../../../../lib/money";
import { isRoomOwner, loadBill, PRACTICE_ROOM_CODE } from "../../../../lib/practice-room";
import { useResume } from "../../../../lib/use-resume";
import "./summary.css";

export default function BillSummaryPage() {
  const router = useRouter();
  const [bill, setBill] = useState<Bill | null>(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(() => {
    const loaded = loadBill(PRACTICE_ROOM_CODE);
    setBill(loaded);
    setReady(true);
    if (loaded && !isRoomOwner(PRACTICE_ROOM_CODE)) {
      router.replace(`/b/${loaded.roomCode}/share`);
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

  return (
    <main className="summary-screen">
      <BillHeader
        backHref="/new/table"
        backLabel="Back to the table"
        navigationTitle={`Room ${bill.roomCode}`}
        title="Bill summary"
        description={equal ? `${bill.title} · Equal split` : "You paid for this table."}
      />

      <div className="summary-total">
        <span>Table total</span>
        <strong>{rm(bill.receiptTotalCents)}</strong>
      </div>

      <section className="summary-who" aria-label="Who owes what">
        <h2>Who owes what</h2>
        <ul>
          {bill.members.map((member, index) => {
            const share = split.shares.find(entry => entry.memberId === member.id);
            const role = index === 0 ? "You paid" : member.paid ? "Marked paid" : "To pay you";
            return (
              <li key={member.id}>
                <span className="summary-name">{member.name}<small> · {role}</small></span>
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
        <Button variant="secondary" onClick={() => router.push("/new/table")}>View room</Button>
      </div>
    </main>
  );
}
