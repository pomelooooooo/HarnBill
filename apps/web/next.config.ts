import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@harnbill/core"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
