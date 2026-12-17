import type { ContentBucket } from "@/content-store";
import { contentAsset } from "./worker/content-assets";
import { ogImage } from "./worker/og-image";
import { spotifyTracks, type SpotifyEnv } from "./worker/spotify";

interface Env extends SpotifyEnv {
  STORAGE: ContentBucket;
  ASSETS: { fetch(request: Request): Promise<Response> };
}

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/content/assets/")) {
      return contentAsset(request, env.STORAGE);
    }
    if (url.pathname === "/api/og-image") return ogImage(request, env.STORAGE);
    if (url.pathname === "/api/spotify/on-repeat") return spotifyTracks(request, env);
    return env.ASSETS.fetch(request);
  },
};
