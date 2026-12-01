import { copyFile, mkdir, readFile } from "node:fs/promises";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { oxContent, transformAllPlugins } from "@ox-content/vite-plugin";
import type { Plugin, PluginOption, ViteDevServer } from "vite";
import { defineMimifuwaccContentConfig, mimifuwaccContentOptions } from "./config.js";
import { createArticleOgHtml, screenshotArticleOgHtml } from "./og-image.js";

type OxContentOptions = NonNullable<Parameters<typeof oxContent>[0]>;
type TransformOptions = NonNullable<Parameters<typeof transformAllPlugins>[1]>;
type TweetOptions = NonNullable<TransformOptions["twitter"]>;

const defaultTweetOptions = { fetch: true, appearance: "full" } satisfies TweetOptions;
const contentImageExtensions = /\.(?:avif|bmp|gif|ico|jpe?g|png|svg|webp)$/i;
const contentDocumentExtensions = /\.(?:md|mdx)$/i;

export interface MimifuwaccContentOptions {
  /** Public URL of the site that serves the published content. */
  target: { url: string };
  /** The Ox Content source directory, relative to the Vite root. */
  srcDir: string;
  /** Ox Content collection definitions. Include `html` for publishable article bodies. */
  collections: NonNullable<OxContentOptions["collections"]>;
}

export type MimifuwaccContentPlugin = Plugin & {
  [mimifuwaccContentOptions]: MimifuwaccContentOptions;
};

type ArticleOgData = {
  title: string;
  description?: string;
  date?: string;
  tags?: string[];
  section: "posts" | "works";
};

const sharedArticleOgData = globalThis as typeof globalThis & {
  __mimifuwaContentArticleOgData?: Map<string, ArticleOgData>;
};

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderLinkedUrlCards(html: string) {
  return html.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (link, attributes, label) => {
    const href = attributes.match(/\bhref=["'](https?:\/\/[^"']+)["']/i)?.[1];
    const text = label
      .replace(/<[^>]*>/g, "")
      .replace(/&amp;/g, "&")
      .trim();
    if (!href || !/^https?:\/\//i.test(text)) return link;

    try {
      const target = new URL(href.replace(/&amp;/g, "&"));
      const visible = new URL(text);
      const normalize = (url: URL) =>
        `${url.origin}${url.pathname.replace(/\/$/, "")}${url.search}${url.hash}`;
      if (normalize(target) !== normalize(visible)) return link;
      const url = escapeHtml(target.href);
      if (
        /^(?:www\.)?(?:x\.com|twitter\.com)$/i.test(target.hostname) &&
        /\/status\/\d+/i.test(target.pathname)
      ) {
        return `<Tweet url="${url}" />`;
      }

      const domain = escapeHtml(target.hostname.replace(/^www\./i, ""));
      return `<a class="ox-ogp-simple" href="${url}" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3"></path></svg>${domain}</a>`;
    } catch {
      return link;
    }
  });
}

/** Ox Content's native collection HTML omits automatic Tweet embeds. */
export function mimifuwaccContentEmbeds(
  options: Pick<TransformOptions, "twitter"> & {
    articleOgImages?: boolean;
    articleOgImageCredentials?: { accountId?: string; apiToken?: string };
    contentAssets?: { sourceDir: string; outputDir?: string };
  } = {},
): Plugin {
  const twitter = options.twitter ?? defaultTweetOptions;
  const articleOgImages = options.articleOgImages !== false;
  const contentAssets = options.contentAssets;
  const generatedImages = new Map<string, Buffer>();
  const articleOgData = (sharedArticleOgData.__mimifuwaContentArticleOgData ??= new Map());
  let isDevServer = false;
  return {
    name: "mimifuwacc-content-embeds",
    configureServer(server: ViteDevServer) {
      isDevServer = server.config.command === "serve";
      if (contentAssets && isDevServer && !contentAssets.outputDir) {
        server.middlewares.use(createLocalContentAssetMiddleware(contentAssets.sourceDir));
        const contentRoot = resolve(contentAssets.sourceDir);
        server.watcher.add(contentRoot);
        let reloadTimer: ReturnType<typeof setTimeout> | undefined;
        server.watcher.on("all", (event, file) => {
          if (event !== "add" && event !== "change" && event !== "unlink") return;

          const relativePath = relative(contentRoot, resolve(file));
          if (
            relativePath === ".." ||
            relativePath.startsWith(`..${sep}`) ||
            relativePath.startsWith(`${sep}`)
          ) {
            return;
          }

          if (contentDocumentExtensions.test(file)) {
            // Ox Content invalidates the default Vite module graph, but the
            // site's SSR renderer runs in the void_worker environment. Make
            // its cached collection module reload from Ox Content's refreshed
            // source as well.
            for (const environment of Object.values(server.environments)) {
              const module = environment.moduleGraph.getModuleById(
                "\0virtual:ox-content/collections",
              );
              if (module) environment.moduleGraph.invalidateModule(module);
            }
            if (reloadTimer) clearTimeout(reloadTimer);
            reloadTimer = setTimeout(() => server.ws.send({ type: "full-reload" }), 50);
            return;
          }

          if (!contentImageExtensions.test(file)) return;

          // Article images are served from the content checkout rather than
          // imported as Vite modules, so Vite cannot invalidate them itself.
          // Reload once after an editor's atomic save finishes.
          if (reloadTimer) clearTimeout(reloadTimer);
          reloadTimer = setTimeout(() => server.ws.send({ type: "full-reload" }), 50);
        });
      }
      server.middlewares.use((request, response, next) => {
        const pathname = new URL(request.url ?? "/", "http://localhost").pathname.slice(1);
        const previewPath = pathname.replace(/^__og\//, "og/").replace(/\.html$/, ".png");
        const data = pathname.startsWith("__og/") ? articleOgData.get(previewPath) : undefined;
        if (!data) return next();
        response.statusCode = 200;
        response.setHeader("content-type", "text/html; charset=utf-8");
        response.setHeader("cache-control", "no-store");
        response.end(createArticleOgHtml(data));
      });
    },
    async transform(code, id) {
      if (!id.includes("virtual:ox-content/collections")) return null;

      const assignment = "const collections = ";
      const start = code.indexOf(assignment);
      if (start < 0) return null;
      const jsonStart = start + assignment.length;
      const end = code.indexOf(";\n", jsonStart);
      if (end < 0) return null;

      const collections = JSON.parse(code.slice(jsonStart, end)) as Record<
        string,
        {
          title: string;
          description?: string;
          html?: string;
          path: string;
          frontmatter?: Record<string, unknown>;
        }[]
      >;
      if (articleOgImages) {
        articleOgData.clear();
        generatedImages.clear();
      }
      await Promise.all(
        Object.entries(collections).flatMap(([section, entries]) =>
          entries.map(async (entry) => {
            if (entry.html) {
              const html = renderLinkedUrlCards(entry.html);
              entry.html = await transformAllPlugins(html, { openGraph: true, twitter });
              if (contentAssets) {
                entry.html = await rewriteLocalContentImages(
                  entry.html,
                  entry.path,
                  contentAssets,
                  isDevServer && !contentAssets.outputDir,
                );
              }
            }
            if (articleOgImages && (section === "posts" || section === "works")) {
              const contentPath = entry.path.replace(/^\/+|\/+$/g, "");
              if (contentPath.startsWith(`${section}/`)) {
                articleOgData.set(`og/${contentPath}.png`, {
                  title: entry.title,
                  date:
                    typeof entry.frontmatter?.date === "string"
                      ? entry.frontmatter.date
                      : entry.frontmatter?.date instanceof Date
                        ? entry.frontmatter.date.toISOString()
                        : undefined,
                  tags: (section === "posts"
                    ? entry.frontmatter?.tags
                    : (entry.frontmatter?.technologies ?? entry.frontmatter?.tags)) as
                    | string[]
                    | undefined,
                  section,
                });
              }
            }
          }),
        ),
      );

      return `${code.slice(0, jsonStart)}${JSON.stringify(collections)}${code.slice(end)}`;
    },
    async generateBundle() {
      if (!articleOgImages || this.environment.name !== "client") return;
      let missingCredentials = 0;
      const entries = [...articleOgData];
      for (let offset = 0; offset < entries.length; offset += 4) {
        const chunk = entries.slice(offset, offset + 4);
        const results = await Promise.all(
          chunk.map(
            async ([fileName, data]) =>
              [
                fileName,
                await screenshotArticleOgHtml(
                  createArticleOgHtml(data),
                  options.articleOgImageCredentials,
                ),
              ] as const,
          ),
        );
        for (const [fileName, image] of results) {
          if (image) generatedImages.set(fileName, image);
          else missingCredentials += 1;
        }
      }
      if (missingCredentials) {
        this.warn(
          `Skipped ${missingCredentials} article OG screenshots because CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are not set. Preview HTML is available at /__og/<article-path>.html during development.`,
        );
      }
      for (const [fileName, source] of generatedImages) {
        this.emitFile({ type: "asset", fileName, source });
      }
    },
  };
}

const localContentAssetsPath = "/__mimifuwacc/content-assets/";
const publishedContentAssetsPath = "/assets/content/";

export function createLocalContentAssetMiddleware(sourceDir: string) {
  const contentRoot = resolve(sourceDir);
  return (
    request: { url?: string },
    response: {
      statusCode: number;
      setHeader(name: string, value: string): void;
      end(contents?: Uint8Array | string): void;
    },
    next: (error?: Error) => void,
  ) => {
    const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
    if (!pathname.startsWith(localContentAssetsPath)) return next();

    let relativePath: string;
    try {
      relativePath = decodeURIComponent(pathname.slice(localContentAssetsPath.length));
    } catch {
      response.statusCode = 400;
      response.end("Invalid asset path");
      return;
    }

    const file = resolve(contentRoot, relativePath);
    const fromRoot = relative(contentRoot, file);
    if (!fromRoot || fromRoot.startsWith(`..${sep}`) || fromRoot === "..") {
      response.statusCode = 404;
      response.end();
      return;
    }
    void readFile(file).then(
      (contents) => {
        response.statusCode = 200;
        response.setHeader("content-type", contentTypeForPath(file));
        response.setHeader("cache-control", "no-store");
        response.end(contents);
      },
      () => {
        response.statusCode = 404;
        response.end();
      },
    );
  };
}

async function rewriteLocalContentImages(
  html: string,
  entryPath: string,
  options: NonNullable<Parameters<typeof mimifuwaccContentEmbeds>[0]>["contentAssets"],
  useLocalAssetRoute: boolean,
) {
  if (!options) return html;
  const contentRoot = resolve(options.sourceDir);
  const documentBase = resolve(contentRoot, entryPath.replace(/^\/+|\/+$/g, ""));
  const documentRelativePath = relative(contentRoot, documentBase);
  if (
    !documentRelativePath ||
    documentRelativePath.startsWith(`..${sep}`) ||
    documentRelativePath === ".."
  ) {
    throw new Error(`Article path ${JSON.stringify(entryPath)} escapes the content directory`);
  }
  const documentFile = await findContentDocument(documentBase);
  const imageTags = [...html.matchAll(/<img\b[^>]*>/gi)];
  let result = html;

  for (const match of imageTags.reverse()) {
    const tag = match[0];
    const src = tag.match(/\bsrc=(['"])(.*?)\1/i);
    if (!src) continue;
    const originalUrl = src[2].replace(/&amp;/g, "&");
    if (!originalUrl.startsWith("./") && !originalUrl.startsWith("../")) continue;

    const suffixIndex = originalUrl.search(/[?#]/);
    const pathname = suffixIndex < 0 ? originalUrl : originalUrl.slice(0, suffixIndex);
    const suffix = suffixIndex < 0 ? "" : originalUrl.slice(suffixIndex);
    let decodedPath: string;
    try {
      decodedPath = decodeURIComponent(pathname);
    } catch {
      throw new Error(`Invalid local image URL ${JSON.stringify(originalUrl)} in ${entryPath}`);
    }
    const imageFile = resolve(dirname(documentFile), decodedPath);
    const relativeFile = relative(contentRoot, imageFile);
    if (!relativeFile || relativeFile.startsWith(`..${sep}`) || relativeFile === "..") {
      throw new Error(`Local image ${JSON.stringify(originalUrl)} escapes the content directory`);
    }
    const assetPath = relativeFile.split(sep).join("/");
    const publicPath = useLocalAssetRoute ? localContentAssetsPath : publishedContentAssetsPath;
    const publicUrl = `${publicPath}${assetPath
      .split("/")
      .map(encodeURIComponent)
      .join("/")}${suffix}`;

    if (options.outputDir) {
      const outputFile = join(options.outputDir, ...assetPath.split("/"));
      await mkdir(dirname(outputFile), { recursive: true });
      await copyFile(imageFile, outputFile);
    }

    const quote = src[1];
    const rewrittenTag = tag.replace(
      src[0],
      `src=${quote}${publicUrl.replace(/&/g, "&amp;")}${quote}`,
    );
    const start = match.index ?? 0;
    result = `${result.slice(0, start)}${rewrittenTag}${result.slice(start + tag.length)}`;
  }

  return result;
}

async function findContentDocument(basePath: string) {
  for (const extension of [".md", ".mdx", ".markdown"]) {
    const file = `${basePath}${extension}`;
    try {
      await readFile(file);
      return file;
    } catch {
      // Try the next supported article extension.
    }
  }
  throw new Error(`Could not find the Markdown source for ${basePath}`);
}

export function contentTypeForPath(filePath: string) {
  switch (extname(filePath).toLowerCase()) {
    case ".avif":
      return "image/avif";
    case ".bmp":
      return "image/bmp";
    case ".gif":
      return "image/gif";
    case ".ico":
      return "image/vnd.microsoft.icon";
    case ".jpeg":
    case ".jpg":
      return "image/jpeg";
    case ".png":
      return "image/png";
    case ".svg":
      return "image/svg+xml";
    case ".webp":
      return "image/webp";
    default:
      return "application/octet-stream";
  }
}

/** Configure Ox Content and publishing metadata for `mimifuwacc publish`. */
export function mimifuwaccContent(options: MimifuwaccContentOptions): PluginOption[] {
  const localCacheDir =
    process.env.DEPLOY_ENV === "local"
      ? join(dirname(resolve(options.srcDir)), ".cache/ox-content")
      : undefined;
  const plugin: MimifuwaccContentPlugin = {
    ...defineMimifuwaccContentConfig(options),
    configResolved(config) {
      if (!config.root) throw new Error("Vite root could not be resolved");
    },
  };
  return [
    oxContent({
      srcDir: options.srcDir,
      ssg: false,
      search: false,
      docs: false,
      ogViewer: false,
      highlight: true,
      gfm: true,
      cards: true,
      containers: { types: { message: { title: "Info" } } },
      embeds: {
        github: true,
        openGraph: localCacheDir
          ? {
              timeout: 5000,
              persistCache: true,
              cacheDir: join(localCacheDir, "ogp"),
            }
          : true,
        twitter: {
          ...defaultTweetOptions,
          ...(localCacheDir
            ? {
                timeout: 5000,
                persistCache: true,
                cacheDir: join(localCacheDir, "twitter"),
              }
            : {}),
          mediaOutputDir: "public/ox-content/twitter",
          mediaPublicPath: "/ox-content/twitter",
        },
      },
      collections: options.collections,
    }),
    mimifuwaccContentEmbeds({
      articleOgImageCredentials: {
        accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
        apiToken: process.env.CLOUDFLARE_API_TOKEN,
      },
      contentAssets: { sourceDir: resolve(options.srcDir) },
    }),
    plugin,
  ];
}
