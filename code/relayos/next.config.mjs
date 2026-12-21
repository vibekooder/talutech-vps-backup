/** @type {import("next").NextConfig} */
const base = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      // The app itself must never be framed (clickjacking)
      { source: "/((?!f/|b/).*)", headers: [...base, { key: "X-Frame-Options", value: "DENY" }, { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://accounts.google.com https://*.supabase.co https://checkout.stripe.com" }] },
      // Public form and booking pages may be embedded on the customer's own website
      { source: "/(f|b)/:path*", headers: [...base, { key: "Content-Security-Policy", value: "frame-ancestors *; base-uri 'self'" }] },
    ];
  },
};
export default nextConfig;
