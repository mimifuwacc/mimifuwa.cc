import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { cloudflare } from "@cloudflare/vite-plugin";
import { createOxContentCustomHostPlugin } from "@ox-content/vite-plugin/custom-host";
import { mimifuwaccContent } from "../cli/dist/vite.js";
import { defineConfig } from "@vizejs/vite-plugin/vite-plus";

const appDir = dirname(fileURLToPath(import.meta.url));
const appVersion = (() => {
  if (process.env.APP_VERSION) return process.env.APP_VERSION;

  try {
    return execFileSync("git", ["describe", "--tags", "--abbrev=0"], {
      cwd: appDir,
      encoding: "utf8",
    }).trim();
  } catch {
    return "dev";
  }
})();
const sampleContentDir = resolve(appDir, "../sample-content");
const contentDir = process.env.CONTENT_DIR ?? resolve(sampleContentDir, "articles");
const contentDataDir = process.env.CONTENT_DATA_DIR ?? resolve(sampleContentDir, "data");
const outputDir = process.env.WEB_OUTPUT_DIR ?? "dist/client";
const config = {
  appType: "custom" as const,
  build: { manifest: true, outDir: outputDir },
  environments: {
    ssr: {
      optimizeDeps: {
        include: ["@braintree/sanitize-url"],
      },
    },
  },
  optimizeDeps: {
    include: ["@braintree/sanitize-url"],
  },
  define: {
    __DEPLOY_ENV__: JSON.stringify(process.env.DEPLOY_ENV ?? "local"),
    __SITE_ORIGIN__: JSON.stringify(process.env.SITE_URL ?? ""),
    __APP_VERSION__: JSON.stringify(appVersion),
    __CONTENT_REVISION__: JSON.stringify(process.env.CONTENT_REVISION ?? ""),
  },
  resolve: {
    alias: {
      "@": resolve(appDir, "src"),
      "@content-data": contentDataDir,
    },
  },
  plugins: [
    mimifuwaccContent({
      target: { url: process.env.SITE_URL ?? "" },
      srcDir: contentDir,
      collections: {
        posts: { source: "posts/**/*", include: ["html"] },
        works: { source: "works/**/*", include: ["html"] },
      },
    }),
    createOxContentCustomHostPlugin({
      host: "/src/ox-host.ts",
      oxContent: {
        srcDir: contentDir,
        outDir: outputDir,
        collections: {
          posts: { source: "posts/**/*", include: ["html"] },
          works: { source: "works/**/*", include: ["html"] },
        },
      },
      ssrStylesheets: {
        modules: ["/src/**/*.vue"],
      },
      build: { transformHtml: false },
    }),
    ...(process.env.CF_DEPLOY_ENABLED === "1"
      ? [cloudflare({ viteEnvironment: { name: "worker" } })]
      : []),
  ],
};

export default defineConfig(config).withVue({
  compiler: {},
  typeChecker: { strict: true },
  linter: {
    preset: "essential",
    rules: { "vue/multi-word-component-names": "off" },
  },
  formatter: { printWidth: 100, tabWidth: 2 },
});
