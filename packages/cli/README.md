# @mimifuwacc/mimifuwa.cc-cli

The CLI ships the complete `mimifuwa.cc` site and its Vite configuration,
including the Ox Content custom host, Vue components, and Cloudflare Worker
entry point. A content repository can build, publish, and deploy the site by
installing this package; it does not need to check out the site repository.

## Install from the repository

The repository is public, so pnpm can install the CLI directly from GitHub:

```sh
pnpm add -D 'github:mimifuwacc/mimifuwa.cc#main&path:/packages/cli'
```

The lockfile records the commit. Run `pnpm update @mimifuwacc/mimifuwa.cc-cli`
to update it.

## Commands

Run from a content repository with `articles/posts/`, `articles/works/`, and
`data/`:

```sh
mimifuwacc content dev
mimifuwacc content build
mimifuwacc content publish
mimifuwacc web deploy --platform cloudflare
```

`content dev` runs the bundled `mimifuwa.cc` site with the current repository's
articles and `data/` directory, so local previews use the same site components
and styles as deployment. It watches local article image files and refreshes the
preview when one changes. Open Graph and Twitter metadata are cached under
`.cache/ox-content/` between local runs, so repeated starts do not refetch every
embed. `content build` runs the bundled site's production build against the
current repository's articles and data, so CI checks the same app that is deployed.
Cloudflare Browser Rendering credentials enable article OG image generation. Set
`OG_IMAGE_CACHE_DIR` to reuse generated images between builds.

`content publish` builds the content with Ox Content and uploads embedded media,
article images referenced by relative Markdown paths, and remote Open Graph image
URLs to the configured R2 bucket, then activates that revision. Pass `--no-activate`
to upload a revision for an isolated preview without changing the active content.
Keep an article's image files beside its Markdown file and reference them with
paths such as `![Diagram](./diagram.png)`. `web deploy` builds and deploys the bundled
`mimifuwa.cc` site using the current content repository's Markdown and JSON data.

The `mimifuwa.cc` repository can run the bundled site directly with sample
content:

```sh
mimifuwacc web dev
mimifuwacc web build
```

## Configuration

Production workflows run `content publish` followed by `web deploy`. They provide `CONTENT_DIR`, `CONTENT_DATA_DIR`, `SITE_URL`,
`CONTENT_BUCKET`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_WORKER_NAME`, and
`CLOUDFLARE_API_TOKEN`. Set `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET`
for the On Repeat Worker endpoint; `web deploy` uploads them as Worker secrets
with the deployment.
Set `SPOTIFY_PLAYLIST_ID` to override the default playlist. Locally, `publish` and `deploy` need the Cloudflare
variables and credentials for the target Worker and R2 bucket. The CLI sets the
bundled site's working directory and package version automatically.

`vite.config.ts` is the app's single toolchain entry point. It configures Ox
Content page generation, Vize's Vue compiler and tooling, and Cloudflare's Vite
plugin. The CLI supplies a temporary Wrangler config for local development. For
deployment, `cf deploy` runs the Vite build and publishes the Worker version,
including declared secrets. The application source lives in `packages/web/`.
The CLI build copies it into `web/` inside the distributable package and
packages `packages/sample-content/` as the adjacent fixture.
