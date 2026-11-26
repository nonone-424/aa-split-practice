"use client";

import { useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { BillHeader } from "../../../components/BillHeader";
import { Button } from "../../../components/Button";
import "./retry.css";

export default function RetryScanPage() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");

  function retake(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose a photo of the receipt.");
      return;
    }
    // Recognition is not connected yet, so a fresh photo continues to the review screen.
    router.push("/new/review");
  }

  return (
    <main className="retry-screen">
      <BillHeader
        backHref="/"
        backLabel="Back to home"
        navigationTitle="Scan receipt"
        title="Try another photo"
        description="We couldn’t read the item prices."
      />

      <div className="retry-artwork">
        <Image src="/home-hero.jpg" alt="" width={392} height={344} unoptimized />
      </div>
      <p className="retry-caption">Keep the receipt flat and well lit.</p>

      <div className="retry-footer">
        <input ref={input} type="file" accept="image/*" capture="environment" onChange={retake} hidden />
        <Button onClick={() => input.current?.click()}>Retake photo</Button>
        <Button variant="secondary" onClick={() => router.push("/new/manual")}>Enter manually</Button>
        {error && <p className="error-message" role="alert">{error}</p>}
      </div>
    </main>
  );
}
