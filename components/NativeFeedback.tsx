"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { memberUrl } from "../lib/practice-room";
import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle } from "@capacitor/haptics";

export function NativeFeedback() {
  const router = useRouter();
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const invitedRoom = new URLSearchParams(location.search).get("join");
    if (invitedRoom && /^[A-F0-9]{8}$/.test(invitedRoom)) router.replace(memberUrl(invitedRoom) + location.hash);
    document.documentElement.classList.add("native-app");
    const tap = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const control = target?.closest("button:not(:disabled), a.button, .bill-back, .claim-item, .join-colour");
      if (control) void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
    };
    document.addEventListener("click", tap, true);
    return () => {
      document.removeEventListener("click", tap, true);
      document.documentElement.classList.remove("native-app");
    };
  }, [router]);
  return null;
}
