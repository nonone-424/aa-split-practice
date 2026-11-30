"use client";

import { useEffect, useState } from "react";
import "./splash.css";

/** Total time the overlay owns the screen, including the exit fade. */
export const SPLASH_MS = 1300;

/**
 * Cold-start animation: cream launch screen -> cobalt fill -> the receipt mark
 * springs in -> wordmark -> hand over to the app.
 *
 * It is mounted once in the root layout, so in-app navigation never replays it,
 * and iOS keeps the page alive when the app is backgrounded, so returning from
 * the app switcher does not replay it either.
 */
export function Splash() {
  const [mounted, setMounted] = useState(true);

  useEffect(() => {
    // Automated UI tests set this flag so the overlay never swallows a tap.
    if ((window as unknown as { __skipSplash?: boolean }).__skipSplash) {
      setMounted(false);
      return;
    }
    const timer = window.setTimeout(() => setMounted(false), SPLASH_MS + 80);
    return () => window.clearTimeout(timer);
  }, []);

  if (!mounted) return null;

  return (
    <div className="splash" aria-hidden="true">
      <span className="splash-fill" />
      <span className="splash-mark">
        <svg className="splash-mark-blue" viewBox="0 0 64 64" width="64" height="64">
          <path d="M20 12h24v40l-4-3-4 3-4-3-4 3-4-3-4 3V12Z" fill="var(--blue)" />
          <path d="M26 22h12M26 30h12M26 38h7" stroke="var(--paper)" strokeWidth="3" strokeLinecap="round" />
        </svg>
        <svg className="splash-mark-cream" viewBox="0 0 64 64" width="64" height="64">
          <path d="M20 12h24v40l-4-3-4 3-4-3-4 3-4-3-4 3V12Z" fill="var(--paper)" />
          <path d="M26 22h12M26 30h12M26 38h7" stroke="var(--blue)" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </span>
      <span className="splash-copy">
        <span className="splash-word">Table Split</span>
        <span className="splash-tag">Split the bill.</span>
      </span>
    </div>
  );
}
