import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NetMind — Live Network Intelligence",
  description:
    "Zero-assumption real-time network personality modeling. Captures, analyzes, and visualizes network behavior using online learning.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <style>{`
          @keyframes skeleton-shimmer {
            0% { background-position: 200% 0; }
            100% { background-position: -200% 0; }
          }
        `}</style>
      </head>
      <body>{children}</body>
    </html>
  );
}
