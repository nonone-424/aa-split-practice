"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { BillHeader } from "../../../../components/BillHeader";
import { Button } from "../../../../components/Button";
import { computeSplit, shareFor } from "../../../../lib/bill";
import type { Bill } from "../../../../lib/bill";
import { rm, money } from "../../../../lib/money";
import {
  getCurrentMemberId, loadBill, membersClaiming, saveBill, toggleClaim,
} from "../../../../lib/practice-room";
import "./dishes.css";

export default function DishesPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = (params?.code ?? "").toString().toUpperCase();
  const [bill, setBill] = useState<Bill | null>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    const loaded = loadBill(code);
    const current = getCurrentMemberId(code);
    if (!loaded || !current || !loaded.members.some(entry => entry.id === current)) {
      setMissing(true);
      return;
    }
    setBill(loaded);
    setMemberId(current);
  }, [code]);

  const me = bill && memberId ? bill.members.find(entry => entry.id === memberId) ?? null : null;
  const split = useMemo(() => (bill ? computeSplit(bill) : null), [bill]);
  const myShare = bill && split && memberId ? shareFor(split, memberId) : null;
  const unclaimed = split?.unclaimedItemIds ?? [];
  const claimedCount = bill ? bill.items.filter(item => membersClaiming(bill, item.id).length > 0).length : 0;

  function toggle(itemId: string) {
    if (!bill || !memberId) return;
    const next = toggleClaim(bill, memberId, itemId);
    saveBill(next);
    setBill({ ...next });
    setNotice("");
  }

  function done() {
    if (!bill || !split) return;
    if (unclaimed.length > 0) {
      const names = bill.items.filter(item => unclaimed.includes(item.id)).map(item => item.name);
      setNotice(`Still unclaimed: ${names.join(", ")}. Ask your friends before you settle.`);
      return;
    }
    router.push(`/b/${code}/share`);
  }

  if (missing || !bill || !me || !split) {
    return (
      <main className="dishes-screen">
        <BillHeader backHref={`/b/${code}`} backLabel="Back to join" navigationTitle={`Room ${code}`} title="Pick your dishes" description="Join the table first so your friends know who you are." />
        <div className="dishes-empty">
          <p>This room is not on this phone yet.</p>
          <Button onClick={() => router.push(`/b/${code}`)}>Join the table</Button>
        </div>
      </main>
    );
  }

  return (
    <main className="dishes-screen">
      <BillHeader
        backHref={`/b/${code}`}
        backLabel="Back to join"
        navigationTitle={`Room ${code}`}
        title="Pick your dishes"
        description={`${bill.payer.name || "Someone"} paid ${rm(bill.receiptTotalCents)}. Tap everything you ate.`}
      />

      <div className="dishes-me" aria-label="You are joining as">
        <span className="dishes-me-dot" style={{ backgroundColor: me.colour }}>{Array.from(me.name)[0]?.toUpperCase()}</span>
        <span>{me.name}</span>
        <span className="dishes-me-tag">You</span>
      </div>

      <p className="dishes-progress" role="status">
        {claimedCount} of {bill.items.length} dishes claimed
        {unclaimed.length > 0 && <span className="dishes-progress-warn"> · {unclaimed.length} unclaimed</span>}
      </p>

      <ul className="dish-list">
        {bill.items.map(item => {
          const claimers = membersClaiming(bill, item.id);
          const mine = claimers.some(member => member.id === me.id);
          const shared = claimers.length > 1;
          return (
            <li key={item.id}>
              <label className={`dish ${mine ? "dish--mine" : ""} ${claimers.length === 0 ? "dish--unclaimed" : ""}`}>
                <input type="checkbox" checked={mine} onChange={() => toggle(item.id)} />
                <span className="dish-check" style={mine ? { backgroundColor: me.colour, borderColor: me.colour } : undefined} aria-hidden="true">
                  {mine && (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4 4L19 6" /></svg>
                  )}
                </span>
                <span className="dish-body">
                  <span className="dish-name">{item.name}</span>
                  <span className="dish-meta">
                    {claimers.length === 0 ? (
                      <>
                        <span className="dish-dot dish-dot--empty" aria-hidden="true" />
                        Nobody yet
                      </>
                    ) : (
                      <>
                        <span className="dish-avatars" aria-hidden="true">
                          {claimers.map(member => (
                            <span key={member.id} className="dish-avatar" style={{ backgroundColor: member.colour }}>{Array.from(member.name)[0]?.toUpperCase()}</span>
                          ))}
                        </span>
                        {claimers.map(member => member.name).join(", ")}
                        {shared && <span className="dish-split"> · split {claimers.length} ways</span>}
                      </>
                    )}
                  </span>
                </span>
                <span className="dish-price">{money(item.cents)}</span>
              </label>
            </li>
          );
        })}
      </ul>

      <div className="dishes-footer">
        <div className="dishes-share">
          <span>Your share</span>
          <strong>{myShare ? rm(myShare.totalCents) : rm(0)}</strong>
        </div>
        {unclaimed.length > 0 && <p className="dishes-hint">Unclaimed dishes are not split yet. Everything must be claimed before the table can settle.</p>}
        {notice && <p className="notice" role="status">{notice}</p>}
        <Button onClick={done}>Done</Button>
      </div>
    </main>
  );
}
