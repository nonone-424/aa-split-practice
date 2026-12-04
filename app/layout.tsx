import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { NativeFeedback } from "../components/NativeFeedback";
import { Splash } from "../components/Splash";

export const metadata: Metadata = {
  title: "Table Split",
  description: "Split a receipt with your friends.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Table Split", statusBarStyle: "black-translucent" },
  icons: { apple: "/app-icon-192.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#FFFCF5",
  colorScheme: "light",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" style={{ colorScheme: "light" }}>
      <body><Splash /><NativeFeedback />{children}</body>
    </html>
  );
}
