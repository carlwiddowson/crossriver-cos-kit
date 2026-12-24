import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
import type { NextConfig } from "next";

// `npm run build:pages` sets STATIC_EXPORT=1 to produce a fully static build
// for GitHub Pages (https://carlwiddowson.github.io/crossriver-cos-kit/).
// In that build the demo's API routes are served in the browser instead
// (see src/lib/static-demo-api.ts). The default build is unchanged.
const isStaticExport = process.env.STATIC_EXPORT === "1";
const basePath = process.env.PAGES_BASE_PATH ?? "/crossriver-cos-kit";

const shimNodeCryptoForBrowser = (config: any, isServer: boolean) => {
  if (!isServer) {
    // The simulator + SDK use node:crypto; swap in a small browser shim.
    const webpack = require("next/dist/compiled/webpack/webpack").webpack;
    config.plugins.push(
      new webpack.NormalModuleReplacementPlugin(
        /^node:crypto$/,
        path.resolve(__dirname, "src/lib/node-crypto-browser.ts")
      )
    );
  }
  return config;
};

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The layout's client bridge references the in-browser simulator, which is
  // inert unless NEXT_PUBLIC_STATIC_DEMO=1, but still needs the shim.
  webpack: (config, { isServer }) => shimNodeCryptoForBrowser(config, isServer),
  ...(isStaticExport
    ? {
        output: "export",
        distDir: ".next-pages",
        basePath,
        trailingSlash: true,
        images: { unoptimized: true },
        env: { NEXT_PUBLIC_STATIC_DEMO: "1" },
      }
    : {}),
};

export default nextConfig;
