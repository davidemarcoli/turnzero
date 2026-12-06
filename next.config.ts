import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  output: "standalone",
  // Lets E2E run a separate dev server next to `pnpm dev`.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // Every page is per-user (session + locale cookie), so we stay on classic dynamic rendering.
  cacheComponents: false,
  serverExternalPackages: ["@libsql/client", "libsql"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
