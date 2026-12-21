import type { NextConfig } from "next";

// Old static-site URLs keep working; browsers carry the #hash across redirects,
// so deep links like /activities.html#activity-seminar land on the same anchor.
const legacyPages = ["about", "activities", "projects", "contact", "login", "admin"];

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL)
  : null;
// Uploaded images (project images, member photos) are served from the uploads
// bucket's public URL: Cloudflare R2 in production, the local Supabase stack
// otherwise (same rule as src/lib/storage/public-url.ts).
const storageUrl = process.env.NEXT_PUBLIC_STORAGE_URL
  ? new URL(process.env.NEXT_PUBLIC_STORAGE_URL)
  : supabaseUrl
    ? new URL("/storage/v1/object/public/aiku-uploads", supabaseUrl)
    : null;
// Other hostnames this machine's dev server is opened from, e.g. its Tailscale
// address when previewing on a phone: DEV_ALLOWED_ORIGINS=100.x.y.z (comma-separated).
const devOrigins = (process.env.DEV_ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const isLocalSupabase =
  supabaseUrl !== null && ["127.0.0.1", "localhost", ...devOrigins].includes(supabaseUrl.hostname);

const nextConfig: NextConfig = {
  allowedDevOrigins: devOrigins,
  images: {
    remotePatterns: storageUrl
      ? [
          {
            protocol: storageUrl.protocol === "https:" ? "https" : "http",
            hostname: storageUrl.hostname,
            port: storageUrl.port,
            pathname: `${storageUrl.pathname.replace(/\/+$/, "")}/**`,
          },
        ]
      : [],
    // Next.js refuses to optimize images from local IPs by default; allow it
    // only when developing against the local Supabase stack.
    dangerouslyAllowLocalIP: isLocalSupabase,
  },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          // The admin must not be framed by other sites (clickjacking).
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  // Some clients ask for the touch icon at its old fixed path without reading the page.
  async rewrites() {
    return [
      { source: "/apple-touch-icon.png", destination: "/apple-icon.png" },
      { source: "/apple-touch-icon-precomposed.png", destination: "/apple-icon.png" },
    ];
  },
  async redirects() {
    return [
      { source: "/index.html", destination: "/", permanent: true },
      ...legacyPages.map((page) => ({
        source: `/${page}.html`,
        destination: `/${page}`,
        permanent: true,
      })),
      // The curriculum is now part of About.
      { source: "/curriculum", destination: "/about#curriculum", permanent: true },
      { source: "/curriculum.html", destination: "/about#curriculum", permanent: true },
      { source: "/alumni.html", destination: "/members", permanent: true },
      { source: "/alumni", destination: "/members", permanent: true },
      // The members' home was called Studio before it became the Dashboard.
      { source: "/studio", destination: "/dashboard", permanent: true },
      { source: "/studio/:program", destination: "/dashboard/:program", permanent: true },
      // Every Momentum before Junior Momentum began was the seniors'.
      { source: "/dashboard/momentum", destination: "/dashboard/senior-momentum", permanent: true },
      {
        source: "/dashboard/momentum/:session",
        destination: "/dashboard/senior-momentum/:session",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
