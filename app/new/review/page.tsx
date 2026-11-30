"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "../../../components/Button";
import { BillHeader } from "../../../components/BillHeader";
import type { BillItem } from "../../../lib/bill";
import { money, parseAmount } from "../../../lib/money";
import { canReadReceipts, readReceiptLines } from "../../../lib/receipt-ocr";
import { parseReceipt, rowsFromLines } from "../../../lib/receipt-parse";
import { takePendingReceipt } from "../../../lib/pending-photo";
import { applyReviewItems, SAMPLE_RECEIPT } from "../../../lib/practice-room";
import "./review.css";

type ReceiptItem = BillItem;
type Amounts = { service: string; tax: string; receipt: string };
const emptyAmounts = { service: "", tax: "", receipt: "" };
type Adjustment = "" | "equal" | "proportional";
type Draft = { items: ReceiptItem[]; amounts: Amounts; adjustment: Adjustment; sample: boolean; printed?: number | null };

export default function ReviewReceipt() {
  const router = useRouter();
  const [items, setItems] = useState<ReceiptItem[]>(SAMPLE_RECEIPT.items);
  const [amounts, setAmounts] = useState<Amounts>(emptyAmounts);
  const [adjustment, setAdjustment] = useState<Adjustment>("");
  const [sample, setSample] = useState(false);
  const [ready, setReady] = useState(false);
  const photo = useRef<ReturnType<typeof takePendingReceipt>>(null);
  const [reading, setReading] = useState(false);
  const [scanError, setScanError] = useState("");
  const [sawLines, setSawLines] = useState<string[]>([]);
  const [editing, setEditing] = useState<ReceiptItem | null>(null);
  const [name, setName] = useState("");
  const [quantity,setQuantity] = useState("1");
  const [price, setPrice] = useState("");
  const [printed, setPrinted] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [zoomed,setZoomed]=useState(false);

  const dialog = useRef<HTMLDialogElement>(null);

  const itemsTotal = items.reduce((sum, item) => sum + item.cents, 0);
  const service = parseAmount(amounts.service || "0");
  const tax = parseAmount(amounts.tax || "0");
  const listed = itemsTotal + (service ?? 0) + (tax ?? 0);
  const receipt = amounts.receipt ? parseAmount(amounts.receipt) : listed;
  const difference = (receipt ?? listed) - listed;
  const valid = ready && !reading && items.length > 0 && service !== null && tax !== null &&
    receipt !== null && receipt > 0 && itemsTotal > 0 && (!difference || Boolean(adjustment));

  useEffect(() => {
    photo.current ??= takePendingReceipt();
    const pending = photo.current;
    if (!pending) {
      const raw = sessionStorage.getItem("tablesplit.review-items");
      let draft: Draft | undefined;
      try { draft = raw ? JSON.parse(raw) : undefined; } catch {}
      if (draft?.amounts && Array.isArray(draft.items)) {
        setItems(draft.items);
        setAmounts(draft.amounts);
        setAdjustment(draft.adjustment);
        setSample(draft.sample);
        setPrinted(draft.printed ?? null);
      } else {
        if (Array.isArray(draft) && draft.every(item => typeof item?.name === "string" && Number.isSafeInteger(item.cents))) setItems(draft);
        setSample(true);
        setPrinted(SAMPLE_RECEIPT.receiptTotalCents);
        setAmounts({ service: money(SAMPLE_RECEIPT.serviceCents), tax: money(SAMPLE_RECEIPT.sstCents), receipt: money(SAMPLE_RECEIPT.receiptTotalCents) });
      }
      setReady(true);
      return;
    }
    setItems([]);
    setAmounts(emptyAmounts);
    setSample(false);
    if (!canReadReceipts()) {
      setScanError("Photo recognition is available in the iPhone app. Add the receipt items manually below.");
      setReady(true);
      return;
    }
    let active = true;
    setReading(true);
    readReceiptLines(pending.dataUrl).then(lines => {
      if (!active) return;
      const rows = rowsFromLines(lines);
      const parsed = parseReceipt(rows);
      setSawLines(rows.slice(0, 12).map(row => row.cells.map(cell => cell.text).join(" ")));
      setPrinted(parsed.totalCents);
      setItems(parsed.items);
      setAmounts({ service: money(parsed.serviceCents), tax: money(parsed.sstCents),
        receipt: parsed.totalCents === null ? "" : money(parsed.totalCents) });
      if (!parsed.items.length) setScanError("No priced items found. Add the items below or retake the photo.");
    }).catch(() => {
      if (active) setScanError("The photo could not be read. Add the items below or retake the photo.");
    }).finally(() => {
      if (active) { setReading(false); setReady(true); }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (ready) sessionStorage.setItem("tablesplit.review-items", JSON.stringify({ items, amounts, adjustment, sample, printed }));
  }, [ready, items, amounts, adjustment, sample, printed]);

  function openEditor(item?: ReceiptItem) {
    setEditing(item ?? null);
    setName(item?.name ?? "");
    setQuantity(String(item?.quantity ?? 1));
    setPrice(item ? money(item.cents) : "");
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
    const count = Number(quantity);
    if (!Number.isInteger(count) || count < 1 || count > 100) { setError("Enter 1 to 100 servings."); return; }
    const item = { quantity:count, id: editing?.id ?? `item-${crypto.randomUUID()}`, name: name.trim(), cents: Math.round(amount * 100) };
    setAdjustment("");
    setItems(current => editing ? current.map(row => row.id === editing.id ? item : row) : [...current, item]);
    dialog.current?.close();
  }

  function continueReview() {
    if (!valid || receipt === null || service === null || tax === null) return;
    applyReviewItems(items, { serviceCents: service, sstCents: tax, receiptTotalCents: receipt }, difference && adjustment ? adjustment : undefined);
    router.push("/new/payer");
  }

  return (
    <main className="review-screen">
      <BillHeader backHref="/" backLabel="Back to home" title="Review receipt" description="Check the items before you split." />

      {reading ? (
        <p className="review-sample">Reading your photo — this happens on the phone, no upload.</p>
      ) : !sample ? (
        <p className="review-sample review-sample--scan">Check each line against your receipt.</p>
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
      {photo.current && <details className="receipt-original"><summary>View original receipt</summary><button className="button button--text" onClick={()=>setZoomed(v=>!v)}>{zoomed?"Fit receipt":"Zoom receipt"}</button><div className="receipt-scroll"><img style={{width:zoomed?"200%":"100%",maxWidth:"none"}} src={photo.current.dataUrl} alt="Original receipt" /></div></details>}

      <section className="review-items" aria-label="Receipt items">
        {items.map(item => (
          <div className="review-item" key={item.id}>
            <span>{item.name}{item.quantity !== undefined && item.unitCents !== undefined && item.quantity * item.unitCents !== item.cents &&
              <small className="review-warning">Check: {item.quantity} × {money(item.unitCents)} ≠ {money(item.cents)}</small>}</span>
            <span className="review-item-price">{money(item.cents)}</span>
            <button type="button" className="review-edit" aria-label={`Edit ${item.name}`} onClick={() => openEditor(item)}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m16 4 4 4M4 20l4-1L21 6l-4-4L4 15l-1 5Z" /></svg>
            </button>
          </div>
        ))}
        <Button variant="secondary" className="review-add" onClick={() => openEditor()}>+ Add item</Button>
      </section>

      <div className="review-charges">
        {([["service", "Service charge"], ["tax", "SST"], ["receipt", "Receipt / confirmed paid total"]] as const).map(([key, label]) => (
          <label key={key}>{label}<input inputMode="decimal" placeholder={key === "receipt" ? "Optional" : "0.00"}
            value={amounts[key]} onChange={e => { setAmounts({ ...amounts, [key]: e.target.value }); setAdjustment(""); }} /></label>
        ))}
      </div>
      {printed !== null && printed !== receipt && <p>Printed receipt total: {money(printed)}</p>}
      <div className="review-total"><span>Item and fee total</span><strong>{money(listed)}</strong></div>
      {difference !== 0 && <fieldset className="review-adjustment">
        <legend>Receipt difference: {money(difference)}</legend>
        <p>Check the highlighted lines and the amount paid. If the paid total is correct, choose how to share the difference.</p>
        {(["proportional", ...(difference > 0 ? ["equal"] as const : [])] as const).map(mode =>
          <label key={mode}><input type="radio" checked={adjustment === mode} onChange={() => setAdjustment(mode)} /> {mode === "equal" ? "Split equally among participants" : "In proportion to each person’s share"}</label>)}
      </fieldset>}
      <div className="review-footer">
        <p className="review-fallback">
          Wrong photo? <Link href="/new/retry">Take another photo</Link> or <Link href="/new/manual">enter the bill manually</Link>.
        </p>
        <Button onClick={continueReview} disabled={!valid}>Continue</Button>

      </div>

      <dialog ref={dialog} className="receipt-editor">
        <form onSubmit={saveItem}>
          <h2>{editing ? "Edit item" : "Add item"}</h2>
          <label>Item name<input autoFocus value={name} onChange={e => setName(e.target.value)} required /></label>
          <label>Line total (RM)<input inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} required /></label>
          <label>Servings<input type="number" min="1" max="100" value={quantity} onChange={e=>setQuantity(e.target.value)} required /></label>
          {error && <p className="error-message" role="alert">{error}</p>}
          <Button type="submit">Save item</Button>
          {editing && <Button variant="text" onClick={() => { setItems(rows => rows.filter(row => row.id !== editing.id)); setAdjustment(""); dialog.current?.close(); }}>Remove item</Button>}
          <Button variant="text" onClick={() => dialog.current?.close()}>Cancel</Button>
        </form>
      </dialog>
    </main>
  );
}
