# mimifuwa.cc

A personal website built with Vue and deployed to Cloudflare Workers. Ox Content
owns the content collections and static page generation; Vue supplies the site
components and custom host. The Vite configuration combines Ox Content, Vize,
and Cloudflare's Vite plugin. Whenever the `main` branch of
`mimifuwa.cc-content` is updated, the production pages are rebuilt and deployed
to a Cloudflare Worker. R2 serves content data and images used by the API.

## Development

Install Node.js 24.21 or later, then install the dependencies:

```sh
vp install
vp run dev
```

Local development uses fictional articles and site data bundled in the CLI.
To preview content from another directory of Markdown files, set `CONTENT_DIR`:

```sh
CONTENT_DIR=/path/to/articles mimifuwacc web dev
```

In `mimifuwa.cc-content`, run `mimifuwacc content dev` to preview articles and
`mimifuwacc content build` to build them. See [CLI documentation](./packages/cli/README.md)
for details.

## Checks

```sh
vp check
mimifuwacc web build
```

## Deployment

- Pushes to `main` are automatically deployed to <https://preview.mimifuwa.cc>.
  Posts and Works use fictional content bundled in the CLI.
- A `vX.Y.Z` tag publishes the CLI to GitHub Packages with the `latest` tag,
  deploys the production site using `main` from
  `mimifuwa.cc-content`, and then creates a GitHub Release. Merges to the content
  repository's `main` also redeploy the production site after publishing content
  to R2.
- A `vX.Y.Z-dev.N` or `vX.Y.Z-alpha.N` tag publishes the CLI to GitHub Packages
  with the matching prerelease tag, then deploys the preview Worker with sample
  articles bundled in the CLI.
- Cloudflare API tokens are stored as GitHub Actions environment secrets.
  Account IDs and Worker names are configured as environment variables. The
  preview environment is managed by this repository's Terraform configuration.

Create release tags from the latest `main` using the task that prompts for
confirmation:

```sh
vp run release -- v5.0.1
```

The task shows the target commit and deployment contents before tagging. It
creates and pushes a signed tag only if you confirm with `yes`. To review the
release without creating a tag, run `vp run release -- v5.0.1 --dry-run`.
