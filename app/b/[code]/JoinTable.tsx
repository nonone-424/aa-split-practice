"use client";

import { ReceiptIllustration } from "../../../components/ReceiptIllustration";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { BillHeader } from "../../../components/BillHeader";
import { Button } from "../../../components/Button";
import {
  addMember, ensureBill, getCurrentMemberId, loadBill, MEMBER_COLOURS, saveBill, setCurrentMemberId,
} from "../../../lib/practice-room";
import { useResume } from "../../../lib/use-resume";
import "./join.css";

export function JoinTable({ code }: { code: string }) {
  const router = useRouter();
  const [payer, setPayer] = useState("Kai");
  const [name, setName] = useState("");
  const [colour, setColour] = useState<string>(MEMBER_COLOURS[4].value);
  const [notice, setNotice] = useState("");
  const [existing, setExisting] = useState<{ name: string } | null>(null);

  const refresh = useCallback(() => {
    const bill = loadBill(code);
    setPayer(bill?.payer.name || "Kai");
    const current = getCurrentMemberId(code);
    const member = bill && current ? bill.members.find(entry => entry.id === current) : undefined;
    setExisting(member ? { name: member.name } : null);
  }, [code]);
  useEffect(refresh, [refresh]);
  useResume(refresh);

  function forgetMe() {
    try {
      sessionStorage.removeItem(`tablesplit.me-${code}`);
    } catch {
      // Nothing to clear when storage is unavailable.
    }
    setExisting(null);
  }

  function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const guestName = name.trim();
    if (!guestName) {
      setNotice("Enter your name to join the table.");
      return;
    }
    const bill = ensureBill(code);
    const member = addMember(bill, guestName, colour);
    saveBill(bill);
    setCurrentMemberId(code, member.id);
    router.push(bill.mode === "equal" ? `/b/${code}/share` : `/b/${code}/dishes`);
  }

  const displayName = name.trim() || "Aina";

  return (
    <main className="join-screen">
      <BillHeader backHref="/" backLabel="Back to home" navigationTitle={`Room ${code}`} title="Join the table" description={`${payer} invited you to split a bill.`} />
      <ReceiptIllustration paired />
      {existing ? (
        <div className="join-form join-returning">
          <div className="join-member" aria-label="You are already at this table">
            <span className="join-member-avatar" style={{ backgroundColor: colour }}>{Array.from(existing.name)[0]?.toUpperCase()}</span>
            <span>{existing.name}</span>
          </div>
          <p className="join-returning-note">You are already at this table.</p>
          <Button onClick={() => router.push(`/b/${code}/dishes`)}>Pick my dishes</Button>
          <Button variant="secondary" onClick={() => router.push(`/b/${code}/share`)}>See my share</Button>
          <button type="button" className="join-switch" onClick={forgetMe}>Use a different name</button>
        </div>
      ) : (
      <form className="join-form" onSubmit={join}>
        <label className="join-name">
          <span>Your name</span>
          <input type="text" value={name} placeholder="Aina" autoComplete="given-name" maxLength={60} onChange={event => { setName(event.target.value); setNotice(""); }} />
        </label>
        <fieldset className="join-colour-field">
          <legend>Your colour</legend>
          <div className="join-colours">
            {MEMBER_COLOURS.map(choice => (
              <label className={`join-colour ${colour === choice.value ? "join-colour--selected" : ""}`} key={choice.value}>
                <input type="radio" name="member-colour" value={choice.value} checked={colour === choice.value} onChange={() => { setColour(choice.value); setNotice(""); }} aria-label={choice.label} />
                <span className="join-colour-dot" style={{ backgroundColor: choice.value }}>
                  {colour === choice.value && <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg>}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="join-member" aria-label="Member preview">
          <span key={colour} className="join-member-avatar" style={{ backgroundColor: colour }}>{Array.from(displayName)[0]?.toUpperCase()}</span>
          <span>{displayName}</span>
        </div>
        <div className="join-footer">
          <Button type="submit">Join table</Button>
          {notice && <p className="notice" role="status">{notice}</p>}
        </div>
      </form>
      )}
    </main>
  );
}
