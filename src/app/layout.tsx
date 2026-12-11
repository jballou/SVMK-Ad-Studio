import type { Metadata } from "next";
import { Suspense } from "react";
import { MovedNotice } from "@/components/shell/MovedNotice";
import { StorageNotice } from "@/components/shell/StorageNotice";
import { AppShell } from "@/components/shell/AppShell";
import "./globals.css";
import "./skin-tile.css";

export const metadata: Metadata = {
  title: "Ad Studio",
  description: "Every SurveyMonkey paid ad in one place: preview it in each placement, track its performance, and see which concepts are winning.",
  openGraph: { title: "Ad Studio", siteName: "Ad Studio", type: "website" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-skin={process.env.NEXT_PUBLIC_SKIN ?? "tile"} className="h-full antialiased">
      <head>
        {/* National 2, the same face and files as Brand Creative Hub (declared in globals.css). */}
        <link rel="preload" as="font" type="font/woff2" crossOrigin="anonymous" href="https://prod.smassets.net/assets/static/fonts/national2/regular.woff2" />
        <link rel="preload" as="font" type="font/woff2" crossOrigin="anonymous" href="https://prod.smassets.net/assets/static/fonts/national2/bold.woff2" />
      </head>
      <body className="min-h-full">
        <AppShell>{children}</AppShell><MovedNotice /><Suspense fallback={null}><StorageNotice /></Suspense></body>
    </html>
  );
}
