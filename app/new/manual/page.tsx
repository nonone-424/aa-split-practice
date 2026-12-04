"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { BillHeader } from "../../../components/BillHeader";
import { Button } from "../../../components/Button";
import { parseAmount } from "../../../lib/money";
import { createWholeBill, startRoom, saveBill } from "../../../lib/practice-room";
import "./manual.css";

export default function ManualBillPage() {
  const router = useRouter();
  const [description, setDescription] = useState("");
  const [total, setTotal] = useState("");
  const [error, setError] = useState("");
  const cents = parseAmount(total);
  const amountInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    try { const draft = JSON.parse(sessionStorage.getItem("tablesplit.manual-draft") || "null"); if (draft) { setDescription(draft.description); setTotal(draft.total); } } catch {}
  }, []);
  function updateDraft(description: string, total: string) {
    setDescription(description); setTotal(total); setError("");
    sessionStorage.setItem("tablesplit.manual-draft",JSON.stringify({description,total}));
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (cents === null || cents <= 0) {
      setError("Enter the bill total, for example 24.00.");
      return;
    }
    saveBill(createWholeBill(cents, description.trim(), startRoom()));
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
            autoFocus
            enterKeyHint="next"
            value={description}
            maxLength={60}
            onChange={event => updateDraft(event.target.value,total)}
            onKeyDown={event=>{if(event.key === "Enter") {event.preventDefault(); amountInput.current?.focus();}}}
          />
        </label>
        <label className="manual-field">
          <span>Total amount (RM)</span>
          <input
            inputMode="decimal"
            ref={amountInput}
            enterKeyHint="done"
            value={total}
            onChange={event => updateDraft(description,event.target.value)}
            required
          />
        </label>

        <div className="manual-footer">
          {error && <p className="error-message" role="alert">{error}</p>}
          <Button type="submit">Continue</Button>
        </div>
      </form>
    </main>
  );
}
