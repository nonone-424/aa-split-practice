"use client";

import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { BillHeader } from "../../../components/BillHeader";
import { Button } from "../../../components/Button";
import { HomeIcon } from "../../../components/HomeIcons";
import { addMember, MEMBER_COLOURS, setCurrentMemberId, fileToDataUrl, loadBill, activeRoomCode, setRoomOwner, updateBill } from "../../../lib/practice-room";
import { isNativeApp, nativePhoto } from "../../../lib/native-photo";
import "./payer.css";

export default function PayerPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [participates, setParticipates] = useState(true);
  const [phone, setPhone] = useState("");
  const [qr, setQr] = useState<File | null>(null);
  const [existingQr, setExistingQr] = useState("");
  const [preview, setPreview] = useState("");
  const [previewFailed, setPreviewFailed] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [remember,setRemember] = useState(false);
  const [saved,setSaved] = useState<{name:string;phone:string;qrDataUrl:string}|null>(null);
  const [backHref, setBackHref] = useState("/new/review");
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {setSaved(JSON.parse(localStorage.getItem("tablesplit.payer-profile") || "null"));}catch{}
    if (window.location.search.includes("manual=1")) setBackHref("/new/manual");
    const bill = loadBill(activeRoomCode());
    if (!bill) return;
    if (bill.payer.name) { router.replace("/new/invite"); return; }
    setName(bill.payer.name);
    setPhone(bill.payer.phone);
    setExistingQr(bill.payer.qrDataUrl);
  }, [router]);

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
    acceptQr(file);
  }

  function acceptQr(file?: File | null) {
    if (!file) return;
    if (!file.type.startsWith("image/") || !file.size) {
      setError("Choose a valid image of your payment QR.");
      return;
    }
    setQr(file);
    setError("");
  }

  async function openQr() {
    if (!isNativeApp()) { fileInput.current?.click(); return; }
    try { acceptQr(await nativePhoto("gallery")); }
    catch { setError("Could not open your photos. Check permissions in Settings."); }
  }

  async function createRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) { setError("Enter your name."); return; }
    if (phone.trim() && !/^\+?[\d\s().-]{7,20}$/.test(phone.trim())) {
      setError("Enter a valid phone number.");
      return;
    }
    setError("");
    setSaving(true);
    let qrDataUrl = existingQr;
    if (qr) {
      try {
        qrDataUrl = await fileToDataUrl(qr);
      } catch {
        setError("That QR image could not be read. Try another photo.");
        setSaving(false);
        return;
      }
    }
    const code = activeRoomCode();
    const updated = updateBill(code, bill => {
      if (bill.payer.name || bill.settled) return bill;
      const member = participates ? addMember(bill, name, MEMBER_COLOURS[0].value) : null;
      if (member) setCurrentMemberId(code, member.id);
      bill.payer = { name: name.trim(), phone: phone.trim(), qrDataUrl, memberId: member?.id ?? null };
      return bill;
    });
    if (!updated) { setError("Start a bill first."); setSaving(false); return; }
    setRoomOwner(code);
    if(remember) {try{localStorage.setItem("tablesplit.payer-profile",JSON.stringify({name:name.trim(),phone:phone.trim(),qrDataUrl}));}catch{}}
    setSaving(false);
    router.push("/new/invite");
  }

  const qrSource = preview && !previewFailed ? preview : existingQr;
  const showQr = Boolean(qrSource);

  return (
    <main className="payer-screen">
      <BillHeader backHref={backHref} backLabel={backHref === "/new/manual" ? "Back to bill amount" : "Back to receipt review"} title="Who paid?" description="Friends will transfer their share to you." />
      <form className="payer-form" onSubmit={createRoom}>
        {saved&&<Button variant="secondary" onClick={()=>{setName(saved.name);setPhone(saved.phone);setExistingQr(saved.qrDataUrl);setQr(null);}}>Use saved payment details</Button>}
        <label className="payer-field">
          <span>Your name <small className="payer-required">Required</small></span>
          <input type="text" autoFocus enterKeyHint="next" value={name} autoComplete="name" maxLength={120} onChange={event => setName(event.target.value)} required />
        </label>
        <label className="payer-field">
          <span>Your phone number <small className="payer-optional">Optional</small></span>
          <input type="tel" value={phone} autoComplete="tel" onChange={event => setPhone(event.target.value)} />
        </label>
        <label><input type="checkbox" checked={participates} onChange={e => setParticipates(e.target.checked)} /> Include me in the split</label>
        <section className="payer-qr" aria-label="Payment QR">
          <h2>Payment QR</h2>
          <input ref={fileInput} type="file" accept="image/*" onChange={selectQr} hidden />
          <button type="button" className="payer-upload" onClick={() => void openQr()}>
            {showQr ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qrSource} alt="Selected payment QR" onError={() => setPreviewFailed(true)} />
                <span>Replace payment QR</span>
              </>
            ) : (
              <><HomeIcon name="upload" /><span>Upload payment QR</span></>
            )}
          </button>
        </section>
        <label><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)} /> Remember payment details on this device</label>
        {saved&&<Button variant="text" onClick={()=>{localStorage.removeItem("tablesplit.payer-profile");setSaved(null);}}>Forget saved details</Button>}
        <div className="payer-footer">
          {error && <p className="error-message" role="alert">{error}</p>}
          <Button type="submit" disabled={saving}>{saving ? "Creating room…" : "Create room"}</Button>
        </div>
      </form>
    </main>
  );
}
