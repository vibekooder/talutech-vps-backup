// Branding is configuration, not code. Change via env or edit here.
export const brand = {
  name: process.env.NEXT_PUBLIC_BRAND_NAME ?? "RelayOS",
  tagline: "Your business, running smarter.",
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
};
// Who runs the service (shown in the privacy policy, terms and footer). Set these before launch.
export const legal = {
  entity: process.env.NEXT_PUBLIC_LEGAL_ENTITY ?? "Talutech",
  registryCode: process.env.NEXT_PUBLIC_LEGAL_REGISTRY_CODE ?? "",
  address: process.env.NEXT_PUBLIC_LEGAL_ADDRESS ?? "Estonia",
  email: process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "info@talutech.ee",
  updated: "19.12.2026",
};
