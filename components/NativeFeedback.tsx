"use client";

import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle } from "@capacitor/haptics";

export function NativeFeedback() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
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
  }, []);
  return null;
}
