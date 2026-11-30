import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { NativeFeedback } from "../components/NativeFeedback";
import { Splash } from "../components/Splash";

export const metadata: Metadata = {
  title: "AA",
  description: "Split a receipt with your friends.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "AA", statusBarStyle: "default" },
  icons: { apple: "/app-icon-192.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#FFFCF5",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body><Splash /><NativeFeedback />{children}</body>
    </html>
  );
}
