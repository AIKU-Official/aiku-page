import type { Metadata, Viewport } from "next";

import { SiteFooter } from "@/components/layout/SiteFooter";
import { TrailRecorder } from "@/components/navigation/TrailRecorder";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { publicEnv } from "@/lib/env.public";
import { siteName, siteOgDescription, siteDescription, siteTitle, themeColor } from "@/lib/site";
import { themeScript } from "@/lib/ui/theme";

import "./fonts/wanted-sans.css";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(publicEnv.siteUrl),
  title: { default: siteTitle, template: `%s | ${siteName}` },
  description: siteDescription,
  icons: {
    icon: [{ url: "/assets/favicon-32.png", sizes: "32x32", type: "image/png" }],
    apple: [{ url: "/assets/favicon-180.png", sizes: "180x180" }],
  },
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
        <main className="flex-1">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
