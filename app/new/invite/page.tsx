"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { BillHeader } from "../../../components/BillHeader";
import { Button } from "../../../components/Button";
import {
  addMember, loadBill, MEMBER_COLOURS, PRACTICE_ROOM_CODE, saveBill, setCurrentMemberId,
} from "../../../lib/practice-room";
import { useRouter } from "next/navigation";
import "./invite.css";

export default function InvitePage() {
  const router = useRouter();
  const [payer, setPayer] = useState("Kai");
  const [roomCode, setRoomCode] = useState(PRACTICE_ROOM_CODE);
  const [roomLink, setRoomLink] = useState("");
  const [qrImage, setQrImage] = useState("");
  const [notice, setNotice] = useState("");
  const [showLink, setShowLink] = useState(false);

  useEffect(() => {
    const bill = loadBill(PRACTICE_ROOM_CODE);
    if (bill) {
      setPayer(bill.payer.name || "Kai");
      setRoomCode(bill.roomCode);
    }
    const link = new URL(`/b/${PRACTICE_ROOM_CODE}`, window.location.origin).href;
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
    const bill = loadBill(PRACTICE_ROOM_CODE);
    if (!bill) { router.push("/"); return; }
    const name = bill.payer.name.trim() || "Payer";
    const member = addMember(bill, name, MEMBER_COLOURS[0].value);
    saveBill(bill);
    setCurrentMemberId(bill.roomCode, member.id);
    router.push(bill.mode === "equal" ? `/b/${bill.roomCode}/share` : `/b/${bill.roomCode}/dishes`);
  }

  async function copyRoomLink() {
    if (!roomLink) return;
    try {
      await navigator.clipboard.writeText(roomLink);
      setNotice("Room link copied.");
      setShowLink(false);
    } catch {
      setShowLink(true);
      setNotice("Select the room link to copy it.");
    }
  }

  function shareRoomLink() {
    if (!roomLink) return;
    const message = `Join my Table Split room: ${roomLink}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
  }

  return (
    <main className="invite-screen">
      <BillHeader
        backHref="/new/payer"
        backLabel="Back to payer details"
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
        <Button variant="text" className="invite-back" onClick={continueAsPayer}>I’m at this table</Button>
        <Button variant="text" onClick={() => router.push("/new/table")}>View table progress</Button>
        {notice && <p className="notice" role="status">{notice}</p>}
        {showLink && <input className="invite-link" aria-label="Room link" value={roomLink} readOnly onFocus={event => event.target.select()} />}
      </div>
    </main>
  );
}
