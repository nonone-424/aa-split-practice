import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { NativeFeedback } from "../components/NativeFeedback";

export const metadata: Metadata = {
  title: "Table Split",
  description: "Split a receipt with your friends.",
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
      <body><NativeFeedback />{children}</body>
    </html>
  );
}
