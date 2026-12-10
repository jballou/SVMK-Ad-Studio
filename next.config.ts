import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  serverExternalPackages: ["@electric-sql/pglite", "tesseract.js", "sharp", "ffmpeg-static", "@huggingface/transformers", "onnxruntime-node"],
  // The embedded demo database loads WASM assets and the SQL migrations at runtime; make sure they ship to serverless.
  outputFileTracingIncludes: { "/**": ["./node_modules/@electric-sql/pglite/dist/**/*", "./drizzle/**/*", "./node_modules/@tesseract.js-data/eng/4.0.0_best_int/**/*", "./node_modules/tesseract.js/**/*", "./node_modules/tesseract.js-core/**/*", "./node_modules/ffmpeg-static/ffmpeg", "./node_modules/onnxruntime-node/**/*", "./node_modules/@huggingface/transformers/**/*"] },
  partialPrefetching: true,
  redirects: async () => [{ source: "/settings/integrations", destination: "/settings", permanent: true }, { source: "/settings/templates/:path*", destination: "/settings", permanent: true }],
  // Performance exports are thousands of daily rows. Vercel itself caps request bodies at 4.5MB.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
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
