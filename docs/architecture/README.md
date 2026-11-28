# Site architecture

`apps/web` is the site's only application. Void generates page HTML from Ox Content during deployment and deploys the static pages with two asset routes as a Cloudflare Worker. Those routes serve embedded content assets and allowlisted Open Graph images from the active R2 revision; article and site data is static.

The source for production articles and work entries lives in `mimifuwa.cc-content`. `packages/preview` contains fictional article and site-data fixtures for local development and preview deployments.

The `mimifuwacc` CLI in `packages/cli` provides `dev`, `build`, `publish`, and `deploy`. In the content repository, `dev` and `build` work with its Markdown files. In the site project, `dev` and `build` run Vite+, `publish` uploads content assets, and `deploy` deploys the pages. See [the CLI guide](../../packages/cli/README.md).
