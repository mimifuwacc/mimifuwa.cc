import process from "node:process";
import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: process.env.CLOUDFLARE_WORKER_NAME ?? "mimifuwa-cc-local",
    entrypoint: "src/worker.ts",
    compatibilityDate: "2026-12-17",
    compatibilityFlags: ["fetch_redirect_error"],
    cache: { enabled: true, crossVersionCache: false },
    assets: { runWorkerFirst: ["/api/*"] },
    env: {
      ASSETS: bindings.assets(),
      STORAGE: bindings.r2({ name: process.env.CONTENT_BUCKET ?? "mimifuwa-cc-local-storage" }),
      SPOTIFY_CLIENT_ID: bindings.secret(),
      SPOTIFY_CLIENT_SECRET: bindings.secret(),
      SPOTIFY_PLAYLIST_ID: bindings.text(
        process.env.SPOTIFY_PLAYLIST_ID ?? "07cQ6HJacPocpTInt52Taj",
      ),
    },
  },
});
