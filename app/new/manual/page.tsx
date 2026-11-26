"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { BillHeader } from "../../../components/BillHeader";
import { Button } from "../../../components/Button";
import { parseAmount, rm } from "../../../lib/money";
import { createWholeBill, PRACTICE_ROOM_CODE, saveBill } from "../../../lib/practice-room";
import "./manual.css";

export default function ManualBillPage() {
  const router = useRouter();
  const [description, setDescription] = useState("");
  const [total, setTotal] = useState("");
  const [error, setError] = useState("");
  const cents = parseAmount(total);

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (cents === null || cents <= 0) {
      setError("Enter the bill total, for example 24.00.");
      return;
    }
    saveBill(createWholeBill(cents, description.trim(), PRACTICE_ROOM_CODE));
    router.push("/new/payer?manual=1");
  }

  return (
    <main className="manual-screen">
      <BillHeader
        backHref="/"
        backLabel="Back to home"
        title="Enter a bill"
        description="Split one total equally with your group."
      />
      <form className="manual-form" onSubmit={create}>
        <label className="manual-field">
          <span>Description</span>
          <input
            type="text"
            value={description}
            placeholder="Grab ride"
            maxLength={60}
            onChange={event => setDescription(event.target.value)}
          />
        </label>
        <label className="manual-field">
          <span>Total amount (RM)</span>
          <input
            inputMode="decimal"
            value={total}
            placeholder="24.00"
            autoFocus
            onChange={event => { setTotal(event.target.value); setError(""); }}
            required
          />
        </label>

        <div className="manual-split">
          <span className="manual-split-icon" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 3h5v5M21 3l-7 7M8 21H3v-5M3 21l7-7" /></svg>
          </span>
          <span className="manual-split-body">
            <span>Equal split</span>
            <small>Shared by everyone who joins.{cents && cents > 0 ? ` ${rm(cents)} in total.` : ""}</small>
          </span>
        </div>

        <div className="manual-footer">
          {error && <p className="error-message" role="alert">{error}</p>}
          <Button type="submit">Continue</Button>
        </div>
      </form>
    </main>
  );
}
