import type { MetadataRoute } from "next";
import { brand } from "@/lib/brand";
export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/privacy", "/terms", "/signup", "/login"].map((p) => ({ url: `${brand.siteUrl}${p}`, changeFrequency: "monthly" }));
}
