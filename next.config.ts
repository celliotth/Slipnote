import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  transpilePackages: ["@slipnote/config", "@slipnote/print-engine"],
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // The proxy buffers request bodies and cuts them off at 10 MB by default. Uploads go up to
    // 15 MB (school calendar PDFs) and 25 MB (voice notes), plus form overhead.
    proxyClientMaxBodySize: "26mb",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;