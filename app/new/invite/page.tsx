"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { BillHeader } from "../../../components/BillHeader";
import { Button } from "../../../components/Button";
import {
  memberUrl, loadBill, activeRoomCode,
} from "../../../lib/practice-room";
import { useRouter } from "next/navigation";
import { copyText } from "../../../lib/clipboard";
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

  useEffect(() => {
    const bill = loadBill(activeRoomCode());
    if (!bill?.payer.name) return;
    setParticipates(Boolean(bill.payer.memberId));
    setPayer(bill.payer.name);
    setRoomCode(bill.roomCode);
    const link = new URL(memberUrl(bill.roomCode), window.location.origin).href;
    setRoomLink(link);
    let active = true;
    QRCode.toDataURL(link, {
      width: 456,
      margin: 4,
      errorCorrectionLevel: "M",
      color: { dark: "#111A3C", light: "#FFFFFF" },
    }).then(image => {
      if (active) setQrImage(image);
    }).catch(() => {
      if (active) setNotice("QR code unavailable. You can still copy the room link.");
    });
    return () => { active = false; };
  }, []);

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

  function shareRoomLink() {
    if (!roomLink) return;
    const message = `Join my Table Split room: ${roomLink}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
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
      <div className="invite-actions">
        <Button onClick={shareRoomLink} disabled={!roomLink}>Share on WhatsApp</Button>
        <Button variant="secondary" onClick={copyRoomLink} disabled={!roomLink}>Copy room link</Button>
        {participates && <Button variant="text" className="invite-back" onClick={continueAsPayer}>My share of the bill</Button>}
        <Button variant="text" onClick={() => router.push(`/new/table?room=${roomCode}`)}>View table progress</Button>
        {notice && <p className="notice" role="status">{notice}</p>}
        {showLink && <input className="invite-link" aria-label="Room link" value={roomLink} readOnly onFocus={event => event.target.select()} />}
      </div>
    </main>
  );
}
