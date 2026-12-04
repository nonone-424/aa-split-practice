"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { BillHeader } from "../../../../components/BillHeader";
import Link from "next/link";
import { Button } from "../../../../components/Button";
import { computeSplit, distributeRemainder } from "../../../../lib/bill";
import { dishFilterSummary, type DishFilter } from "../../../../lib/dish-filter";
import type { Bill } from "../../../../lib/bill";
import { money, rm } from "../../../../lib/money";
import {
  getCurrentMemberId, isRoomOwner, memberUrl, loadBill, membersClaiming, saveBill, toggleClaim, clearCurrentMemberId,
  safeRoomCode,
} from "../../../../lib/practice-room";
import { useResume } from "../../../../lib/use-resume";
import { shared, roomRequest } from "../../../../lib/shared-room";
import "./dishes.css";

export default function DishesPage() {

  const router = useRouter();
  const code = safeRoomCode(useSearchParams().get("room") || "K7M4");
  const [bill, setBill] = useState<Bill | null>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [filter,setFilter] = useState<DishFilter>("all");

  const refresh = useCallback(() => {
    const loaded = loadBill(code);
    const current = getCurrentMemberId(code);
    if (loaded && current && loaded.members.some(entry => entry.id === current)) {
      setBill(loaded);
      setMemberId(current);
    } else {setBill(null);setMemberId(null);}
    setReady(true);
  }, [code]);
  useEffect(refresh, [refresh]);
  useResume(refresh);

  const me = bill && memberId ? bill.members.find(entry => entry.id === memberId) ?? null : null;
  const split = useMemo(() => (bill ? computeSplit(bill) : null), [bill]);
  const claimedCount = bill ? bill.items.filter(item => membersClaiming(bill, item.id).length > 0).length : 0;
  const allClaimed = Boolean(bill && claimedCount === bill.items.length && bill.items.length > 0);
  const myShare = bill && split && memberId ? split.shares.find(share => share.memberId === memberId) ?? null : null;

  async function toggle(itemId: string) {
    if (!memberId || busy || me?.ready) return;
    // Read the latest persisted bill so two quick taps never overwrite each other.
    const latest = loadBill(code) ?? bill;
    if (!latest) return;
    if (shared(code)) {
      setBusy(true);
      try {
        const selected = !latest.members.find(m=>m.id === memberId)?.claims.includes(itemId);
        setBill(await roomRequest(code,"claim",{itemId,selected}));
      } catch { window.alert("Could not update this dish. Check your connection and the table status."); }
      finally { setBusy(false); }
      return;
    }
    const next = toggleClaim(latest, memberId, itemId);
    saveBill(next);
    setBill({ ...next, members: next.members.map(member => ({ ...member, claims: [...member.claims] })) });
  }

  async function finishPicking() {
    if (!bill || !me || busy || bill.settled) return;
    setBusy(true);
    try {
      if (shared(code)) setBill(await roomRequest(code, "ready", {ready: !me.ready}));
      else {
        const latest = loadBill(code) ?? bill;
        const next = {...latest, members: latest.members.map(m => m.id === me.id ? {...m, ready: !me.ready} : m)};
        saveBill(next);
        setBill(next);
      }
    } catch { window.alert("Could not update your selection status. Try again."); }
    finally { setBusy(false); }
  }

  if (!ready) return <main className="dishes-screen" />;

  if (!bill || !me) {
    return (
      <main className="dishes-screen">
        <BillHeader backHref={memberUrl(code)} backLabel="Back to join" navigationTitle={`Room ${code}`} title="Pick your dishes" description="Join the table first so your friends know who you are." />
        <div className="dishes-empty"><Button onClick={() => router.push(memberUrl(code))}>Join the table</Button></div>
      </main>
    );
  }

  const payerName = bill.payer.name || "the payer";
  const names = bill.members.map(member => member.name).slice(0, 2).join(" + ") || payerName;
  const summary = dishFilterSummary(bill, me.id, split!, filter);

  return (
    <main className="dishes-screen">
      <BillHeader
        backHref={memberUrl(code)}
        backLabel="Back to join"
        navigationTitle={`Room ${bill.roomCode}`}
        title="Pick your dishes"
        description="Tap everything you ate or shared."
      />

      <div className="claim-progress">
        <span className="claim-progress-names">{names}</span>
        <span className="claim-progress-count">{claimedCount} of {bill.items.length} claimed</span>
        <span className="claim-progress-bar" aria-hidden="true">
          <span style={{ transform: `scaleX(${bill.items.length ? claimedCount / bill.items.length : 0})` }} />
        </span>
      </div>

      <ul className="dish-list">
        <li className="claim-filters" role="group" aria-label="Filter dishes">{([["all","All"],["mine","Mine"],["unclaimed","Unclaimed"]] as const).map(([key,label])=><button key={key} aria-pressed={filter===key} onClick={()=>setFilter(key)}>{label}</button>)}</li>
        {!summary.items.length && <li className="claim-hint">{filter === "mine" ? "You haven't claimed any dishes yet." : filter === "unclaimed" ? "All dishes have been claimed." : "No dishes yet."}</li>}
        {summary.items.map(item => {
          const claimers = membersClaiming(bill, item.id);
          const mine = claimers.some(member => member.id === me.id);
          const others = claimers.filter(member => member.id !== me.id).map(member => member.name);
          const meta = mine && others.length ? `You + ${others.join(", ")}` : mine ? "You" : claimers.length ? claimers.map(member => member.name).join(", ") : "Unclaimed";
          const price = filter === "mine" && claimers.length > 1
            ? distributeRemainder(item.cents, claimers.map(() => 1), bill.items.findIndex(entry => entry.id === item.id))[claimers.findIndex(member => member.id === me.id)]
            : item.cents;
          return (
            <li key={item.id}>
              <label className={`claim-item ${mine ? "claim-item--mine" : ""} ${claimers.length === 0 ? "claim-item--unclaimed" : ""}`}>
                <input type="checkbox" checked={mine} disabled={bill.settled || me.ready || busy} onChange={() => toggle(item.id)} />
                <span className="claim-body">
                  <span className="claim-name">{item.name}</span>
                  <span className={`claim-owner ${claimers.length === 0 ? "claim-owner--none" : ""}`}>
                    <span className="claim-dot" style={claimers.length ? { backgroundColor: claimers[0].colour } : undefined} aria-hidden="true" />
                    {meta}
                  </span>
                </span>
                <span className="claim-price">{money(price)}</span>
                <span className="claim-check" aria-hidden="true">
                  {mine && (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4 4L19 6" /></svg>
                  )}
                </span>
              </label>
            </li>
          );
        })}
      </ul>

      <div className="claim-footer">
        <div className="claim-total" aria-live="polite">
          <span className="claim-total-label">{summary.label}<small>{filter === "mine" ? "Your portion · Before fees" : "Before fees"}</small></span>
          <strong key={`${filter}-${summary.totalCents}`} className="motion-amount">{rm(summary.totalCents)}</strong>
        </div>
        {bill.settled && myShare ? (
          <Button onClick={() => router.push(memberUrl(code, "/share"))}>See my share · {rm(myShare.totalCents)}</Button>
        ) : (
          <>
            <div className="claim-waiting" role="status">
              <span className="claim-waiting-title">{me.ready ? `Waiting for ${payerName} to settle` : "Finish picking when you're ready"}</span>
              <span className="claim-waiting-sub">
                {allClaimed
                  ? "All dishes are claimed."
                  : `${bill.items.length - claimedCount} ${bill.items.length - claimedCount === 1 ? "dish still needs" : "dishes still need"} an owner.`}
              </span>
            </div>
            <Button disabled={busy} onClick={finishPicking}>{me.ready ? "Edit selections" : "Done picking"}</Button>
            <Link className="claim-payer-link" href="/">Back to home</Link>
            {!isRoomOwner(code)&&<button className="claim-payer-link" disabled={busy} onClick={async()=>{if(!window.confirm("Leave this table and release your dishes?"))return;setBusy(true);try{if(shared(code))await roomRequest(code,"leave",{});else saveBill({...bill,members:bill.members.filter(m=>m.id!==me.id)});clearCurrentMemberId(code);router.replace("/");}catch{window.alert("Could not leave table.");}finally{setBusy(false);}}}>Leave table</button>}
            {isRoomOwner(code) && <Link className="claim-payer-link" href={`/new/table?room=${code}`}>Payer tools — settle the table</Link>}
          </>
        )}
      </div>
    </main>
  );
}
