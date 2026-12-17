import type { NextConfig } from "next";
import { version } from "./package.json";

const development = process.env.NODE_ENV === "development";
const server = process.env.APPY_SERVER ?? "http://127.0.0.1:1017";

const nextConfig: NextConfig = {
  env: {
    APP_VERSION: version,
    APP_BUILT: new Date().toISOString(),
  },
  // `next build` writes plain files to `out`, and the Rust server sends them.
  // `next dev` passes API calls on to that server.
  ...(development
    ? {
        rewrites: async () => [
          { source: "/api/:path*", destination: `${server}/api/:path*` },
        ],
      }
    : { output: "export" }),
  experimental: {
    // reicon-react exports 2,700+ icons from one entry file.
    optimizePackageImports: ["reicon-react"],
    // Uploads pass through `next dev`, which otherwise cuts them off at 10 MB.
    ...(development && { proxyClientMaxBodySize: "2100mb" }),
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
