import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BossMillan25 — Deriv Signal Platform",
  description: "Real-time digit analysis and trading signals for Deriv synthetic indices.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
