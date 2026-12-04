"use client";

import { useEffect, useState } from "react";
import { BillHeader } from "../../../components/BillHeader";
import { Button } from "../../../components/Button";
import {
  memberUrl, loadBill, activeRoomCode,
} from "../../../lib/practice-room";
import { useRouter } from "next/navigation";
import { copyText } from "../../../lib/clipboard";
import { publishRoom } from "../../../lib/shared-room";
import { useResume } from "../../../lib/use-resume";
import { useCallback } from "react";
import "./invite.css";

export default function InvitePage() {
  const router = useRouter();
  const [payer, setPayer] = useState("Kai");
  const [roomCode, setRoomCode] = useState("");
  const [participates, setParticipates] = useState(false);
  const [roomLink, setRoomLink] = useState("");
  const [qrImage, setQrImage] = useState("");
  const [notice, setNotice] = useState("");
  const [showLink, setShowLink] = useState(false);
  const [members,setMembers] = useState<string[]>([]);
  const refresh = useCallback(()=>setMembers(loadBill(activeRoomCode())?.members.filter(m=>m.id!==loadBill(activeRoomCode())?.payer.memberId).map(m=>m.name) ?? []),[]);
  useEffect(refresh,[refresh]);
  useResume(refresh);

  const [attempt, retry] = useState(0);
  useEffect(() => {
    const bill = loadBill(activeRoomCode());
    if (!bill?.payer.name) return;
    setParticipates(Boolean(bill.payer.memberId));
    setPayer(bill.payer.name);
    setRoomCode(bill.roomCode);
    let active = true;
    setNotice("Preparing your invitation…");
    publishRoom(bill).then(async link => {
      if (!active) return;
      setRoomLink(link);
      setNotice("");
      // Loaded on demand: only this page needs the QR encoder.
      const { default: QRCode } = await import("qrcode");
      const image = await QRCode.toDataURL(link, { width:456, margin:4, color:{dark:"#111A3C",light:"#FFFFFF"} });
      if (active) setQrImage(image);
    }).catch(() => {
      if (active) setNotice("Could not prepare the invitation. Check your connection and try again.");
    });
    return () => { active = false; };
  }, [attempt]);

  function continueAsPayer() {
    const bill = loadBill(activeRoomCode());
    if (!bill) { router.push("/"); return; }
    router.push(memberUrl(bill.roomCode, bill.mode === "equal" || bill.settled ? "/share" : "/dishes"));
  }

  async function copyRoomLink() {
    if (!roomLink) return;
    const copied = await copyText(roomLink);
    setNotice(copied ? "Room link copied." : "Select the room link to copy it.");
    setShowLink(!copied);
  }

  async function shareRoomLink() {
    if (!roomLink) return;
    const message = `Join my Table Split room: ${roomLink}`;
    // Standalone iOS (Add to Home Screen) has no window to open, so lead with
    // the native share sheet and fall back to wa.me only inside a browser.
    if (navigator.share) {
      try { await navigator.share({ title: "Table Split", text: message }); return; } catch { return; }
    }
    const opened = window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
    if (!opened) {
      const copied = await copyText(roomLink);
      setNotice(copied ? "Link copied — paste it in WhatsApp." : "Select the room link to copy it.");
      setShowLink(!copied);
    }
  }

  return (
    <main className="invite-screen">
      <BillHeader
        backHref="/"
        backLabel="Back to home"
        navigationTitle={`Room ${roomCode}`}
        title="Invite friends"
        description={`Scan to join ${payer}’s table.`}

      />
      <section className="invitation-ticket" aria-label="Room invitation">
        <p className="invitation-label">Room code</p>
        <p className="invitation-code">{roomCode}</p>
        <div className="invitation-qr">
          {qrImage && <img src={qrImage} width={152} height={152} alt={`Scan to join room ${roomCode}`} />}
        </div>
      </section>
      <p className="notice">{members.length} joined{members.length ? ` · ${members.join(", ")}` : ""}</p>
      <div className="invite-actions">
        <Button onClick={shareRoomLink} disabled={!roomLink}>Share on WhatsApp</Button>
        <Button variant="secondary" onClick={copyRoomLink} disabled={!roomLink}>Copy room link</Button>
        {participates && <Button variant="text" className="invite-back" onClick={continueAsPayer}>My share of the bill</Button>}
        <Button variant="text" onClick={() => router.push(`/new/table?room=${roomCode}`)}>View table progress</Button>
        {!roomLink && <Button variant="text" onClick={() => retry(n => n+1)}>Retry invitation</Button>}
        {notice && <p className="notice" role="status">{notice}</p>}
        {showLink && <input className="invite-link" aria-label="Room link" value={roomLink} readOnly onFocus={event => event.target.select()} />}
      </div>
    </main>
  );
}
