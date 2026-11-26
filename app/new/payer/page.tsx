"use client";

import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { BillHeader } from "../../../components/BillHeader";
import { Button } from "../../../components/Button";
import { HomeIcon } from "../../../components/HomeIcons";
import { getPayerDraft, savePayerDraft } from "../../../lib/practice-room";
import "./payer.css";

export default function PayerPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [qr, setQr] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [previewFailed, setPreviewFailed] = useState(false);
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const draft = getPayerDraft();
    if (!draft) return;
    setName(draft.name);
    setPhone(draft.phone);
    setQr(draft.qr);
  }, []);

  useEffect(() => {
    if (!qr) { setPreview(""); return; }
    const url = URL.createObjectURL(qr);
    setPreview(url);
    setPreviewFailed(false);
    return () => URL.revokeObjectURL(url);
  }, [qr]);

  function selectQr(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/") || !file.size) {
      setError("Choose a valid image of your payment QR.");
      return;
    }
    setQr(file);
    setError("");
  }

  function createRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) { setError("Enter your name."); return; }
    if (phone.trim() && !/^\+?[\d\s().-]{7,20}$/.test(phone.trim())) {
      setError("Enter a valid phone number.");
      return;
    }
    setError("");
    savePayerDraft({ name: name.trim(), phone: phone.trim(), qr });
    router.push("/new/invite");
  }

  return (
    <main className="payer-screen">
      <BillHeader backHref="/new/review" backLabel="Back to receipt review" title="Who paid?" description="Friends will transfer their share to you." />
      <form className="payer-form" onSubmit={createRoom}>
        <label className="payer-field">
          <span>Your name</span>
          <input type="text" value={name} placeholder="Kai" autoComplete="name" onChange={event => setName(event.target.value)} required />
        </label>
        <label className="payer-field">
          <span>Your phone number</span>
          <input type="tel" value={phone} placeholder="010 ••• 0188" autoComplete="tel" onChange={event => setPhone(event.target.value)} />
        </label>
        <section className="payer-qr" aria-label="Payment QR">
          <h2>Payment QR</h2>
          <input ref={fileInput} type="file" accept="image/*" onChange={selectQr} hidden />
          <button type="button" className="payer-upload" onClick={() => fileInput.current?.click()}>
            {qr ? (
              <>
                {preview && !previewFailed ? <img src={preview} alt="Selected payment QR" onError={() => setPreviewFailed(true)} /> : <span>{qr.name}</span>}
                <span>Replace payment QR</span>
              </>
            ) : (
              <><HomeIcon name="upload" /><span>Upload payment QR</span></>
            )}
          </button>
        </section>
        <div className="payer-footer">
          {error && <p className="error-message" role="alert">{error}</p>}
          <Button type="submit">Create room</Button>
        </div>
      </form>
    </main>
  );
}
