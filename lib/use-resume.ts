"use client";

import { activeRoomCode } from "./practice-room";
import { shared, roomRequest } from "./shared-room";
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
    let stopped = false;
    let pending = false;
    const poll = async () => {
      const code = activeRoomCode();
      if (pending || document.hidden || !shared(code)) return;
      pending = true;
      try { await roomRequest(code); if (!stopped) refresh(); }
      catch (error) { if (!stopped) window.dispatchEvent(new CustomEvent("tablesplit-sync", {detail:{code,ok:false,status:(error as {status?:number})?.status}})); }
      finally { pending = false; }
    };
    void poll();
    const timer = window.setInterval(poll,2000);
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) refresh();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") {refresh();void poll();}
    };
    window.addEventListener("storage", refresh);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);
}
