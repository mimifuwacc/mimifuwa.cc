#!/usr/bin/env node
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { execFileSync, spawn } from "node:child_process";
import { Command } from "commander";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  build as viteBuild,
  createServer,
  loadConfigFromFile,
  type Plugin,
  type PluginOption,
} from "vite";
import { mimifuwaccContentOptions, type MimifuwaccContentOptions } from "./config.js";
import { createArticleOgHtml, screenshotArticleOgHtml } from "./og-image.js";
import {
  contentTypeForPath,
  createLocalContentAssetMiddleware,
  mimifuwaccContentEmbeds,
} from "./vite.js";

const cliRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const packagedWebRoot = join(cliRoot, "web");
const sourceWebRoot = join(cliRoot, "..", "web");
const bundledSiteRoot = existsSync(join(sourceWebRoot, "vite.config.ts"))
  ? sourceWebRoot
  : packagedWebRoot;
const program = new Command()
  .name("mimifuwacc")
  .description("Develop, build, publish, and deploy mimifuwa.cc content and website")
  .showHelpAfterError();

const content = program.command("content").description("Work with article content");
content
  .command("dev")
  .description("Preview articles from the current directory")
  .option("--content <directory>", "Article directory", "articles")
  .option("--port <port>", "Preview server port", "5173")
  .action(async (options: { content: string; port: string }) => {
    const port = Number(options.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error("--port must be an integer between 1 and 65535");
    }
    await runPageCommand("dev", ["--host", "localhost", "--port", String(port)], bundledSiteRoot, {
      CONTENT_DIR: resolve(options.content),
      CONTENT_DATA_DIR: resolve("data"),
      DEPLOY_ENV: "local",
    });
  });
content
  .command("build")
  .description("Build a static preview of the current articles")
  .option("--content <directory>", "Article directory", "articles")
  .option("--output <directory>", "Build output directory", "dist")
  .action(async (options: { content: string; output: string }) => {
    await runContentSite({
      action: "build",
      contentDir: resolve(options.content),
      outputDir: resolve(options.output),
      port: 5173,
    });
  });
content
  .command("publish")
  .description("Publish article assets to the configured R2 bucket")
  .action(publishContent);

const web = program.command("web").description("Work with the bundled mimifuwa.cc website");
for (const action of ["dev", "build", "deploy"] as const) {
  web
    .command(action)
    .description(
      action === "dev"
        ? "Start the website development server"
        : action === "build"
          ? "Build the website"
          : "Build and deploy the website",
    )
    .allowUnknownOption()
    .allowExcessArguments()
    .argument("[args...]")
    .action(async () => {
      const args = process.argv.slice(4);
      await runPageCommand(action, args[0] === "--" ? args.slice(1) : args, bundledSiteRoot);
    });
}

async function publishContent() {
  const configFile = join(bundledSiteRoot, "vite.config.ts");
  const loaded = await loadConfigFromFile(
    { command: "build", mode: "production" },
    configFile,
    dirname(configFile),
  );
  if (!loaded) throw new Error(`Could not load bundled vite.config.ts from ${bundledSiteRoot}`);

  const plugin = flattenPlugins((loaded.config as { plugins?: unknown }).plugins).find(
    (entry) => entry && typeof entry === "object" && mimifuwaccContentOptions in entry,
  );
  if (!plugin || typeof plugin !== "object") {
    throw new Error(
      `The bundled web app at ${bundledSiteRoot} has no mimifuwaccContent configuration`,
    );
  }

  const options = (plugin as { [mimifuwaccContentOptions]: MimifuwaccContentOptions })[
    mimifuwaccContentOptions
  ];
  let targetUrl: URL;
  try {
    targetUrl = new URL(options.target.url);
  } catch {
    throw new Error("Set target.url in vite.config.ts to the public site URL");
  }
  if (targetUrl.protocol !== "https:") {
    throw new Error("target.url must use HTTPS");
  }

  console.info("Building content");
  const appRoot = bundledSiteRoot;
  const outDir = await mkdtemp(join(tmpdir(), "mimifuwacc-content-"));
  const requireFromApp = createRequire(join(appRoot, "package.json"));
  const oxContentPath = requireFromApp.resolve("@ox-content/vite-plugin");
  const { oxContent } = (await import(pathToFileURL(oxContentPath).href)) as {
    oxContent: (options: Record<string, unknown>) => PluginOption;
  };
  const server = await createServer({
    configFile: false,
    root: appRoot,
    logLevel: "error",
    plugins: [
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
          openGraph: true,
          twitter: {
            fetch: true,
            appearance: "full",
            mediaOutputDir: join(outDir, "assets/ox-content-twitter"),
            mediaPublicPath: "/assets/ox-content-twitter",
          },
        },
        collections: options.collections,
      }),
      mimifuwaccContentEmbeds({
        articleOgImages: false,
        contentAssets: {
          sourceDir: resolve(options.srcDir),
          outputDir: join(outDir, "assets/content"),
        },
        twitter: {
          fetch: true,
          appearance: "full",
          mediaOutputDir: join(outDir, "assets/ox-content-twitter"),
          mediaPublicPath: "/assets/ox-content-twitter",
        },
      }),
    ],
  });
  try {
    const collectionModule = await server.ssrLoadModule("virtual:ox-content/collections");
    if (typeof collectionModule.getCollection !== "function") {
      throw new Error("Ox Content collections virtual module does not export getCollection");
    }
    const collections = Object.fromEntries(
      Object.keys(options.collections).map((name) => [name, collectionModule.getCollection(name)]),
    );
    await cacheArticleOgImages(collections);
    await writeContentPayload(outDir, collections);
  } finally {
    await server.close();
  }

  try {
    const payload = await collectPayload(outDir);
    const revision = getRevision();
    const { bucket, accountId } = await getStorageTarget(appRoot);
    const env = {
      ...process.env,
      ...(accountId ? { CLOUDFLARE_ACCOUNT_ID: accountId } : {}),
    };

    for (const file of payload) {
      uploadObject(appRoot, env, bucket, `content/revisions/${revision}/${file.path}`, file);
      console.info(`Uploaded ${file.path}`);
    }

    const manifest = join(outDir, "active-revision.json");
    await writeFile(manifest, `${JSON.stringify({ revision })}\n`);
    uploadObject(appRoot, env, bucket, "content/active-revision.json", {
      path: "content/active-revision.json",
      file: manifest,
      contentType: "application/json; charset=utf-8",
    });
    console.info(`Published content revision ${revision} for ${targetUrl.origin}`);
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
}

async function cacheArticleOgImages(collections: Record<string, ContentEntry[]>) {
  if (!process.env.OG_IMAGE_CACHE_DIR) return;

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !apiToken) {
    throw new Error(
      "Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN to generate article OG images",
    );
  }

  const entries = Object.entries(collections).flatMap(([section, articles]) => {
    if (section !== "posts" && section !== "works") return [];
    return articles.flatMap((article) => {
      const path = article.path.replace(/^\/+|\/+$/g, "");
      if (!path.startsWith(`${section}/`)) return [];
      const frontmatter = article.frontmatter ?? {};
      const date = frontmatter.date;
      const tags =
        section === "posts" ? frontmatter.tags : (frontmatter.technologies ?? frontmatter.tags);
      return [
        {
          title: article.title,
          date:
            typeof date === "string" ? date : date instanceof Date ? date.toISOString() : undefined,
          tags: Array.isArray(tags)
            ? tags.filter((tag): tag is string => typeof tag === "string")
            : undefined,
          section: section as "posts" | "works",
        },
      ];
    });
  });

  for (let offset = 0; offset < entries.length; offset += 4) {
    await Promise.all(
      entries
        .slice(offset, offset + 4)
        .map((data) => screenshotArticleOgHtml(createArticleOgHtml(data), { accountId, apiToken })),
    );
  }
}

async function getStorageTarget(appRoot: string) {
  const configPath = join(appRoot, ".void-wrangler.jsonc");
  let config: { account_id?: string; r2_buckets?: { binding?: string; bucket_name?: string }[] } =
    {};
  try {
    config = JSON.parse(await readFile(configPath, "utf8")) as typeof config;
  } catch {
    if (!process.env.CONTENT_BUCKET) {
      throw new Error(`Could not read ${configPath}; deploy the site before publishing content`);
    }
  }
  const bucket =
    process.env.CONTENT_BUCKET ??
    config.r2_buckets?.find((binding) => binding.binding === "STORAGE")?.bucket_name;
  if (!bucket) throw new Error(`No STORAGE R2 bucket found in ${configPath}`);
  if (!process.env.CLOUDFLARE_API_TOKEN) {
    throw new Error("Set CLOUDFLARE_API_TOKEN to publish content to R2");
  }
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID ?? config.account_id;
  if (!accountId) throw new Error("Set CLOUDFLARE_ACCOUNT_ID to publish content to R2");
  return { bucket, accountId };
}

function uploadObject(
  cwd: string,
  env: NodeJS.ProcessEnv,
  bucket: string,
  key: string,
  file: PayloadFile,
) {
  execFileSync(
    process.env.CF_BIN ?? join(cliRoot, "node_modules", ".bin", "cf"),
    [
      "r2",
      "objects",
      "put",
      key,
      "--bucket-name",
      bucket,
      "--file",
      file.file,
      "--content-type",
      file.contentType,
    ],
    { cwd, env, stdio: "inherit" },
  );
}

function flattenPlugins(plugins: unknown): unknown[] {
  if (!Array.isArray(plugins)) return plugins === undefined ? [] : [plugins];
  return plugins.flatMap(flattenPlugins);
}

interface PayloadFile {
  path: string;
  file: string;
  contentType: string;
}

async function collectPayload(outDir: string): Promise<PayloadFile[]> {
  const files: string[] = [];
  async function walk(directory: string) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.isFile()) files.push(path);
    }
  }
  await walk(outDir);

  const publishable = files
    .map((file) => ({ file, path: relative(outDir, file).split(sep).join("/") }))
    .filter(
      ({ path }) =>
        path === "og-image-urls.json" ||
        (/^assets\/(?:ox-content-[a-zA-Z0-9._/-]+|content\/[a-zA-Z0-9._/-]+)$/.test(path) &&
          !path.split("/").includes("..")),
    );

  const required = ["og-image-urls.json"];
  const found = new Set(publishable.map(({ path }) => path));
  const missing = required.filter((path) => !found.has(path));
  if (missing.length) {
    throw new Error(`Build output is missing publish files: ${missing.join(", ")}`);
  }

  return publishable.map(({ file, path }) => ({
    path,
    file,
    contentType: path.endsWith(".json")
      ? "application/json; charset=utf-8"
      : contentTypeForPath(file),
  }));
}

interface ContentEntry {
  path: string;
  title: string;
  frontmatter?: Record<string, unknown>;
  html?: string;
}

function getOgImageUrls(collections: Record<string, ContentEntry[]>) {
  const urls = new Set<string>();
  for (const entry of Object.values(collections).flat()) {
    const html = entry.html ?? "";
    for (const match of html.matchAll(
      /<img\b(?=[^>]*\bclass=["'][^"']*\box-ogp-image\b[^"']*["'])(?=[^>]*\bsrc=["'](https?:\/\/[^"']+)["'])[^>]*>/gi,
    )) {
      try {
        const url = new URL(match[1].replace(/&amp;/g, "&"));
        if (url.protocol === "https:" && !url.username && !url.password) urls.add(url.href);
      } catch {
        // Skip malformed image URLs; they cannot be fetched by the Worker proxy.
      }
    }
  }
  return [...urls];
}

async function writeContentPayload(outDir: string, collections: Record<string, ContentEntry[]>) {
  await writeFile(
    join(outDir, "og-image-urls.json"),
    `${JSON.stringify(getOgImageUrls(collections))}\n`,
  );
}

function getRevision() {
  const fromEnvironment = process.env.CONTENT_REVISION ?? process.env.GITHUB_SHA;
  if (fromEnvironment && /^[a-f0-9]{7,64}$/i.test(fromEnvironment)) return fromEnvironment;
  try {
    const revision = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    if (/^[a-f0-9]{7,64}$/i.test(revision)) return revision;
  } catch {
    // Local source archives may not have a Git checkout; use a unique revision for that deploy.
  }
  return Date.now().toString(16).padStart(7, "0");
}

await program.parseAsync(process.argv);

async function runPageCommand(
  action: "dev" | "build" | "deploy",
  args: string[],
  cwd: string,
  extraEnv: NodeJS.ProcessEnv = {},
) {
  const executable = action === "deploy" ? "void" : "vp";
  const commandArgs = action === "deploy" ? ["deploy", ...args] : [action, ...args];
  const packageManifest = JSON.parse(await readFile(join(cliRoot, "package.json"), "utf8")) as {
    version?: string;
  };
  const binDirectory = join(cliRoot, "node_modules", ".bin");
  const env = {
    ...process.env,
    ...extraEnv,
    APP_VERSION:
      process.env.APP_VERSION ??
      (packageManifest.version ? `v${packageManifest.version.replace(/^v/, "")}` : "dev"),
    PATH: `${binDirectory}${process.platform === "win32" ? ";" : ":"}${process.env.PATH ?? ""}`,
  };
  await new Promise<void>((resolvePromise, rejectPromise) => {
    const child = spawn(executable, commandArgs, {
      cwd,
      env,
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    child.once("error", (error) => {
      rejectPromise(
        new Error(`Could not run ${executable}; make sure it is available in this project.`, {
          cause: error,
        }),
      );
    });
    child.once("exit", (code, signal) => {
      if (code === 0 || signal === "SIGINT" || signal === "SIGTERM") resolvePromise();
      else
        rejectPromise(new Error(`${executable} ${commandArgs.join(" ")} exited with code ${code}`));
    });
  });
}

interface SiteEntry {
  path: string;
  title: string;
  description?: string;
  html?: string;
  frontmatter?: Record<string, unknown>;
}

interface SitePage {
  title: string;
  description?: string;
  date?: string;
  tags: string[];
  technologies: string[];
  url: string;
  ogImage: string;
  ogPreview: string;
  html: string;
}

async function runContentSite({
  action,
  contentDir,
  outputDir,
  port,
}: {
  action: "dev" | "build";
  contentDir: string;
  outputDir: string;
  port: number;
}) {
  const root = process.cwd();
  const templateRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../site");
  const requireFromCli = createRequire(import.meta.url);
  const oxContentPath = requireFromCli.resolve("@ox-content/vite-plugin");
  const { oxContent } = (await import(pathToFileURL(oxContentPath).href)) as {
    oxContent: (options: Record<string, unknown>) => PluginOption;
  };
  const contentPlugin = oxContent({
    srcDir: contentDir,
    ssg: false,
    search: false,
    docs: false,
    ogViewer: false,
    highlight: true,
    gfm: true,
    cards: true,
    containers: { types: { message: { title: "Info" } } },
    embeds: { github: true, openGraph: true, twitter: { fetch: false, appearance: "full" } },
    collections: {
      posts: { source: "posts/**/*", include: ["html"] },
      works: { source: "works/**/*", include: ["html"] },
    },
  });
  const assetStagingRoot =
    action === "build" ? await mkdtemp(join(tmpdir(), "mimifuwacc-assets-")) : undefined;
  const contentTransform = mimifuwaccContentEmbeds({
    articleOgImages: false,
    contentAssets: {
      sourceDir: contentDir,
      ...(assetStagingRoot ? { outputDir: join(assetStagingRoot, "assets/content") } : {}),
    },
    twitter: { fetch: false, appearance: "full" },
  });
  const contentServer = await createServer({
    configFile: false,
    root,
    logLevel: "error",
    server: { middlewareMode: true, hmr: false },
    appType: "custom",
    plugins: [contentPlugin, contentTransform],
  });
  contentServer.watcher.add(contentDir);
  let pages: Record<"posts" | "works", SitePage[]> = { posts: [], works: [] };
  const loadPages = async () => {
    const module = (await contentServer.ssrLoadModule("virtual:ox-content/collections")) as {
      getCollection(name: string): SiteEntry[];
    };
    pages = {
      posts: mapSiteEntries(module.getCollection("posts"), "posts"),
      works: mapSiteEntries(module.getCollection("works"), "works"),
    };
  };
  await loadPages();

  const ogData = (pathname: string) => {
    const page = [...pages.posts, ...pages.works].find((entry) => entry.ogImage === `/${pathname}`);
    if (!page) return undefined;
    const section: "posts" | "works" = page.url.startsWith("/works/") ? "works" : "posts";
    return {
      title: page.title,
      date: page.date,
      tags: section === "works" && page.technologies.length ? page.technologies : page.tags,
      section,
    };
  };
  const content = () => JSON.stringify(pages);
  const images = new Map<string, Buffer>();
  const sitePlugin: Plugin = {
    name: "@mimifuwa.cc/cli:content-site",
    configureServer(server) {
      if (action === "dev") {
        server.middlewares.use(createLocalContentAssetMiddleware(contentDir));
      }
      server.watcher.add(contentDir);
      server.middlewares.use((request, response, next) => {
        const pathname = new URL(request.url ?? "/", "http://localhost").pathname.slice(1);
        if (pathname === "__mimifuwacc/content.json") {
          response.statusCode = 200;
          response.setHeader("content-type", "application/json; charset=utf-8");
          response.setHeader("cache-control", "no-store");
          response.end(content());
          return;
        }
        const previewMatch = pathname.match(/^__og\/(posts|works)\/(.+)\.html$/);
        if (previewMatch) {
          const data = ogData(`og/${previewMatch[1]}/${previewMatch[2]}.png`);
          if (!data) return next();
          response.statusCode = 200;
          response.setHeader("content-type", "text/html; charset=utf-8");
          response.setHeader("cache-control", "no-store");
          response.end(createArticleOgHtml(data));
          return;
        }
        next();
      });
    },
    async handleHotUpdate({ file, server }) {
      if (!file.startsWith(`${contentDir}${sep}`) || !/\.mdx?$/.test(file)) return;
      contentServer.moduleGraph.invalidateAll();
      await loadPages();
      images.clear();
      server.ws.send({ type: "full-reload" });
      return [];
    },
    async generateBundle() {
      this.emitFile({ type: "asset", fileName: "__mimifuwacc/content.json", source: content() });
      const entries = [...pages.posts, ...pages.works];
      let missingCredentials = 0;
      for (let offset = 0; offset < entries.length; offset += 4) {
        const chunk = entries.slice(offset, offset + 4);
        const results = await Promise.all(
          chunk.map(
            async (page) =>
              [
                page.ogImage.slice(1),
                await screenshotArticleOgHtml(createArticleOgHtml(ogData(page.ogImage.slice(1))!)),
              ] as const,
          ),
        );
        for (const [fileName, image] of results) {
          if (image) images.set(fileName, image);
          else missingCredentials += 1;
        }
      }
      if (missingCredentials) {
        this.warn(
          `Skipped ${missingCredentials} article OG screenshots because CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are not set. Preview HTML is available at /__og/<article-path>.html during development.`,
        );
      }
      for (const [fileName, source] of images) {
        this.emitFile({ type: "asset", fileName, source });
      }
    },
  };

  if (action === "dev") {
    const server = await createServer({
      configFile: false,
      root: templateRoot,
      plugins: [sitePlugin],
      server: { host: "127.0.0.1", port, strictPort: true },
    });
    try {
      await server.listen();
      server.printUrls();
      const close = async () => {
        await Promise.all([server.close(), contentServer.close()]);
        process.exit(0);
      };
      process.once("SIGINT", close);
      process.once("SIGTERM", close);
    } catch (error) {
      await Promise.all([server.close(), contentServer.close()]);
      throw error;
    }
    return;
  }

  try {
    await rm(outputDir, { recursive: true, force: true });
    if (assetStagingRoot) {
      await cp(join(assetStagingRoot, "assets/content"), join(outputDir, "assets/content"), {
        recursive: true,
        force: true,
      }).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
      });
    }
    await viteBuild({
      configFile: false,
      root: templateRoot,
      base: "/",
      publicDir: false,
      plugins: [sitePlugin],
      build: { outDir: outputDir, emptyOutDir: false },
    });
    const indexHtml = await readFile(join(outputDir, "index.html"));
    for (const section of ["posts", "works"] as const) {
      const routes = new Set([`/${section}/`]);
      for (const page of pages[section]) routes.add(page.url);
      for (const route of routes) {
        const directory = resolve(outputDir, route.replace(/^\/+/, ""));
        if (!directory.startsWith(`${outputDir}${sep}`)) continue;
        await mkdir(directory, { recursive: true });
        await writeFile(join(directory, "index.html"), indexHtml);
      }
    }
  } finally {
    await contentServer.close();
    if (assetStagingRoot) await rm(assetStagingRoot, { recursive: true, force: true });
  }
}

function mapSiteEntries(entries: SiteEntry[], section: "posts" | "works"): SitePage[] {
  return entries.flatMap((entry) => {
    const path = entry.path.replace(/\/+$/, "") || `/${section}`;
    if (path === `/${section}` || path === section) return [];
    const frontmatter = entry.frontmatter ?? {};
    const dateValue = frontmatter.date;
    const tags = Array.isArray(frontmatter.tags)
      ? frontmatter.tags.filter((tag): tag is string => typeof tag === "string")
      : [];
    const technologies = Array.isArray(frontmatter.technologies)
      ? frontmatter.technologies.filter((tag): tag is string => typeof tag === "string")
      : [];
    return [
      {
        title: entry.title,
        description:
          entry.description ??
          (typeof frontmatter.excerpt === "string" ? frontmatter.excerpt : undefined),
        date:
          dateValue instanceof Date
            ? dateValue.toISOString().slice(0, 10)
            : typeof dateValue === "string"
              ? dateValue
              : undefined,
        tags,
        technologies,
        url: `/${path.replace(/^\/+/, "")}/`,
        ogImage: `/og/${path.replace(/^\/+|\/+$/g, "")}.png`,
        ogPreview: `/__og/${path.replace(/^\/+|\/+$/g, "")}.html`,
        html: entry.html ?? "",
      },
    ];
  });
}
