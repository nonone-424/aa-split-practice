"use client";

import { useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { Button } from "../../../components/Button";
import "./review.css";

type ReceiptItem = { id: number; name: string; cents: number };

const sampleItems: ReceiptItem[] = [
  { id: 1, name: "Nasi lemak", cents: 1200 },
  { id: 2, name: "Mee goreng", cents: 1000 },
  { id: 3, name: "Satay", cents: 1000 },
];
const serviceCharge = 360;
const sst = 216;
const rounding = 0;
const receiptTotal = 4176;
const money = (cents: number) => (cents / 100).toFixed(2);

export default function ReviewReceipt() {
  const [items, setItems] = useState(sampleItems);
  const [editing, setEditing] = useState<ReceiptItem | null>(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const nextId = useRef(4);
  const dialog = useRef<HTMLDialogElement>(null);
  const difference = receiptTotal - (items.reduce((sum, item) => sum + item.cents, 0) + serviceCharge + sst + rounding);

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
    const item = { id: editing?.id ?? nextId.current++, name: name.trim(), cents: Math.round(amount * 100) };
    setItems(current => editing ? current.map(row => row.id === editing.id ? item : row) : [...current, item]);
    dialog.current?.close();
  }

  function continueReview() {
    setNotice(difference === 0 ? "Receipt checked. Payer details will be available in the next screen." : "Check the receipt and correct the difference before continuing.");
  }

  return (
    <main className="review-screen">
      <header className="review-navigation">
        <Link href="/" className="review-back" aria-label="Back to home">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
        </Link>
        <span>New bill</span>
      </header>

      <section className="review-heading">
        <h1>Review receipt</h1>
        <p>AI scanned your receipt. Check the details.</p>
      </section>

      <div className={`review-status ${difference === 0 ? "review-status--matched" : ""}`} role="status">
        {difference === 0 ? (
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg>
        ) : (
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3 2 21h20L12 3Z" /><path d="M12 9v4m0 4h.01" /></svg>
        )}
        {difference === 0 ? "Receipt total matches" : `RM ${money(Math.abs(difference))} difference`}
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
