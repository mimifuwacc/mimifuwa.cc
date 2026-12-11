import { defineHandler } from "void";
import {
  isContentRevision,
  isPublishedContentAssetPath,
  readActiveContentFile,
  readContentRevisionFile,
} from "@/content-store";

export const GET = defineHandler(async (c) => {
  const path = (c.req.param("path") ?? "").replace(/^\/+/, "");
  if (!isPublishedContentAssetPath(path)) return c.notFound();
  const revision = c.req.query("revision");
  const versioned = !!revision && isContentRevision(revision);
  const result = versioned
    ? await readContentRevisionFile(revision, path)
    : await readActiveContentFile(path);
  if (result.status !== "ready") return c.notFound();
  const headers = new Headers();
  result.object.writeHttpMetadata(headers);
  headers.set(
    "cache-control",
    versioned ? "public, max-age=31536000, immutable" : "public, max-age=300",
  );
  headers.set("x-content-type-options", "nosniff");
  return new Response(result.object.body, { headers });
});
