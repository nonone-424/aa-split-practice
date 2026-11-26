"use client";

import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import Link from "next/link";
import { Button } from "../components/Button";
import { ReceiptIllustration } from "../components/ReceiptIllustration";
import { HomeIcon } from "../components/HomeIcons";

export default function HomePage() {
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [previewFailed, setPreviewFailed] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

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
      </header>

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
        <Button onClick={() => cameraInput.current?.click()}>
          <HomeIcon name="camera" /> Scan receipt
        </Button>
        <Button variant="secondary" onClick={() => galleryInput.current?.click()}>
          <HomeIcon name="upload" /> Upload a photo
        </Button>
        <Button variant="text" onClick={() => setNotice("Manual bill entry will be available in the next screen.")}>
          Enter manually
        </Button>
        {photo && (
          <>
            <p className="selection-status" role="status">Receipt selected. Review currently uses sample data until scanning is connected.</p>
            <Link href="/new/review" className="button button--primary" onClick={() => {
              try { sessionStorage.removeItem("tablesplit.review-items"); } catch {}
            }}>Review sample receipt</Link>
          </>
        )}
        {error && <p className="error-message" role="alert">{error}</p>}
        {notice && <p className="notice" role="status">{notice}</p>}
      </div>
    </main>
  );
}
