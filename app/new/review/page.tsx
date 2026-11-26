"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "../../../components/Button";
import { BillHeader } from "../../../components/BillHeader";
import type { BillItem } from "../../../lib/bill";
import { money } from "../../../lib/money";
import { canReadReceipts, readReceiptLines } from "../../../lib/receipt-ocr";
import { parseReceipt, rowsFromLines } from "../../../lib/receipt-parse";
import { takePendingReceipt } from "../../../lib/pending-photo";
import { applyReviewItems, PRACTICE_ROOM_CODE, SAMPLE_RECEIPT, UNSCANNED_ITEM_ID } from "../../../lib/practice-room";
import "./review.css";

type ReceiptItem = BillItem;
type Charges = { serviceCents: number; sstCents: number; receiptTotalCents: number };

const SAMPLE_CHARGES: Charges = {
  serviceCents: SAMPLE_RECEIPT.serviceCents,
  sstCents: SAMPLE_RECEIPT.sstCents,
  receiptTotalCents: SAMPLE_RECEIPT.receiptTotalCents,
};

export default function ReviewReceipt() {
  const router = useRouter();
  const [items, setItems] = useState<ReceiptItem[]>(SAMPLE_RECEIPT.items);
  const [charges, setCharges] = useState<Charges>(SAMPLE_CHARGES);
  const [source, setSource] = useState<"sample" | "scan">("sample");
  const [reading, setReading] = useState(false);
  const [scanError, setScanError] = useState("");
  const [sawLines, setSawLines] = useState<string[]>([]);
  const [editing, setEditing] = useState<ReceiptItem | null>(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const nextId = useRef(SAMPLE_RECEIPT.items.length + 5);
  const dialog = useRef<HTMLDialogElement>(null);

  const rounding = 0;
  const itemsTotal = items.reduce((sum, item) => sum + item.cents, 0) + charges.serviceCents + charges.sstCents + rounding;
  const difference = charges.receiptTotalCents - itemsTotal;

  useEffect(() => {
    const draft = readDraft();
    if (draft) {
      setItems(draft);
      nextId.current = draft.reduce((max, item) => Math.max(max, Number(item.id.replace(/\D/g, "")) || 0), 0) + 1;
      return;
    }
    const pending = takePendingReceipt();
    if (!pending) return;
    if (!canReadReceipts()) {
      setScanError("Reading a photo works in the iPhone app. This preview keeps the sample receipt.");
      return;
    }
    let active = true;
    setReading(true);
    (async () => {
      try {
        const lines = await readReceiptLines(pending.dataUrl);
        setSawLines(rowsFromLines(lines).slice(0, 12));
        const parsed = parseReceipt(rowsFromLines(lines));
        if (!active) return;
        if (parsed.items.length === 0) {
          setItems([]);
          setCharges({ serviceCents: parsed.serviceCents, sstCents: parsed.sstCents, receiptTotalCents: parsed.totalCents ?? 0 });
          setScanError(
            lines.length === 0
              ? "The phone could not read any text on that photo. Try a straighter, brighter shot."
              : `Read ${lines.length} text blocks but found no prices. Add the lines below or retake the photo.`,
          );
          return;
        }
        setItems(parsed.items);
        setCharges({
          serviceCents: parsed.serviceCents,
          sstCents: parsed.sstCents,
          receiptTotalCents: parsed.totalCents ?? 0,
        });
        setSource("scan");
        nextId.current = parsed.items.length + 1;
      } catch {
        if (active) setScanError("Something went wrong while reading the photo. You can add the items manually.");
      } finally {
        if (active) setReading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  function readDraft(): ReceiptItem[] | null {
    try {
      const saved = sessionStorage.getItem("tablesplit.review-items");
      if (!saved) return null;
      const draft = JSON.parse(saved) as ReceiptItem[];
      if (!Array.isArray(draft)) return null;
      if (!draft.every(item => typeof item.id === "string" && typeof item.name === "string" && Number.isSafeInteger(item.cents) && item.cents >= 0)) return null;
      return draft;
    } catch {
      return null;
    }
  }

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
    if (items.length === 0) {
      setNotice("Add at least one item before continuing.");
      return;
    }
    try {
      sessionStorage.setItem("tablesplit.review-items", JSON.stringify(items));
    } catch {
      // Navigation still works in browsers that disable session storage.
    }
    // A shortfall becomes a real line that the payer owns; an over-count is a
    // discount on the payer's share.
    const billed = difference > 0
      ? [...items, { id: UNSCANNED_ITEM_ID, name: "Unscanned line", cents: difference }]
      : items;
    applyReviewItems(billed, PRACTICE_ROOM_CODE, difference < 0 ? difference : 0, charges);
    router.push("/new/payer");
  }

  return (
    <main className="review-screen">
      <BillHeader backHref="/" backLabel="Back to home" title="Review receipt" description="Check the items before you split." />

      {reading ? (
        <p className="review-sample">Reading your photo — this happens on the phone, no upload.</p>
      ) : source === "scan" ? (
        <p className="review-sample review-sample--scan">Read from your photo. Fix anything that looks wrong.</p>
      ) : (
        <p className="review-sample">Sample receipt — take a photo in the iPhone app to read a real one.</p>
      )}

      {scanError && (
        <div className="review-scan-error" role="alert">
          <p>{scanError}</p>
          {sawLines.length > 0 && (
            <details>
              <summary>What the phone saw</summary>
              <ol>
                {sawLines.map((line, index) => <li key={index}>{line}</li>)}
              </ol>
            </details>
          )}
        </div>
      )}

      <div className={`review-status ${difference === 0 && items.length > 0 ? "review-status--matched" : ""}`} role="status">
        {difference === 0 && items.length > 0 ? (
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg>
        ) : (
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3 2 21h20L12 3Z" /><path d="M12 9v4m0 4h.01" /></svg>
        )}
        <span className="review-status-text">
          {items.length === 0
            ? "No items yet"
            : difference === 0
              ? "Receipt total matches"
              : `RM ${money(Math.abs(difference))} difference`}
          <small>
            {items.length === 0
              ? "Add the lines from your receipt below."
              : difference === 0
                ? `Items and charges add up to RM ${money(charges.receiptTotalCents)}.`
                : difference > 0
                  ? `Items add up to RM ${money(itemsTotal)}, the receipt says RM ${money(charges.receiptTotalCents)}. Continue keeps a ${money(difference)} “Unscanned line” on the payer’s share.`
                  : `Items add up to RM ${money(itemsTotal)}, more than the receipt total RM ${money(charges.receiptTotalCents)}. Continue takes ${money(Math.abs(difference))} off the payer’s share.`}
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
        <div><dt>Service charge</dt><dd>{money(charges.serviceCents)}</dd></div>
        <div><dt>SST</dt><dd>{money(charges.sstCents)}</dd></div>
        <div><dt>Rounding</dt><dd>{money(rounding)}</dd></div>
      </dl>

      <div className="review-total"><span>Receipt total</span><strong>RM {money(charges.receiptTotalCents)}</strong></div>
      <div className="review-footer">
        {difference !== 0 && items.length > 0 && (
          <p className="review-fallback">
            Wrong photo? <Link href="/new/retry">Take another photo</Link> or <Link href="/new/manual">enter the bill manually</Link>.
          </p>
        )}
        <Button onClick={continueReview} disabled={reading || items.length === 0}>Continue</Button>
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
