# web

Ox Content owns Markdown processing, collections, resource rewriting, and static page output. A custom Vue host renders the site's layout and pages, while a small Cloudflare Worker serves content assets from R2 and proxies allowlisted Open Graph images.

This site is bundled with `@mimifuwacc/mimifuwa.cc-cli` under `web/`. Local development uses the fictional articles and site data in `packages/sample-content/`. Production content is managed by the `mimifuwa.cc-content` repository and passed to the CLI through `CONTENT_DIR` and `CONTENT_DATA_DIR`.

Version tags publish the CLI package to GitHub Packages and create a GitHub Release; they do not deploy the site. A release opens an upgrade pull request in the content repository to pin the CLI and reusable workflows to that release. After the pull request is merged, the content repository publishes its assets and builds and deploys the bundled site. The Worker name and R2 bucket are supplied by each GitHub deployment environment. The preview name and custom domain are managed by Terraform. Production settings belong to the content repository.

`SITE_URL` sets the canonical origin used for page metadata and content publishing. It defaults to an empty string, so metadata URLs stay relative when it is unset. Deployment workflows pass the public URL for their environment.

Configure the `preview` GitHub Actions environment with the `CLOUDFLARE_API_TOKEN` secret. Terraform manages the `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_WORKER_NAME`, `CONTENT_BUCKET`, and `SITE_URL` variables.

Content pull request previews use separate Workers named `mimifuwa-cc-pr-<number>` on the account's `workers.dev` subdomain. They share the preview R2 bucket and use an immutable content revision, so concurrent previews do not change each other's content. The content repository supplies its preview bucket and Workers subdomain as workflow inputs; closing a pull request deletes its Worker and uploaded revision objects.

Cloudflare API tokens need these account permissions:

- Preview token: `Workers Scripts: Edit`, `Workers R2 Storage: Edit`, `Account Settings: Read`, and `Browser Run: Edit`.
- Production token in the `mimifuwa.cc-content` repository: the same permissions to generate article OG images.

Content is uploaded to the `STORAGE` bucket configured for each deployment. The workspace uses Cloudflare's `cf` CLI for R2 uploads and Wrangler for Worker deployment.

```sh
mimifuwacc web dev
mimifuwacc web build
mimifuwacc content publish
mimifuwacc web deploy --platform cloudflare
```

The On Repeat page fetches its playlist from `/api/spotify/on-repeat` after the
static page loads. Cloudflare Workers Cache stores successful responses for six
hours, including on `workers.dev` previews, and shares cache fills across edge
locations. The response is not retained by browsers, so they recheck the Worker
on each page load. Set `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` in the
deploy environment; the CLI installs them as Worker secrets after deployment.
`SPOTIFY_PLAYLIST_ID` can override the default playlist
(`07cQ6HJacPocpTInt52Taj`). The page stays visually blank while loading, never
renders sample tracks, and shows an error message if Spotify cannot be reached.

For local development, load the 1Password references and start the site with:

```sh
direnv exec . op run --env-file=infra/terraform/.env.op -- vp run dev
```

The CLI supplies credentials to the local Worker for the dev session and
removes its temporary secrets file when the server exits. If another Vite process
already holds the project lock, add `-- --port 5174 --bypass-lock` to the command.

For GitHub deployments, configure `SPOTIFY_CLIENT_ID` and
`SPOTIFY_CLIENT_SECRET` as secrets in the `preview` environment of the
`mimifuwa.cc` repository for `preview.mimifuwa.cc` deployments. Content PR
previews and production deployments run from `mimifuwa.cc-content`; configure
the same secrets in that repository's `preview` and `production` environments.
Set the `SPOTIFY_PLAYLIST_ID` Actions variable in each deploying repository and
environment to use a different playlist.

The CLI runs the bundled site project for build and deployment. Configure Cloudflare with `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, and `CLOUDFLARE_WORKER_NAME`.
