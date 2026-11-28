"use client";

import { useEffect } from "react";

/**
 * Re-runs `refresh` whenever the page comes back to life.
 *
 * iOS restores a whole page from the back/forward cache or from a suspended
 * WKWebView without re-running React effects, so screens that read the saved
 * bill kept showing the state from before the user left. This keeps them honest.
 */
export function useResume(refresh: () => void) {
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) refresh();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("storage", refresh);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);
}
