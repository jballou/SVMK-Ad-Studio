import type { Metadata } from "next";
import { AppShell } from "@/components/shell/AppShell";
import "./globals.css";

const NEW_URL = "https://svmk-ad-studio-ashy.vercel.app";

export const metadata: Metadata = {
  title: "Ad Studio",
  description: "Every SurveyMonkey paid ad in one place: preview it in each placement, track its performance, and see which concepts are winning.",
  openGraph: { title: "Ad Studio", siteName: "Ad Studio", type: "website" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <head>
        {/* National 2, the same face and files as Brand Creative Hub (declared in globals.css). */}
        <link rel="preload" as="font" type="font/woff2" crossOrigin="anonymous" href="https://prod.smassets.net/assets/static/fonts/national2/regular.woff2" />
        <link rel="preload" as="font" type="font/woff2" crossOrigin="anonymous" href="https://prod.smassets.net/assets/static/fonts/national2/bold.woff2" />
      </head>
      <body className="min-h-full">
        <p role="status" className="bg-ink px-4 py-2 text-center text-sm text-white">Ad Studio has moved. <a href={NEW_URL} className="font-medium underline">Continue at svmk-ad-studio-ashy.vercel.app</a></p>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
