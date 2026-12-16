import process from "node:process";
import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: process.env.CLOUDFLARE_WORKER_NAME ?? "mimifuwa-cc-local",
    entrypoint: "src/worker.ts",
    compatibilityDate: "2026-11-23",
    assets: { runWorkerFirst: ["/api/*"] },
    env: {
      ASSETS: bindings.assets(),
      STORAGE: bindings.r2({ name: process.env.CONTENT_BUCKET ?? "mimifuwa-cc-local-storage" }),
    },
  },
});
