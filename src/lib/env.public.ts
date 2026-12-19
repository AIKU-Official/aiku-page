// NEXT_PUBLIC_* values are inlined at build time, so each one must be read
// with a literal `process.env.NAME` access.
export const publicEnv = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabasePublishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  // Public URL of the uploads bucket (Cloudflare R2); empty means the local Supabase stack.
  storageUrl: process.env.NEXT_PUBLIC_STORAGE_URL ?? "",
};
