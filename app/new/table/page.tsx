"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BillHeader } from "../../../components/BillHeader";
import { Button } from "../../../components/Button";
import { computeSplit } from "../../../lib/bill";
import type { Bill } from "../../../lib/bill";
import { money, rm } from "../../../lib/money";
import { isRoomOwner, loadBill, membersClaiming, PRACTICE_ROOM_CODE, saveBill } from "../../../lib/practice-room";
import { useResume } from "../../../lib/use-resume";
import "./table.css";

export default function TablePage() {
  const router = useRouter();
  const [bill, setBill] = useState<Bill | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [owner, setOwner] = useState(false);

  const refresh = useCallback(() => {
    setBill(loadBill(PRACTICE_ROOM_CODE));
    setOwner(isRoomOwner(PRACTICE_ROOM_CODE));
    setReady(true);
  }, []);
  useEffect(refresh, [refresh]);
  useResume(refresh);

  const split = useMemo(() => (bill ? computeSplit(bill) : null), [bill]);
  const unclaimed = split?.unclaimedItemIds ?? [];
  const claimedCount = bill ? bill.items.filter(item => membersClaiming(bill, item.id).length > 0).length : 0;
  const canSettle = Boolean(bill && bill.members.length > 0 && (bill.mode === "equal" || unclaimed.length === 0) && !bill.settled);

  function settle() {
    if (!bill || !canSettle || busy) return;
    setBusy(true);
    const next = { ...bill, settled: true };
    saveBill(next);
    setBill(next);
    router.push("/new/table/summary");
  }

  if (!ready) return <main className="table-screen" />;

  if (!bill || !split) {
    return (
      <main className="table-screen">
        <BillHeader backHref="/" backLabel="Back to home" navigationTitle="Table" title="No table yet" description="Start a bill before opening the table." />
        <div className="table-empty"><Button onClick={() => router.push("/")}>Start a bill</Button></div>
      </main>
    );
  }

  const payerName = bill.payer.name || "Your table";
  const equal = bill.mode === "equal";

  return (
    <main className="table-screen">
      <BillHeader
        backHref="/new/invite"
        backLabel="Back to the invitation"
        navigationTitle={`Room ${bill.roomCode}`}
        title={equal ? bill.title : `${payerName}’s table`}
        description={
          owner
            ? equal
              ? `Equal split · ${bill.members.length} ${bill.members.length === 1 ? "member" : "members"}`
              : "Check who is sharing each dish."
            : "Read-only — only the payer can settle this table."
        }
      />

      {!equal && (
        <>
          <div className="claim-progress table-progress">
            <span className="claim-progress-names">{bill.members.map(member => member.name).slice(0, 2).join(" + ") || payerName}</span>
            <span className="claim-progress-count">{claimedCount} of {bill.items.length} claimed</span>
            <span className="claim-progress-bar" aria-hidden="true">
              <span style={{ width: `${bill.items.length ? (claimedCount / bill.items.length) * 100 : 0}%` }} />
            </span>
          </div>

          <ul className="table-items">
            {bill.items.map(item => {
              const claimers = membersClaiming(bill, item.id);
              const owner = claimers.length ? claimers.map(member => member.name).join(" + ") : "";
              return (
                <li key={item.id} className={claimers.length ? "" : "table-item--unclaimed"}>
                  <span className="table-item-main">
                    <span className="table-item-name">{item.name}</span>
                    <span className="table-item-owner">{claimers.length ? owner : "Unclaimed — tap to claim"}</span>
                  </span>
                  <span className="table-item-price">{money(item.cents)}</span>
                </li>
              );
            })}
          </ul>

          {unclaimed.length > 0 ? (
            <p className="table-strip table-strip--warn">
              {unclaimed.length} {unclaimed.length === 1 ? "item still needs" : "items still need"} an owner.
            </p>
          ) : (
            <p className="table-strip table-strip--ok">Everyone has claimed their dishes.</p>
          )}
        </>
      )}

      {equal && (
        <section className="table-equal" aria-label="Members">
          <h2>Members</h2>
          <ul>
            {bill.members.map(member => {
              const share = split.shares.find(entry => entry.memberId === member.id);
              return (
                <li key={member.id}>
                  <span>{member.name}{member.id === bill.members[0].id ? " · Payer" : ""}</span>
                  <span className="table-amount">{rm(share?.totalCents ?? 0)}</span>
                </li>
              );
            })}
            {bill.members.length === 0 && <li><span>Nobody has joined yet.</span></li>}
          </ul>
        </section>
      )}

      <div className="table-total">
        <span>Bill total</span>
        <strong>{rm(bill.receiptTotalCents)}</strong>
      </div>

      <div className="table-footer">
        {bill.settled ? (
          <>
            <p className="table-settled" role="status">Table settled.</p>
            <Button variant="secondary" onClick={() => router.push("/new/table/summary")}>View bill summary</Button>
          </>
        ) : !owner ? (
          <p className="table-hint">Only {payerName} can settle. You can close this screen and wait for the update.</p>
        ) : (
          <>
            <Button variant="secondary" onClick={() => router.push("/new/invite")}>Invite friends</Button>
            <Button onClick={settle} disabled={!canSettle || busy}>Settle bill</Button>
            {!canSettle && (
              <p className="table-hint">
                {bill.members.length === 0
                  ? "At least one friend has to join before you can settle."
                  : equal
                    ? "Waiting for the members list."
                    : "Every dish needs an owner before you can settle."}
              </p>
            )}
          </>
        )}
      </div>
    </main>
  );
}
