"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BillHeader } from "../../components/BillHeader";
import { billTitle, listSettledBills } from "../../lib/bill-history";
import type { Bill } from "../../lib/bill";
import { rm } from "../../lib/money";
import "../new/table/summary/summary.css";
import "./history.css";

export default function HistoryPage() {
  const [bills, setBills] = useState<Bill[] | null>(null);
  useEffect(() => {
    const refresh = () => setBills(listSettledBills());
    refresh();
    window.addEventListener("pageshow", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  return <main className="summary-screen">
    <BillHeader backHref="/" backLabel="Back to home" title="Bill history" description="Settled bills saved on this device." />
    {bills?.length === 0 && <p className="summary-note">Your first settled bill will appear here.</p>}
    <ul className="history-list">{bills?.map(bill =>
      <li key={bill.roomCode}><Link href={`/history/record?room=${encodeURIComponent(bill.roomCode)}`}>
        <span><strong>{billTitle(bill)}</strong><small>{new Date(bill.createdAt).toLocaleDateString()} · Room {bill.roomCode}</small></span>
        <strong>{rm(bill.receiptTotalCents)} ›</strong>
      </Link></li>
    )}</ul>
  </main>;
}
