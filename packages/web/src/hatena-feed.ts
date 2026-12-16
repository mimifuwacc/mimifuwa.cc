import type { PostSummary } from "@/types/post";

const feedUrl = "https://mimifuwacc.hatenablog.com/rss";
const allowedHost = "mimifuwacc.hatenablog.com";
const cacheDuration = 10 * 60 * 1000;
let cached: { expiresAt: number; posts: PostSummary[] } | undefined;

function decodeXml(value: string) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_match, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 16)),
    )
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

function tagValue(item: string, tag: string) {
  const match = item.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  return match?.[1] ? decodeXml(match[1]).trim() : undefined;
}

function dateInTokyo(timestamp: number) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(timestamp));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((value) => value.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function parseFeed(xml: string): PostSummary[] {
  return [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)]
    .flatMap(([, item]) => {
      const title = tagValue(item, "title");
      const link = tagValue(item, "link");
      if (!title || !link) return [];

      try {
        const url = new URL(link);
        if (url.protocol !== "https:" || url.hostname !== allowedHost) return [];
        const rawDate = tagValue(item, "pubDate");
        const timestamp = rawDate ? Date.parse(rawDate) : NaN;
        const description = tagValue(item, "description")
          ?.replace(/<[^>]*>/g, " ")
          .replace(/\s+/g, " ")
          .trim();
        return [
          {
            title,
            url: url.href,
            ...(Number.isFinite(timestamp) ? { date: dateInTokyo(timestamp) } : {}),
            ...(description ? { description: description.slice(0, 180) } : {}),
          },
        ];
      } catch {
        return [];
      }
    })
    .slice(0, 6);
}

export async function getHatenaPosts(): Promise<PostSummary[]> {
  if (cached && cached.expiresAt > Date.now()) return cached.posts;

  try {
    const response = await fetch(feedUrl, {
      headers: { accept: "application/rss+xml, application/xml, text/xml" },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw new Error(`Hatena RSS request failed: ${response.status}`);
    const posts = parseFeed(await response.text());
    cached = { posts, expiresAt: Date.now() + cacheDuration };
    return posts;
  } catch {
    cached = { posts: [], expiresAt: Date.now() + 60_000 };
    return [];
  }
}
