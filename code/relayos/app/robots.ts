import type { MetadataRoute } from "next";
import { brand } from "@/lib/brand";
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", allow: ["/", "/privacy", "/terms"], disallow: ["/dashboard", "/inbox", "/leads", "/tasks", "/calendar", "/settings", "/agents", "/automations", "/knowledge", "/analytics", "/billing", "/api/", "/f/", "/b/", "/invite/"] }], sitemap: `${brand.siteUrl}/sitemap.xml` };
}
