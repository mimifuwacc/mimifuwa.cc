import {
  isContentRevision,
  isPublishedContentAssetPath,
  readActiveContentFile,
  readContentRevisionFile,
} from "@/content-store";
import type { ContentBucket } from "@/content-store";

const notFound = () => new Response("Not Found", { status: 404 });

export async function contentAsset(request: Request, storage: ContentBucket) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
  }
  const url = new URL(request.url);
  const path = decodeAssetPath(url.pathname);
  if (!path || !isPublishedContentAssetPath(path)) return notFound();

  const revision = url.searchParams.get("revision");
  const versioned = !!revision && isContentRevision(revision);
  const result = versioned
    ? await readContentRevisionFile(storage, revision, path)
    : await readActiveContentFile(storage, path);
  if (result.status !== "ready") return notFound();

  const headers = new Headers();
  result.object.writeHttpMetadata(headers);
  headers.set(
    "cache-control",
    versioned ? "public, max-age=31536000, immutable" : "public, max-age=300",
  );
  headers.set("x-content-type-options", "nosniff");
  return new Response(request.method === "HEAD" ? null : result.object.body, { headers });
}

function decodeAssetPath(pathname: string) {
  try {
    return decodeURIComponent(pathname.slice("/api/content/assets/".length));
  } catch {
    return undefined;
  }
}
