import type { ContentBucket } from "@/content-store";
import { fixtures } from "@/server-content";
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
    if (url.pathname === "/feed.xml") return rssFeed(url.origin);
    if (url.pathname === "/sitemap.xml") return sitemap(url.origin);
    if (url.pathname.startsWith("/api/content/assets/")) {
      return contentAsset(request, env.STORAGE);
    }
    if (url.pathname === "/api/og-image") return ogImage(request, env.STORAGE);
    if (url.pathname === "/api/spotify/on-repeat") return spotifyTracks(request, env);
    return env.ASSETS.fetch(request);
  },
};

function xml(value: string) {
  return value.replace(/[&<>\"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '\"': "&quot;",
      "'": "&apos;",
    };
    return entities[character]!;
  });
}

function rssFeed(origin: string) {
  const posts = fixtures.postContent
    .map((post) => {
      const link = new URL(post.url, origin).href;
      const pubDate = post.date ? new Date(`${post.date}T00:00:00+09:00`) : undefined;
      const date =
        pubDate && Number.isFinite(pubDate.getTime())
          ? `<pubDate>${pubDate.toUTCString()}</pubDate>`
          : "";
      const description = post.description
        ? `<description>${xml(post.description)}</description>`
        : "";
      const content = post.html
        ? `<content:encoded><![CDATA[${post.html.replace(/]]>/g, "]]]]><![CDATA[>")}]]></content:encoded>`
        : "";
      return `<item><title>${xml(post.title)}</title><link>${xml(link)}</link><guid isPermaLink="true">${xml(link)}</guid>${date}${description}${content}</item>`;
    })
    .join("");
  const body = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>mimifuwa.cc</title><link>${xml(origin)}/</link><description>mimifuwa.cc の記事</description><language>ja</language>${posts}</channel></rss>`;
  return new Response(body, {
    headers: {
      "content-type": "application/rss+xml; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}

function sitemap(origin: string) {
  const paths = [
    "/",
    "/posts/",
    "/works/",
    "/links/",
    "/onrepeat/",
    ...fixtures.postContent.map((post) => post.url),
    ...fixtures.workContent.map((work) => work.url),
  ];
  const urls = [...new Set(paths)]
    .map((path) => `<url><loc>${xml(new URL(path, origin).href)}</loc></url>`)
    .join("");
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`,
    {
      headers: {
        "content-type": "application/xml; charset=utf-8",
        "cache-control": "public, max-age=3600",
      },
    },
  );
}
