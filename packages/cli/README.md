# @mimifuwacc/mimifuwa.cc-cli

Standalone commands for developing, building, publishing content assets, and
deploying a site that uses Ox Content.

## Install from the repository

The repository is public, so pnpm can install the CLI directly from GitHub:

```sh
pnpm add -D 'github:mimifuwacc/mimifuwa.cc#main&path:/packages/cli'
```

The lockfile records the commit. Run `pnpm update @mimifuwacc/mimifuwa.cc-cli`
to update it.

## Content repository commands

Run these commands from a content repository with `articles/posts/` and
`articles/works/`:

```sh
mimifuwacc dev
mimifuwacc build
```

`dev` serves the current repository's Markdown through the bundled preview
site. Changes to articles reload the page. `build` creates a static preview in
`dist/`; Cloudflare Browser Rendering credentials enable article OG image
generation. Set `OG_IMAGE_CACHE_DIR` to reuse generated images between builds.
Neither command needs the site's Vite project.

## Site project commands

Run commands from the site project directory, which contains `vite.config.ts`.
In this repository, `vp run --filter @mimifuwacc/mimifuwa.cc-cli build` builds
the workspace CLI first; the root `vp run dev` command does this automatically.

```sh
mimifuwacc dev
mimifuwacc build
mimifuwacc publish
mimifuwacc deploy --platform cloudflare
```

`dev` and `build` invoke Vite+ for the site. By default, the site reads its
fictional sample content from `packages/preview`; set `CONTENT_DIR` and
`CONTENT_DATA_DIR` to use another source.

`publish` reads the `mimifuwaccContent` configuration in `vite.config.ts`,
collects embedded media and remote Open Graph image URLs, uploads those assets
to the configured `STORAGE` R2 bucket, then updates the active revision pointer.
It requires `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, and access to the
Cloudflare `cf` CLI. It does not build or deploy the pages.

`deploy` passes its arguments to Void's `void deploy` command. It deploys the
site pages and Worker; it does not publish content assets.

## Content and deployment configuration

Configure the Ox Content source in `vite.config.ts`:

```ts
import { mimifuwaccContent } from "@mimifuwacc/mimifuwa.cc-cli/vite";

export default defineConfig({
  plugins: [
    mimifuwaccContent({
      target: { url: "https://example.com" },
      srcDir: "./articles",
      collections: {
        posts: { source: "posts/**/*", include: ["html"] },
        works: { source: "works/**/*", include: ["html"] },
      },
    }),
  ],
});
```

The content repository's CI runs `mimifuwacc build`. Its deployment workflow
checks out the site release and invokes `mimifuwacc publish` followed by
`mimifuwacc deploy`. The site repository uses `packages/preview` as fictional
content for local development and preview deployments.
