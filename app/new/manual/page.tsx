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
  const [total, setTotal] = useState("");
  const [error, setError] = useState("");
  const cents = parseAmount(total);

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (cents === null || cents <= 0) {
      setError("Enter the bill total, for example 41.76.");
      return;
    }
    saveBill(createWholeBill(cents, PRACTICE_ROOM_CODE));
    router.push("/new/payer?manual=1");
  }

  return (
    <main className="manual-screen">
      <BillHeader
        backHref="/"
        backLabel="Back to home"
        title="Enter the bill"
        description="No usable photo? Type the total and everyone splits it evenly."
      />
      <form className="manual-form" onSubmit={create}>
        <label className="manual-field">
          <span>Bill total (RM)</span>
          <input
            inputMode="decimal"
            value={total}
            placeholder="41.76"
            autoFocus
            onChange={event => { setTotal(event.target.value); setError(""); }}
            required
          />
        </label>
        <p className="manual-preview">
          {cents && cents > 0 ? `Whole bill · ${rm(cents)}` : "Everyone claims the bill and it is split equally."}
        </p>
        <div className="manual-footer">
          {error && <p className="error-message" role="alert">{error}</p>}
          <Button type="submit">Create room</Button>
        </div>
      </form>
    </main>
  );
}
