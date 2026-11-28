"use client";

import { useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { ReceiptIllustration } from "../../../components/ReceiptIllustration";
import { BillHeader } from "../../../components/BillHeader";
import { Button } from "../../../components/Button";
import { isNativeApp, nativePhoto } from "../../../lib/native-photo";
import { fileToDataUrl } from "../../../lib/practice-room";
import { setPendingReceipt } from "../../../lib/pending-photo";
import "./retry.css";

export default function RetryScanPage() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");

  async function retake(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose a photo of the receipt.");
      return;
    }
    try { await review(file); } catch { setError("Could not read that photo. Try another one."); }
  }

  async function review(file: File) {
    setPendingReceipt({ dataUrl: await fileToDataUrl(file), name: file.name });
    router.push("/new/review");
  }

  async function openCamera() {
    if (!isNativeApp()) { input.current?.click(); return; }
    try { const file = await nativePhoto("camera"); if (file) await review(file); }
    catch { setError("Could not open the camera. Check permissions in Settings."); }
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
        <ReceiptIllustration />
      </div>
      <p className="retry-caption">Keep the receipt flat and well lit.</p>

      <div className="retry-footer">
        <input ref={input} type="file" accept="image/*" capture="environment" onChange={retake} hidden />
        <Button onClick={() => void openCamera()}>Retake photo</Button>
        <Button variant="secondary" onClick={() => router.push("/new/manual")}>Enter manually</Button>
        {error && <p className="error-message" role="alert">{error}</p>}
      </div>
    </main>
  );
}
