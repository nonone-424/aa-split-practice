"use client";

import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "../components/Button";
import { ReceiptIllustration } from "../components/ReceiptIllustration";
import { HomeIcon } from "../components/HomeIcons";
import { isNativeApp, nativePhoto } from "../lib/native-photo";
import type { Bill } from "../lib/bill";
import { billTitle, listSavedBills, paymentComplete } from "../lib/bill-history";
import { getCurrentMemberId, isRoomOwner, memberUrl, fileToDataUrl, SAMPLE_RECEIPT } from "../lib/practice-room";
import { money } from "../lib/money";
import { setPendingReceipt } from "../lib/pending-photo";
import { canReadReceipts, readNativeQr } from "../lib/receipt-ocr";
import { shared, roomRequest, roomOrigin } from "../lib/shared-room";
import { computeSplit } from "../lib/bill";

export default function HomePage() {
  const router = useRouter();
  const [ongoing, setOngoing] = useState<Bill[]>([]);
  useEffect(() => {
    const refresh = () => setOngoing(listSavedBills().filter(b => {
      if (!b.payer.name) return false;
      const me = b.members.find(m=>m.id===getCurrentMemberId(b.roomCode));
      if (isRoomOwner(b.roomCode)) return !b.settled || !paymentComplete(b) || b.members.some(m=>m.needsReview);
      return me && (!b.settled || me.needsReview || (!me.paid && (computeSplit(b).shares.find(s=>s.memberId===me.id)?.totalCents ?? 0)>0));
    }));
    refresh();
    let syncing = false;
    const sync = async () => {
      if (syncing || document.hidden) return;
      syncing = true;
      try {
        await Promise.allSettled(listSavedBills().filter(b => shared(b.roomCode) && Date.now() - b.createdAt < 7*86400000).map(b => roomRequest(b.roomCode)));
        refresh();
      } finally { syncing = false; }
    };
    void sync();
    const timer = window.setInterval(sync, 5000);
    window.addEventListener("pageshow",refresh);
    return () => { clearInterval(timer); window.removeEventListener("pageshow",refresh); };
  }, []);
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [previewFailed, setPreviewFailed] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [joinOpen,setJoinOpen] = useState(false);
  const [invite,setInvite] = useState("");
  const [web,setWeb] = useState(false);
  useEffect(()=>setWeb(!isNativeApp()),[]);
  function openSampleReceipt() {
    const receipt = SAMPLE_RECEIPT;
    sessionStorage.setItem("tablesplit.review-items",JSON.stringify({
      items:[...receipt.items,receipt.missingItem],
      amounts:{service:money(receipt.serviceCents),tax:money(receipt.sstCents),receipt:money(receipt.receiptTotalCents)},
      adjustment:"",sample:true,printed:receipt.receiptTotalCents,
    }));
    router.push("/new/review");
  }
  function join(value=invite) {
    try {
      const url = new URL(value.trim());
      const code = url.searchParams.get("room") || "";
      const key = new URLSearchParams(url.hash.slice(1)).get("invite") || "";
      if (!/^[A-F0-9]{8}$/.test(code) || !/^[a-f0-9]{48}$/.test(key) || url.origin !== roomOrigin(code)) throw new Error();
      router.push(memberUrl(code)+"#invite="+key);
    } catch { setError("Paste a valid Table Split invitation from your room server."); }
  }
  async function scanInvite() {
    try { const file=await nativePhoto("camera"); if(!file)return; const result=await readNativeQr(await fileToDataUrl(file)); join(result.value); } catch {setError("Could not read the invitation QR. Try again or paste the link.");}
  }

  useEffect(() => {
    if (!photo) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    setPreviewFailed(false);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    event.target.value = "";
    acceptPhoto(selected);
  }

  function acceptPhoto(selected?: File | null) {
    if (!selected) return;
    setNotice("");
    if (!selected.type.startsWith("image/") && !/\.(heic|heif)$/i.test(selected.name)) {
      setError("Choose a receipt image to continue.");
      return;
    }
    if (selected.size === 0) {
      setError("This image is empty. Please choose another photo.");
      return;
    }
    setError("");
    setPhoto(selected);
  }

  async function openPhoto(source: "camera" | "gallery") {
    if (!isNativeApp()) {
      (source === "camera" ? cameraInput : galleryInput).current?.click();
      return;
    }
    try { acceptPhoto(await nativePhoto(source)); }
    catch { setError("Could not open your camera or photos. Check permissions in Settings."); }
  }

  async function review() {
    if (!photo) return;
    try {
      const dataUrl = await fileToDataUrl(photo);
      setPendingReceipt({ dataUrl, name: photo.name });
    } catch {
      setError("That photo could not be read. Try another one.");
      return;
    }
    try { sessionStorage.removeItem("tablesplit.review-items"); } catch {}
    router.push("/new/review");
  }

  function clearPhoto() {
    setPhoto(null);
    setError("");
    setNotice("");
  }

  return (
    <main className="home">
      <header className="home-header">
        <HomeIcon name="receipt" />
        <span>Table Split</span>
        <Link className="home-history" href="/history">Bill history</Link>
      </header>

      {ongoing.map(b => <Link className="continue-room" key={b.roomCode} href={isRoomOwner(b.roomCode)
        ? `/new/table${b.settled ? "/summary" : ""}?room=${b.roomCode}`
        : memberUrl(b.roomCode,b.settled || b.mode === "equal" ? "/share" : "/dishes")}>
        <strong>Continue bill</strong><span>{billTitle(b)} · {b.settled ? "Transfers" : b.mode === "equal" ? "Open table" : "Picking dishes"} ›</span>
      </Link>)}
      <section className="intro">
        <h1>Split the<br />bill.</h1>
        <p>Snap a receipt. Pick what you ate.</p>
      </section>

      <div className="home-visual">
        {photo ? (
          <section className="photo-preview" aria-label="Selected receipt">
            {preview && !previewFailed ? (
              /* Local photographs use a temporary object URL. */
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="Your selected receipt" onError={() => setPreviewFailed(true)} />
            ) : (
              <div className="photo-fallback"><strong>Image selected</strong><span>{photo.name}</span></div>
            )}
            <button className="remove-photo" onClick={clearPhoto} aria-label="Remove selected receipt">×</button>
          </section>
        ) : <ReceiptIllustration />}
      </div>

      <div className="actions">
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" onChange={choosePhoto} hidden />
        <input ref={galleryInput} type="file" accept="image/*" onChange={choosePhoto} hidden />
        <Button onClick={() => void openPhoto("camera")}>
          <HomeIcon name="camera" /> Scan receipt
        </Button>
        <Button variant="secondary" onClick={() => void openPhoto("gallery")}>
          <HomeIcon name="upload" /> Upload a photo
        </Button>
        <Link href="/new/manual" className="button button--text" onClick={()=>sessionStorage.removeItem("tablesplit.manual-draft")}>Enter manually</Link>
        {web && <Button variant="text" onClick={openSampleReceipt}>Try a sample receipt</Button>}
        <Button variant="text" onClick={()=>{setJoinOpen(v=>!v); setError("");}}>Join a table</Button>
        {joinOpen && <><label className="manual-field">Invitation link<input className="join-link-input" value={invite} onChange={e=>setInvite(e.target.value)} inputMode="url" autoCapitalize="none" /></label><Button onClick={()=>join()}>Join table</Button>{canReadReceipts()&&<Button variant="secondary" onClick={scanInvite}>Scan invitation QR</Button>}</>}
        {photo && (
          <>
            <p className="selection-status" role="status">
              {canReadReceipts() ? "Receipt selected — reading the lines next." : "Receipt selected. Reading photos needs the iPhone app."}
            </p>
            <Button onClick={() => void review()}>Read this receipt</Button>
          </>
        )}
        {error && <p className="error-message" role="alert">{error}</p>}
        {notice && <p className="notice" role="status">{notice}</p>}
      </div>
    </main>
  );
}
