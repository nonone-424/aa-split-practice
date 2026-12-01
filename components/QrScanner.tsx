"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "./Button";
import "./qr-scanner.css";

type BarcodeDetectorLike = { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> };
type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

/**
 * Cross-platform invitation QR scanning: every browser with a camera, desktop
 * included. Uses the standard getUserMedia + BarcodeDetector APIs; the iOS
 * native plugin path stays in the page that mounts this component.
 */
export function QrScanner({ onResult, onCancel }: { onResult: (link: string) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const stopped = useRef(false);
  const [error, setError] = useState("");

  const stop = useCallback(() => {
    stopped.current = true;
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
  }, []);

  const fail = useCallback((message: string) => {
    stop();
    setError(message);
  }, [stop]);

  useEffect(() => {
    let raf = 0;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return fail("This browser cannot open the camera. Paste the invitation link instead.");
      const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
      if (!Detector) return fail("This browser cannot scan QR codes. Paste the invitation link instead.");
      try {
        stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      } catch {
        return fail("Camera access was denied. Allow the camera, or paste the invitation link instead.");
      }
      const detector = new Detector({ formats: ["qr_code"] });
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (video.current) {
        video.current.srcObject = stream.current;
        await video.current.play().catch(() => {});
      }
      const tick = async () => {
        if (stopped.current || !video.current || !context) return;
        const frame = video.current;
        if (frame.readyState >= 2 && frame.videoWidth) {
          canvas.width = frame.videoWidth;
          canvas.height = frame.videoHeight;
          context.drawImage(frame, 0, 0);
          try {
            const hit = (await detector.detect(canvas)).find(code => /^https?:\/\//i.test(code.rawValue));
            if (hit) { stop(); onResult(hit.rawValue); return; }
          } catch { // a failed frame is not fatal; keep scanning
          }
        }
        raf = requestAnimationFrame(() => void tick());
      };
      void tick();
    })();
    return () => { cancelAnimationFrame(raf); stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="qr-scanner" role="dialog" aria-label="Scan invitation QR">
      {error ? (
        <>
          <p className="qr-scanner-error" role="alert">{error}</p>
          <Button variant="secondary" onClick={onCancel}>Back</Button>
        </>
      ) : (
        <>
          <video ref={video} className="qr-scanner-video" muted playsInline aria-label="Camera view" />
          <p className="qr-scanner-hint" role="status">Point the camera at the invitation QR.</p>
          <Button variant="secondary" onClick={() => { stop(); onCancel(); }}>Cancel</Button>
        </>
      )}
    </div>
  );
}
