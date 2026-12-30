import type { Metadata, Viewport } from "next";

import { SiteFooter } from "@/components/layout/SiteFooter";
import { TrailRecorder } from "@/components/navigation/TrailRecorder";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { publicEnv } from "@/lib/env.public";
import {
  siteName,
  siteOgDescription,
  siteDescription,
  siteOrigin,
  siteTitle,
  themeColor,
} from "@/lib/site";
import { themeScript } from "@/lib/ui/theme";

import "./fonts/wanted-sans.css";
import "./globals.css";

export const metadata: Metadata = {
  // Every Vercel build (production and previews) names aiku.kr, so search
  // results and link previews never show a vercel.app address.
  metadataBase: new URL(process.env.VERCEL ? siteOrigin : publicEnv.siteUrl),
  title: { default: siteTitle, template: `%s | ${siteName}` },
  description: siteDescription,
  // Icons are the app/ files favicon.ico (16, 32, 48), icon.png (192) and
  // apple-icon.png (180), which Next.js links itself.
  openGraph: {
    type: "website",
    siteName,
    title: siteTitle,
    description: siteOgDescription,
    images: [{ url: "/assets/aiku-symbol-square.png", width: 512, height: 512 }],
  },
};

export const viewport: Viewport = {
  themeColor,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The inline script puts the visitor's theme on <html> before the first
    // paint; suppressHydrationWarning lets React keep that attribute.
    <html lang="ko" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      {/* A column at least one screen tall, so the footer sits at the bottom on short pages. */}
      <body className="flex min-h-dvh flex-col">
        <TrailRecorder />
        <SiteHeader />
        {/* Whatever a page holds, it never makes the page wider than the screen. */}
        <main className="flex-1 overflow-x-clip">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
