"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "../../../components/Button";
import { BillHeader } from "../../../components/BillHeader";
import type { BillItem } from "../../../lib/bill";
import { money } from "../../../lib/money";
import { applyReviewItems, PRACTICE_ROOM_CODE, SAMPLE_RECEIPT, UNSCANNED_ITEM_ID } from "../../../lib/practice-room";
import "./review.css";

type ReceiptItem = BillItem;

const sampleItems: ReceiptItem[] = SAMPLE_RECEIPT.items;
const { serviceCents: serviceCharge, sstCents: sst, roundingCents: rounding, receiptTotalCents: receiptTotal } = SAMPLE_RECEIPT;

export default function ReviewReceipt() {
  const router = useRouter();
  const [items, setItems] = useState(sampleItems);
  const [editing, setEditing] = useState<ReceiptItem | null>(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const nextId = useRef(5);
  const dialog = useRef<HTMLDialogElement>(null);
  const itemsTotal = items.reduce((sum, item) => sum + item.cents, 0) + serviceCharge + sst + rounding;
  const difference = receiptTotal - itemsTotal;

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("tablesplit.review-items");
      if (!saved) return;
      const draft: ReceiptItem[] = JSON.parse(saved);
      if (!Array.isArray(draft) || !draft.every(item => typeof item.id === "string" && typeof item.name === "string" && Number.isSafeInteger(item.cents) && item.cents >= 0)) return;
      setItems(draft);
      const highest = draft.reduce((max, item) => Math.max(max, Number(item.id.replace(/\D/g, "")) || 0), 0);
      nextId.current = highest + 1;
    } catch {
      // The sample receipt remains available if storage is unavailable.
    }
  }, []);

  function openEditor(item?: ReceiptItem) {
    setEditing(item ?? null);
    setName(item?.name ?? "");
    setPrice(item ? money(item.cents) : "");
    setNotice("");
    setError("");
    dialog.current?.showModal();
  }

  function saveItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(price);
    if (!name.trim() || price.trim() === "" || !Number.isFinite(amount) || amount < 0 || !/^\d+(\.\d{1,2})?$/.test(price)) {
      setError("Enter a name and a valid price with up to two decimal places.");
      return;
    }
    const item = { id: editing?.id ?? `item-${nextId.current++}`, name: name.trim(), cents: Math.round(amount * 100) };
    setItems(current => editing ? current.map(row => row.id === editing.id ? item : row) : [...current, item]);
    dialog.current?.close();
  }

  function continueReview() {
    try {
      sessionStorage.setItem("tablesplit.review-items", JSON.stringify(items));
    } catch {
      // Navigation still works in browsers that disable session storage.
    }
    // A mismatch is a warning, not a gate. A shortfall becomes a real line that
    // the payer owns, so service charge and SST are still shared by what people
    // actually ate; an over-count is a discount on the payer's share.
    const billed = difference > 0
      ? [...items, { id: UNSCANNED_ITEM_ID, name: "Unscanned line", cents: difference }]
      : items;
    applyReviewItems(billed, PRACTICE_ROOM_CODE, difference < 0 ? difference : 0);
    router.push("/new/payer");
  }

  return (
    <main className="review-screen">
      <BillHeader backHref="/" backLabel="Back to home" title="Review receipt" description="AI scanned your receipt. Check the details." />
      <p className="review-sample">Sample receipt — live scanning is not connected yet.</p>

      <div className={`review-status ${difference === 0 ? "review-status--matched" : ""}`} role="status">
        {difference === 0 ? (
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg>
        ) : (
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3 2 21h20L12 3Z" /><path d="M12 9v4m0 4h.01" /></svg>
        )}
        <span className="review-status-text">
          {difference === 0 ? "Receipt total matches" : `RM ${money(Math.abs(difference))} difference`}
          <small>
            {difference === 0
              ? `Items and charges add up to RM ${money(receiptTotal)}.`
              : difference > 0
                ? `Items add up to RM ${money(itemsTotal)}, the receipt says RM ${money(receiptTotal)}. Continue keeps a ${money(difference)} “Unscanned line” on the payer’s share.`
                : `Items add up to RM ${money(itemsTotal)}, more than the receipt total RM ${money(receiptTotal)}. Continue takes ${money(Math.abs(difference))} off the payer’s share.`}
          </small>
        </span>
      </div>

      <section className="review-items" aria-label="Receipt items">
        {items.map(item => (
          <div className="review-item" key={item.id}>
            <span>{item.name}</span>
            <span className="review-item-price">{money(item.cents)}</span>
            <button type="button" className="review-edit" aria-label={`Edit ${item.name}`} onClick={() => openEditor(item)}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m16 4 4 4M4 20l4-1L21 6l-4-4L4 15l-1 5Z" /></svg>
            </button>
          </div>
        ))}
        <Button variant="secondary" className="review-add" onClick={() => openEditor()}>+ Add item</Button>
      </section>

      <dl className="review-charges">
        <div><dt>Service charge</dt><dd>{money(serviceCharge)}</dd></div>
        <div><dt>SST</dt><dd>{money(sst)}</dd></div>
        <div><dt>Rounding</dt><dd>{money(rounding)}</dd></div>
      </dl>

      <div className="review-total"><span>Receipt total</span><strong>RM {money(receiptTotal)}</strong></div>
      <div className="review-footer">
        {difference !== 0 && (
          <p className="review-fallback">
            Wrong photo? <Link href="/new/retry">Take another photo</Link> or <Link href="/new/manual">enter the bill manually</Link>.
          </p>
        )}
        <Button onClick={continueReview}>Continue</Button>
        {notice && <p className="notice" role="status">{notice}</p>}
      </div>

      <dialog ref={dialog} className="receipt-editor">
        <form onSubmit={saveItem}>
          <h2>{editing ? "Edit item" : "Add item"}</h2>
          <label>Item name<input autoFocus value={name} onChange={e => setName(e.target.value)} required /></label>
          <label>Price (RM)<input inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} required /></label>
          {error && <p className="error-message" role="alert">{error}</p>}
          <Button type="submit">Save item</Button>
          <Button variant="text" onClick={() => dialog.current?.close()}>Cancel</Button>
        </form>
      </dialog>
    </main>
  );
}
