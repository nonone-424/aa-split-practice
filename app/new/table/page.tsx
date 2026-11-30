"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BillHeader } from "../../../components/BillHeader";
import { Button } from "../../../components/Button";
import { payerMemberId, computeSplit, settleBill } from "../../../lib/bill";
import type { Bill } from "../../../lib/bill";
import { money, rm } from "../../../lib/money";
import { isRoomOwner, loadBill, membersClaiming, activeRoomCode, saveBill } from "../../../lib/practice-room";
import { useResume } from "../../../lib/use-resume";
import { shared, roomRequest, roomRevision } from "../../../lib/shared-room";
import "./table.css";

export default function TablePage() {
  const router = useRouter();
  const [bill, setBill] = useState<Bill | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [owner, setOwner] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirmation, setConfirmation] = useState({ snapshot: "", count: 0, unfinished: 0 });
  async function removeMember(memberId:string) {
    if (!bill || !owner || busy || bill.settled || !window.confirm("Remove this member and release their dishes?")) return;
    setBusy(true);
    try { if (shared(bill.roomCode)) setBill(await roomRequest(bill.roomCode,"remove",{memberId})); else { const next={...bill,members:bill.members.filter(m=>m.id!==memberId)};saveBill(next);setBill(next); } }
    catch { window.alert("Could not remove this member. Try again."); } finally {setBusy(false);}
  }

  const refresh = useCallback(() => {
    setBill(loadBill(activeRoomCode()));
    setOwner(isRoomOwner(activeRoomCode()));
    setReady(true);
  }, []);
  useEffect(refresh, [refresh]);
  useResume(refresh);

  const split = useMemo(() => (bill ? computeSplit(bill) : null), [bill]);
  const unclaimed = split?.unclaimedItemIds ?? [];
  const claimedCount = bill ? bill.items.filter(item => membersClaiming(bill, item.id).length > 0).length : 0;
  const canSettle = Boolean(bill && bill.members.length > 0 && !bill.settled);

  async function settle(confirmed = false) {
    if (busy || !isRoomOwner(activeRoomCode())) return;
    const latest = loadBill(activeRoomCode());
    setBill(latest);
    if (!latest || latest.settled || !latest.members.length) { dialog.current?.close(); return; }
    const ids = computeSplit(latest).unclaimedItemIds;
    const unfinished = latest.mode === "equal" ? [] : latest.members.filter(m => !m.ready).map(m => m.id);
    const snapshot = JSON.stringify([latest.createdAt, latest.members, latest.items.filter(i => ids.includes(i.id))]);
    if (!confirmed || snapshot !== confirmation.snapshot) {
      setConfirmation({ snapshot, count: ids.length, unfinished: unfinished.length });
      if (!dialog.current?.open) dialog.current?.showModal();
      return;
    }
    dialog.current?.close();
    setBusy(true);
    if (shared(latest.roomCode)) {
      try {
        await roomRequest(latest.roomCode,"settle",{ids,members:latest.members.map(m=>m.id),unfinished,revision:roomRevision(latest.roomCode)});
        router.push(`/new/table/summary?room=${latest.roomCode}`);
      } catch { setBusy(false); window.alert("Could not settle. Refresh the table and try again."); }
      return;
    }
    const next = settleBill(latest, ids);
    if(!next.settled){setBusy(false);window.alert("The bill amounts do not balance. Review the receipt before settling.");return;}
    saveBill(next);
    setBill(next);
    router.push(`/new/table/summary?room=${next.roomCode}`);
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
        backHref={bill.settled ? owner ? `/new/table/summary?room=${bill.roomCode}` : "/" : `/new/invite?room=${bill.roomCode}`}
        backLabel={bill.settled ? owner ? "Back to bill summary" : "Back to home" : "Back to the invitation"}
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
          <p className="table-strip table-strip--ok">{bill.members.filter(m => m.ready).length} of {bill.members.length} finished picking</p>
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
                    <span className="table-item-owner">{bill.tableSharedItemIds?.includes(item.id) ? "Split equally across the table" : claimers.length ? owner : "Unclaimed"}</span>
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
            <p className="table-strip table-strip--ok">{bill.tableSharedItemIds?.length ? "All dishes are included in the split." : "All dishes claimed."}</p>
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
                  <span>{member.name}{member.id === payerMemberId(bill) ? " · Payer" : ""}</span>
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
      {!bill.settled && owner && <section className="summary-who table-members"><h2>Members · {bill.members.length}</h2><ul>{bill.members.map(m=><li key={m.id}><span>{m.name} · {equal ? "Joined" : m.ready ? "Ready" : "Picking"}</span>{m.id!==payerMemberId(bill)&&<button disabled={busy} className="transfer-review" onClick={()=>removeMember(m.id)}>Remove</button>}</li>)}</ul></section>}

      <div className="table-footer">
        {bill.settled ? (
          <>
            <p className="table-settled" role="status">Table settled.</p>
          </>
        ) : !owner ? (
          <p className="table-hint">Only {payerName} can settle. You can close this screen and wait for the update.</p>
        ) : (
          <>
            <Button variant="secondary" onClick={() => router.push(`/new/invite?room=${bill.roomCode}`)}>Invite friends</Button>
            <Button onClick={() => settle()} disabled={!canSettle || busy}>Settle bill</Button>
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
      <dialog ref={dialog} className="settle-confirm" aria-labelledby="settle-title" aria-describedby="settle-message">
        <h2 id="settle-title">Settle this table?</h2>
        <p id="settle-message">{confirmation.count > 0 && `${confirmation.count} unclaimed dishes will be split equally among everyone. `}{confirmation.unfinished > 0 && `${confirmation.unfinished} members are still picking.`}</p>
        <ul className="settlement-preview">{computeSplit(settleBill(bill,unclaimed)).shares.map(s=><li key={s.memberId}>{bill.members.find(m=>m.id===s.memberId)?.name} <strong>{rm(s.totalCents)}</strong></li>)}</ul>
        <Button onClick={() => settle(true)}>Confirm and settle</Button>
        <Button variant="secondary" onClick={() => dialog.current?.close()}>Cancel</Button>
      </dialog>
    </main>
  );
}
