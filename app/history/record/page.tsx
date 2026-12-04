"use client";

import { useCallback, useEffect, useState } from "react";
import { BillHeader } from "../../../components/BillHeader";
import { SavedBillDetails, ShareBillBreakdown } from "../../../components/SavedBillDetails";
import type { Bill } from "../../../lib/bill";
import { billTitle } from "../../../lib/bill-history";
import { loadBill } from "../../../lib/practice-room";
import { useResume } from "../../../lib/use-resume";

export default function BillRecord() {
  const [bill,setBill] = useState<Bill | null | undefined>(undefined);
  const refresh = useCallback(() => {
    const room = new URLSearchParams(location.search).get("room");
    const saved = room ? loadBill(room) : null;
    setBill(saved?.settled ? saved : null);
  }, []);
  useEffect(refresh,[refresh]);
  useResume(refresh, false);
  return <main className="summary-screen">
    <BillHeader backHref="/history" backLabel="Back to bill history" title={bill ? billTitle(bill) : "Bill record"}
      description={bill ? new Date(bill.createdAt).toLocaleDateString() + " · Room " + bill.roomCode : ""} />
    {bill === null && <p>No saved record for this bill on this device.</p>}
    {bill && <><SavedBillDetails bill={bill}/><div className="summary-footer"><ShareBillBreakdown bill={bill}/></div></>}
  </main>;
}
