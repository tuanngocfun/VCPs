import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: "/api/",
    },
    sitemap: process.env.ATLAS_ORIGIN ? new URL("/sitemap.xml", process.env.ATLAS_ORIGIN).href : undefined,
  };
}
