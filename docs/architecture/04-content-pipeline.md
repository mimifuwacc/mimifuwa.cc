# Content pipeline

The source of truth for posts and work entries is the `mimifuwa.cc-content` repository. It stores Markdown under `articles/posts` and `articles/works`.

## Local preview

The content repository uses the standalone `mimifuwacc` CLI. `mimifuwacc content dev` serves the repository's articles in the bundled site, and `mimifuwacc content build` builds that same site for CI.

```sh
mimifuwacc content dev
mimifuwacc content build
```

When developing the site itself, the app uses fictional fixtures bundled at `packages/sample-content/articles`:

```sh
vp run dev
```

## Build and publish

The production site builds its page HTML directly from the Ox Content collections during SSG. The content CLI publishes embedded media and the allowlist for remote Open Graph images to the `STORAGE` R2 bucket, then switches the active revision pointer after the files are uploaded. Asset routes read only the active revision, so an incomplete upload is not shown to visitors. Article and site data is compiled into the static pages and is not fetched through runtime JSON APIs.

## Deployment

- A push to `main` deploys the Worker configured by the `preview` GitHub environment and publishes `packages/sample-content/articles` to its R2 bucket.
- A pull request to `mimifuwa.cc-content` deploys a Worker named `mimifuwa-cc-pr-<number>` on `workers.dev`, using the pull request's immutable content revision. Closing the pull request deletes the Worker.
- A version prerelease tag such as `v5.0.0-dev.0` or `v5.0.0-alpha.0` publishes the CLI under its prerelease GitHub Packages tag, deploys the preview Worker, and publishes the bundled sample articles.
- A stable version tag such as `v5.0.0` publishes the CLI under GitHub Packages' `latest` tag and deploys production with the `mimifuwa.cc-content` `main` branch as its SSG source.
- Every merge to `mimifuwa.cc-content` `main` publishes its content revision to R2, then rebuilds and deploys production using the CLI's bundled site and the merged Markdown and JSON files.
