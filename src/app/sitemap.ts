import type { MetadataRoute } from "next";

import { getProjectArchive } from "@/lib/data/public";
import { siteOrigin } from "@/lib/site";

// Rebuilt with the public pages, so a new project is listed within the hour.
export const revalidate = 3600;

/** The public pages search engines should know, under aiku.kr. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages = [
    "",
    "/about",
    "/activities",
    "/projects",
    "/aikuthon",
    "/members",
    "/news",
    "/publications",
    "/contact",
  ];
  const { projects } = await getProjectArchive();
  return [
    ...pages.map((path) => ({
      url: `${siteOrigin}${path}`,
      priority: path === "" ? 1 : 0.8,
    })),
    ...projects.map((project) => ({ url: `${siteOrigin}/projects/${project.id}`, priority: 0.5 })),
  ];
}
