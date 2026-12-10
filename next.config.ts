import type { NextConfig } from "next";

// The picture and speech readers (OCR, Whisper, ffmpeg) are large. Only the pages whose actions run them carry them: the galleries, Settings, and the on-demand transcript route.
const READERS = ["./node_modules/@tesseract.js-data/eng/4.0.0_best_int/**/*", "./node_modules/tesseract.js/**/*", "./node_modules/ffmpeg-static/ffmpeg", "./node_modules/onnxruntime-node/dist/**/*", "./node_modules/onnxruntime-node/lib/**/*", "./node_modules/onnxruntime-node/package.json", "./node_modules/onnxruntime-node/bin/napi-v6/linux/**/*", "./node_modules/@img/**/*", "./node_modules/bmp-js/**/*", "./node_modules/idb-keyval/**/*", "./node_modules/is-url/**/*", "./node_modules/node-fetch/**/*", "./node_modules/data-uri-to-buffer/**/*", "./node_modules/fetch-blob/**/*", "./node_modules/node-domexception/**/*", "./node_modules/web-streams-polyfill/**/*", "./node_modules/formdata-polyfill/**/*", "./node_modules/opencollective-postinstall/**/*", "./node_modules/regenerator-runtime/**/*", "./node_modules/tesseract.js-core/**/*", "./node_modules/wasm-feature-detect/**/*", "./node_modules/zlibjs/**/*", "./node_modules/@huggingface/transformers/**/*", "./node_modules/@huggingface/jinja/**/*", "./node_modules/@huggingface/tokenizers/**/*", "./node_modules/adm-zip/**/*", "./node_modules/global-agent/**/*", "./node_modules/globalthis/**/*", "./node_modules/define-properties/**/*", "./node_modules/define-data-property/**/*", "./node_modules/es-define-property/**/*", "./node_modules/es-errors/**/*", "./node_modules/gopd/**/*", "./node_modules/has-property-descriptors/**/*", "./node_modules/object-keys/**/*", "./node_modules/matcher/**/*", "./node_modules/escape-string-regexp/**/*", "./node_modules/semver/**/*", "./node_modules/serialize-error/**/*", "./node_modules/type-fest/**/*", "./node_modules/onnxruntime-common/**/*", "./node_modules/flatbuffers/**/*", "./node_modules/guid-typescript/**/*", "./node_modules/long/**/*", "./node_modules/platform/**/*", "./node_modules/protobufjs/**/*", "./node_modules/undici-types/**/*", "./node_modules/sharp/**/*", "./node_modules/detect-libc/**/*", "./node_modules/@protobufjs/aspromise/**/*", "./node_modules/@protobufjs/base64/**/*", "./node_modules/@protobufjs/codegen/**/*", "./node_modules/@protobufjs/eventemitter/**/*", "./node_modules/@protobufjs/fetch/**/*", "./node_modules/@protobufjs/float/**/*", "./node_modules/@protobufjs/path/**/*", "./node_modules/@protobufjs/pool/**/*", "./node_modules/@protobufjs/utf8/**/*"];

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  serverExternalPackages: ["@electric-sql/pglite", "tesseract.js", "sharp", "ffmpeg-static", "@huggingface/transformers", "onnxruntime-node"],
  // The embedded demo database loads WASM assets and the SQL migrations at runtime; make sure they ship to serverless.
  outputFileTracingIncludes: {
    "/**": ["./node_modules/@electric-sql/pglite/dist/**/*", "./drizzle/**/*"],
    "/gallery": READERS,
    "/video-gallery": READERS,
    "/landing-gallery": READERS,
    "/settings": READERS,
    "/settings/assets": READERS,
    "/api/drive/**": READERS,
  },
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
