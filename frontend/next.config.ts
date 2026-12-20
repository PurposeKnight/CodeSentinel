import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // Vercel packages Next.js itself; Docker uses the standalone server.
  output: process.env.VERCEL ? undefined : "standalone",
  turbopack: {
    root: path.resolve(__dirname),
  },
};

export default nextConfig;
