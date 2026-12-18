#!/usr/bin/env node
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  chmod,
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { execFileSync, spawn } from "node:child_process";
import { Command } from "commander";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createServer, loadConfigFromFile, type PluginOption } from "vite";
import { mimifuwaccContentOptions, type MimifuwaccContentOptions } from "./config.js";
import { createArticleOgHtml, screenshotArticleOgHtml } from "./og-image.js";
import { contentTypeForPath, mimifuwaccContentEmbeds } from "./vite.js";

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
  .option("--data <directory>", "Content data directory", "data")
  .option("--port <port>", "Preview server port", "5173")
  .action(async (options: { content: string; data: string; port: string }) => {
    const port = Number(options.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error("--port must be an integer between 1 and 65535");
    }
    await runPageCommand("dev", ["--host", "localhost", "--port", String(port)], bundledSiteRoot, {
      CONTENT_DIR: resolve(options.content),
      CONTENT_DATA_DIR: resolve(options.data),
      DEPLOY_ENV: "local",
    });
  });
content
  .command("build")
  .description("Build the website with the current articles")
  .option("--content <directory>", "Article directory", "articles")
  .option("--data <directory>", "Content data directory", "data")
  .option("--output <directory>", "Build output directory", "dist")
  .action(async (options: { content: string; data: string; output: string }) => {
    await runPageCommand("build", ["--emptyOutDir"], bundledSiteRoot, {
      CONTENT_DIR: resolve(options.content),
      CONTENT_DATA_DIR: resolve(options.data),
      DEPLOY_ENV: "local",
      WEB_OUTPUT_DIR: resolve(options.output),
      CF_DEPLOY_ENABLED: "0",
    });
  });
content
  .command("publish")
  .description("Publish article assets to the configured R2 bucket")
  .option("--no-activate", "Publish this revision without changing the active content revision")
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

async function publishContent(publishOptions: { activate: boolean } = { activate: true }) {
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
        resources: { dedupe: true },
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
          outputDir: outDir,
        },
        resources: { dedupe: true },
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
    const { bucket, accountId } = await getStorageTarget();
    const env = {
      ...process.env,
      ...(accountId ? { CLOUDFLARE_ACCOUNT_ID: accountId } : {}),
    };

    const payloadAssets = await Promise.all(
      payload.map(async (file) => ({ file, key: `content/assets/${await hashFile(file.file)}` })),
    );
    const assets = await getExistingContentAssets(accountId, bucket, env, payloadAssets);
    const manifest: Record<string, { key: string }> = {};
    const uploaded = new Set<string>();
    let reused = 0;
    for (const { file, key } of payloadAssets) {
      manifest[file.path] = { key };
      if (assets.has(key) || uploaded.has(key)) {
        reused += 1;
        continue;
      }
      uploadObject(env, bucket, key, file);
      uploaded.add(key);
      console.info(`Uploaded ${file.path}`);
    }

    const manifestPath = join(outDir, "assets.json");
    await writeFile(manifestPath, `${JSON.stringify({ version: 1, files: manifest })}\n`);
    uploadObject(env, bucket, `content/revisions/${revision}/assets.json`, {
      path: "assets.json",
      file: manifestPath,
      contentType: "application/json; charset=utf-8",
    });
    console.info(
      `Published ${Object.keys(manifest).length} asset references (${uploaded.size} uploaded, ${reused} reused)`,
    );

    if (publishOptions.activate) {
      const activeManifest = join(outDir, "active-revision.json");
      await writeFile(activeManifest, `${JSON.stringify({ revision })}\n`);
      uploadObject(env, bucket, "content/active-revision.json", {
        path: "content/active-revision.json",
        file: activeManifest,
        contentType: "application/json; charset=utf-8",
      });
      console.info(`Published active content revision ${revision} for ${targetUrl.origin}`);
    } else {
      console.info(
        `Published content revision ${revision} for ${targetUrl.origin} without activating it`,
      );
    }
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
}

async function hashFile(file: string) {
  return createHash("sha256")
    .update(await readFile(file))
    .digest("hex");
}

async function getExistingContentAssets(
  accountId: string,
  bucket: string,
  env: NodeJS.ProcessEnv,
  payload: { file: PayloadFile; key: string }[],
) {
  const token = env.CLOUDFLARE_API_TOKEN;
  if (!token) throw new Error("Set CLOUDFLARE_API_TOKEN to publish content to R2");
  const requiredKeys = new Set(payload.map(({ key }) => key));
  const existing = new Set<string>();
  const shards = new Set(
    [...requiredKeys].map((key) =>
      key.slice("content/assets/".length, "content/assets/".length + 1),
    ),
  );

  await Promise.all(
    [...shards].map(async (shard) => {
      let cursor: string | undefined;
      do {
        const url = new URL(
          `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${encodeURIComponent(bucket)}/objects`,
        );
        url.searchParams.set("prefix", `content/assets/${shard}`);
        url.searchParams.set("per_page", "1000");
        if (cursor) url.searchParams.set("cursor", cursor);
        const response = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
        if (!response.ok) {
          throw new Error(`Could not check existing content assets in R2 (${response.status})`);
        }
        const body = (await response.json()) as {
          success?: boolean;
          result?: { key?: string }[];
          result_info?: { cursor?: string | null };
          errors?: { message?: string }[];
        };
        if (!body.success || !Array.isArray(body.result)) {
          throw new Error(body.errors?.[0]?.message ?? "Invalid response while listing R2 assets");
        }
        for (const object of body.result) {
          if (object.key && requiredKeys.has(object.key)) existing.add(object.key);
        }
        cursor = body.result_info?.cursor || undefined;
      } while (cursor);
    }),
  );
  return existing;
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

async function getStorageTarget() {
  const bucket = process.env.CONTENT_BUCKET;
  if (!bucket) throw new Error("Set CONTENT_BUCKET to publish content to R2");
  if (!process.env.CLOUDFLARE_API_TOKEN) {
    throw new Error("Set CLOUDFLARE_API_TOKEN to publish content to R2");
  }
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!accountId) throw new Error("Set CLOUDFLARE_ACCOUNT_ID to publish content to R2");
  return { bucket, accountId };
}

function uploadObject(env: NodeJS.ProcessEnv, bucket: string, key: string, file: PayloadFile) {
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
    { cwd: process.cwd(), env, stdio: "inherit" },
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
  if (action === "deploy") {
    const missing = [
      "CLOUDFLARE_ACCOUNT_ID",
      "CLOUDFLARE_API_TOKEN",
      "CLOUDFLARE_WORKER_NAME",
      "CONTENT_BUCKET",
    ].filter((name) => !process.env[name] && !extraEnv[name]);
    if (missing.length) throw new Error(`Set ${missing.join(", ")} before deploying the site`);

    const hasSpotifyCredentials =
      !!(extraEnv.SPOTIFY_CLIENT_ID ?? process.env.SPOTIFY_CLIENT_ID) &&
      !!(extraEnv.SPOTIFY_CLIENT_SECRET ?? process.env.SPOTIFY_CLIENT_SECRET);
    const clientId = extraEnv.SPOTIFY_CLIENT_ID ?? process.env.SPOTIFY_CLIENT_ID;
    const clientSecret = extraEnv.SPOTIFY_CLIENT_SECRET ?? process.env.SPOTIFY_CLIENT_SECRET;
    if ((clientId || clientSecret) && !hasSpotifyCredentials) {
      throw new Error("Set both SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET to configure Spotify");
    }

    const packageManifest = JSON.parse(await readFile(join(cliRoot, "package.json"), "utf8")) as {
      version?: string;
    };
    const binDirectory = join(cliRoot, "node_modules", ".bin");
    await deployWithCf(args, cwd, {
      ...process.env,
      ...extraEnv,
      APP_VERSION:
        extraEnv.APP_VERSION ??
        process.env.APP_VERSION ??
        (packageManifest.version ? `v${packageManifest.version.replace(/^v/, "")}` : "dev"),
      PATH: `${binDirectory}${process.platform === "win32" ? ";" : ":"}${process.env.PATH ?? ""}`,
    });
    return;
  }

  const packageManifest = JSON.parse(await readFile(join(cliRoot, "package.json"), "utf8")) as {
    version?: string;
  };
  const binDirectory = join(cliRoot, "node_modules", ".bin");
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...extraEnv,
    CF_DEPLOY_ENABLED: extraEnv.CF_DEPLOY_ENABLED ?? "1",
    APP_VERSION:
      process.env.APP_VERSION ??
      (packageManifest.version ? `v${packageManifest.version.replace(/^v/, "")}` : "dev"),
    PATH: `${binDirectory}${process.platform === "win32" ? ";" : ":"}${process.env.PATH ?? ""}`,
  };
  if (action === "build") {
    await runCli("vp", [action, ...args], { ...env, CF_DEPLOY_ENABLED: "0" });
    return;
  }
  if (env.CF_DEPLOY_ENABLED !== "1") {
    await runCli("vp", [action, ...args]);
    return;
  }

  const configPath = join(cwd, "wrangler.jsonc");
  const previousConfig = await readOptionalTextFile(configPath);
  const devVarsPath = join(cwd, ".dev.vars");
  const hasSpotifyCredentials = !!env.SPOTIFY_CLIENT_ID && !!env.SPOTIFY_CLIENT_SECRET;
  if (
    action === "dev" &&
    (env.SPOTIFY_CLIENT_ID || env.SPOTIFY_CLIENT_SECRET) &&
    !hasSpotifyCredentials
  ) {
    throw new Error("Set both SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET for local Spotify data");
  }
  const previousDevVars =
    action === "dev" && hasSpotifyCredentials ? await readOptionalDevVars(devVarsPath) : undefined;
  const config = {
    $schema: "node_modules/wrangler/config-schema.json",
    name: env.CLOUDFLARE_WORKER_NAME ?? "mimifuwa-cc-local",
    main: "src/worker.ts",
    compatibility_date: "2026-12-17",
    compatibility_flags: ["fetch_redirect_error"],
    cache: { enabled: true, cross_version_cache: false },
    assets: {
      binding: "ASSETS",
      directory: relative(cwd, resolve(env.WEB_OUTPUT_DIR ?? join(cwd, "dist/client")))
        .split(sep)
        .join("/"),
      run_worker_first: ["/api/*"],
    },
    r2_buckets: [
      {
        binding: "STORAGE",
        bucket_name: env.CONTENT_BUCKET ?? "mimifuwa-cc-local-storage",
      },
    ],
    ...(env.SPOTIFY_PLAYLIST_ID ? { vars: { SPOTIFY_PLAYLIST_ID: env.SPOTIFY_PLAYLIST_ID } } : {}),
  };

  try {
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);
    if (action === "dev" && env.SPOTIFY_CLIENT_ID && env.SPOTIFY_CLIENT_SECRET) {
      const appendedVars = [
        `SPOTIFY_CLIENT_ID=${JSON.stringify(env.SPOTIFY_CLIENT_ID)}`,
        `SPOTIFY_CLIENT_SECRET=${JSON.stringify(env.SPOTIFY_CLIENT_SECRET)}`,
      ].join("\n");
      const base = (previousDevVars?.contents ?? "")
        .split(/\r?\n/)
        .filter((line) => !/^\s*SPOTIFY_CLIENT_(?:ID|SECRET)\s*=/.test(line))
        .join("\n");
      await writeFile(
        devVarsPath,
        `${base}${base && !base.endsWith("\n") ? "\n" : ""}${appendedVars}\n`,
        { mode: 0o600 },
      );
      await chmod(devVarsPath, 0o600);
    }
    await runCli("vp", [action, ...args]);
  } finally {
    if (previousConfig === undefined) await rm(configPath, { force: true });
    else await writeFile(configPath, previousConfig);
    if (previousDevVars) {
      await writeFile(devVarsPath, previousDevVars.contents);
      await chmod(devVarsPath, previousDevVars.mode);
    } else if (action === "dev" && hasSpotifyCredentials) {
      await rm(devVarsPath, { force: true });
    }
  }

  async function runCli(
    executable: string,
    commandArgs: string[],
    childEnv: NodeJS.ProcessEnv = env,
  ) {
    await new Promise<void>((resolvePromise, rejectPromise) => {
      const child = spawn(executable, commandArgs, {
        cwd,
        env: childEnv,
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
          rejectPromise(
            new Error(`${executable} ${commandArgs.join(" ")} exited with code ${code}`),
          );
      });
    });
  }
}

async function deployWithCf(args: string[], sourceRoot: string, env: NodeJS.ProcessEnv) {
  const stageRoot = await mkdtemp(join(tmpdir(), "mimifuwacc-web-deploy-"));
  const stageWebRoot = join(stageRoot, "web");
  const secretsPath = join(stageRoot, "secrets.json");
  const dependencyNodeModules =
    createRequire(import.meta.url)
      .resolve.paths("@cloudflare/vite-plugin")
      ?.find((path) => existsSync(join(path, "@cloudflare", "vite-plugin"))) ??
    join(cliRoot, "node_modules");
  const filteredArgs = args.filter((arg) => arg !== "--platform" && arg !== "cloudflare");
  const spotifyClientId = env.SPOTIFY_CLIENT_ID;
  const spotifyClientSecret = env.SPOTIFY_CLIENT_SECRET;

  try {
    await cp(sourceRoot, stageWebRoot, {
      recursive: true,
      filter: (path) => {
        const relativePath = relative(sourceRoot, path);
        return (
          !relativePath
            .split(sep)
            .some((part) =>
              [
                ".git",
                ".cloudflare",
                ".wrangler",
                ".vite",
                ".cache",
                "dist",
                "node_modules",
              ].includes(part),
            ) &&
          !relativePath.startsWith(".env") &&
          !relativePath.startsWith(".dev.vars") &&
          !relativePath.startsWith("wrangler.")
        );
      },
    });
    await symlink(dependencyNodeModules, join(stageRoot, "node_modules"), "dir");
    await symlink(dependencyNodeModules, join(stageWebRoot, "node_modules"), "dir");
    await symlink(join(cliRoot, "dist"), join(stageRoot, "dist"), "dir");
    await mkdir(join(stageRoot, "cli"));
    await symlink(join(cliRoot, "dist"), join(stageRoot, "cli", "dist"), "dir");
    await symlink(join(cliRoot, "sample-content"), join(stageRoot, "sample-content"), "dir");

    const deployArgs = ["deploy", ...filteredArgs];
    if (spotifyClientId && spotifyClientSecret) {
      await writeFile(
        secretsPath,
        JSON.stringify({
          SPOTIFY_CLIENT_ID: spotifyClientId,
          SPOTIFY_CLIENT_SECRET: spotifyClientSecret,
        }),
        { mode: 0o600 },
      );
      await chmod(secretsPath, 0o600);
      deployArgs.push("--secrets-file", secretsPath);
    }

    await new Promise<void>((resolvePromise, rejectPromise) => {
      const child = spawn(join(cliRoot, "node_modules", ".bin", "cf"), deployArgs, {
        cwd: stageWebRoot,
        env: { ...env, CF_DEPLOY_ENABLED: "1" },
        stdio: "inherit",
        shell: process.platform === "win32",
      });
      child.once("error", (error) => {
        rejectPromise(
          new Error("Could not run cf deploy; make sure cf is available in this project.", {
            cause: error,
          }),
        );
      });
      child.once("exit", (code, signal) => {
        if (code === 0 || signal === "SIGINT" || signal === "SIGTERM") resolvePromise();
        else rejectPromise(new Error(`cf ${deployArgs.join(" ")} exited with code ${code}`));
      });
    });
  } finally {
    await rm(stageRoot, { recursive: true, force: true });
  }
}

function isMissingFileError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

async function readOptionalTextFile(path: string) {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (isMissingFileError(error)) return undefined;
    throw error;
  }
}

async function readOptionalDevVars(path: string) {
  try {
    const [contents, fileInfo] = await Promise.all([readFile(path, "utf8"), stat(path)]);
    return { contents, mode: fileInfo.mode & 0o777 };
  } catch (error) {
    if (isMissingFileError(error)) return undefined;
    throw error;
  }
}
