import type { MetadataRoute } from "next";

import { siteOrigin } from "@/lib/site";

/** The public pages search engines should know, under aiku.kr. */
export default function sitemap(): MetadataRoute.Sitemap {
  const pages = [
    "",
    "/about",
    "/activities",
    "/aikuthon",
    "/members",
    "/news",
    "/publications",
    "/contact",
  ];
  return pages.map((path) => ({
    url: `${siteOrigin}${path}`,
    priority: path === "" ? 1 : 0.8,
  }));
}
