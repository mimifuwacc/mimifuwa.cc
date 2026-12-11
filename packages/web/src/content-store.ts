import { storage } from "void/storage";

const revisionPattern = /^[a-f0-9]{7,64}$/;
type StoredContent = NonNullable<Awaited<ReturnType<typeof storage.get>>>;
type AssetManifest = { version: 1; files: Record<string, { key: string }> };

export type ContentFileResult =
  | { status: "unpublished" }
  | { status: "missing" }
  | { status: "ready"; object: StoredContent };

export type ContentJsonResult<T> =
  | { status: "unpublished" }
  | { status: "missing" }
  | { status: "ready"; value: T };

export const isContentRevision = (value: unknown): value is string =>
  typeof value === "string" && revisionPattern.test(value);

export const isPublishedContentAssetPath = (path: string) =>
  /^assets\/(?:ox-content-[a-zA-Z0-9._/-]+|content\/[a-zA-Z0-9._/-]+)$/.test(path) &&
  !path.split("/").includes("..");

const contentKey = (revision: string, path: string) => `content/revisions/${revision}/${path}`;
const manifestCache = new Map<string, Promise<AssetManifest | undefined>>();

async function readAssetManifest(revision: string) {
  let pending = manifestCache.get(revision);
  if (!pending) {
    pending = (async () => {
      const object = await storage.get(contentKey(revision, "assets.json"));
      if (!object) return undefined;
      const value: unknown = await object.json();
      if (
        !value ||
        typeof value !== "object" ||
        !("version" in value) ||
        value.version !== 1 ||
        !("files" in value) ||
        !value.files ||
        typeof value.files !== "object"
      ) {
        return undefined;
      }
      return value as AssetManifest;
    })();
    manifestCache.set(revision, pending);
  }
  return pending;
}

async function readRevisionFile(revision: string, path: string) {
  const manifest = await readAssetManifest(revision);
  const asset = manifest?.files[path];
  if (asset && /^content\/assets\/[a-f0-9]{64}$/.test(asset.key)) {
    const object = await storage.get(asset.key);
    if (object) return object;
  }

  // Keep older published revisions readable while the asset store migrates.
  return storage.get(contentKey(revision, path));
}

export async function readActiveContentFile(path: string): Promise<ContentFileResult> {
  if (isContentRevision(__CONTENT_REVISION__)) {
    return readContentRevisionFile(__CONTENT_REVISION__, path);
  }

  const manifest = await storage.get("content/active-revision.json");
  if (!manifest) return { status: "unpublished" };

  const value: unknown = await manifest.json();
  const revision =
    value && typeof value === "object" && "revision" in value ? value.revision : undefined;
  if (!isContentRevision(revision)) return { status: "unpublished" };

  const object = await readRevisionFile(revision, path);
  return object ? { status: "ready", object } : { status: "missing" };
}

export async function readContentRevisionFile(
  revision: string,
  path: string,
): Promise<ContentFileResult> {
  if (!isContentRevision(revision)) return { status: "missing" };
  const object = await readRevisionFile(revision, path);
  return object ? { status: "ready", object } : { status: "missing" };
}

export async function readActiveContentJson<T>(path: string): Promise<ContentJsonResult<T>> {
  const result = await readActiveContentFile(path);
  if (result.status !== "ready") return result;
  return { status: "ready", value: (await result.object.json()) as T };
}
