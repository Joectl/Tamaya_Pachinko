import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tamaya Pachinko • Play online",
  description: "Play four Japanese-style pachinko cabinets in your browser. Launch virtual balls, share jackpots and invite a friend to a duel.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
