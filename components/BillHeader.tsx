"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { lastRoomSync } from "../lib/shared-room";
import { activeRoomCode } from "../lib/practice-room";

export function BillHeader({ backHref, backLabel, title, description, navigationTitle = "New bill" }: {
  backHref: string;
  backLabel: string;
  title: string;
  description: string;
  navigationTitle?: string;
}) {
  const [syncMessage, setSyncMessage] = useState("");
  useEffect(() => {
    const update = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (!detail || detail.code !== activeRoomCode()) return;
      const last = lastRoomSync(detail.code);
      setSyncMessage(detail.ok ? "" : `${detail.status===404?"Room expired or unavailable.":detail.status===403?"Invitation unavailable.":detail.status>=500?"Server unavailable.":"Connection unavailable."} ${last ? `Last synced ${new Date(last).toLocaleTimeString()}.` : "Waiting to sync."}`);
    };
    window.addEventListener("tablesplit-sync",update);
    return () => window.removeEventListener("tablesplit-sync",update);
  }, []);
  return (
    <>
      <header className="bill-navigation">
        <Link href={backHref} className="bill-back" aria-label={backLabel}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
        </Link>
        <span>{navigationTitle}</span>
      </header>
      {syncMessage && <p className="sync-message" role="status">{syncMessage}</p>}
      <section className="bill-heading">
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </section>
    </>
  );
}
