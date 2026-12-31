import type { MetadataRoute } from "next";
import { applications } from "@/data/applications";
import { products } from "@/data/catalog";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.ATLAS_ORIGIN;
  if (!base) return [];
  const paths = [
    "", "solutions", "applications", "engineering", "compare", "consult", "sources",
    ...products.map(product => `solutions/${product.slug}`),
    ...applications.map(application => `applications/${application.slug}`),
  ];
  return paths.map(path => ({
    url: new URL(path + (path && process.env.ATLAS_STATIC === "1" ? "/" : ""), base).href,
  }));
}
