import type { Metadata } from "next";
import { IBM_Plex_Sans_Hebrew } from "next/font/google";
import "./globals.css";

const plexHebrew = IBM_Plex_Sans_Hebrew({
  subsets: ["hebrew", "latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-hebrew",
  display: "swap",
});

export const metadata: Metadata = {
  title: "הערכת שווי נכס",
  description:
    "הזינו כתובת וקבלו הערכת שווי מבוססת עסקאות אחרונות בגוש, עם הסבר בעברית.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html dir="rtl" lang="he" className={`${plexHebrew.variable} overflow-x-clip`}>
      <body className="min-h-dvh overflow-x-clip bg-background text-foreground antialiased">
        {children}
      </body>
    </html>
  );
}
