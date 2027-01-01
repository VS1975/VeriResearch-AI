import withPWAInit from "@ducanh2912/next-pwa";

/** @type {import('next').NextConfig} */
const nextConfig = {
  async redirects() {
    return process.env.NEXT_PUBLIC_PORTFOLIO_SUPABASE_URL
      ? [{ source: "/", destination: "/serverless", permanent: false }]
      : [];
  },
  images: {
    remotePatterns: [
      { hostname: "www.google.com" },
      { hostname: "www.google-analytics.com" },
      { hostname: "localhost" },
    ],
  },
};
const withPWA = withPWAInit({
  dest: "public",
  register: true,
  skipWaiting: true,
  disable: process.env.NODE_ENV === "development" || Boolean(process.env.NEXT_PUBLIC_PORTFOLIO_SUPABASE_URL),
});
export default withPWA(nextConfig);
