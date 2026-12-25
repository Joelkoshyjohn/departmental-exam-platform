import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.DEP_E2E === "true" ? ".next-e2e" : ".next",
  ...(process.env.DEP_E2E === "true" ? { devIndicators: false as const } : {}),
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
