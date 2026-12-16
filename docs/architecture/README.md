# Site architecture

`packages/web` is the complete site application, bundled with the `mimifuwacc` CLI. Void generates page HTML from Ox Content during deployment and deploys the static pages with two asset routes as a Cloudflare Worker. Those routes serve embedded content assets and allowlisted Open Graph images from the active R2 revision; article and site data is static.

The source for production articles and work entries lives in `mimifuwa.cc-content`. Fictional article and site-data fixtures for local development and preview deployments are bundled at `packages/sample-content`.

The `mimifuwacc` CLI in `packages/cli` provides `content` and `web` command groups. `mimifuwacc content dev|build|publish` previews, builds, and publishes articles. `mimifuwacc web dev|build|deploy` develops, builds, and deploys the bundled website. See [the CLI guide](../../packages/cli/README.md).

The proposed Ox Content-first content and asset pipeline, with the site theme remaining custom, is described in [the design RFC](./05-ox-content-first-pipeline.md).
