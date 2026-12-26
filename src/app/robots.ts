import type { MetadataRoute } from "next";

import { siteOrigin } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Sign-in, members' own pages and the API are nothing to search for.
      disallow: [
        "/admin",
        "/attendance",
        "/points",
        "/login",
        "/dashboard",
        "/profile",
        "/cli",
        "/oauth",
        "/api",
      ],
    },
    sitemap: `${siteOrigin}/sitemap.xml`,
    host: siteOrigin,
  };
}
