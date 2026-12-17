# Preview infrastructure

This Terraform root manages the `preview` GitHub Actions environment and the
`preview.mimifuwa.cc` Worker custom domain in `mimifuwa.cc`. Production
configuration lives in the `mimifuwa.cc-content`
repository so each repository owns its own deployment settings.

| Setting                                          | Source                                                               |
| ------------------------------------------------ | -------------------------------------------------------------------- |
| Preview URL (`SITE_URL`)                         | Terraform variable                                                   |
| Cloudflare account ID (`CLOUDFLARE_ACCOUNT_ID`)  | Terraform-managed GitHub environment variable                        |
| Worker name (`CLOUDFLARE_WORKER_NAME`)           | GitHub Actions variable and Terraform input                          |
| Preview Spotify playlist (`SPOTIFY_PLAYLIST_ID`) | Terraform-managed `preview` environment variable in `mimifuwa.cc`    |
| Content Spotify playlist (`SPOTIFY_PLAYLIST_ID`) | Terraform-managed repository variable in `mimifuwa.cc-content`       |
| Cloudflare zone ID                               | Terraform variable                                                   |
| Cloudflare API token                             | 1Password for local Terraform; GitHub environment secret for Actions |
| Spotify client credentials                       | GitHub environment secrets; never Terraform state                    |

The CLI creates a temporary `wrangler.jsonc` for local development. Deployments
use `cf deploy` and the app's `cloudflare.config.ts`. The app's
`packages/web/vite.config.ts` combines the Ox Content custom host, Vize's Vue
toolchain, and Cloudflare's Vite plugin. This Terraform root manages GitHub and
domain configuration; it does not manage Worker scripts.

## Adopt existing settings

1. Enter `nix develop` (it provides OpenTofu, GitHub CLI, and 1Password CLI),
   enable 1Password CLI integration in the 1Password desktop app, then
   authenticate with `gh auth login`.
2. From `infra/terraform`, copy `state/.env.example` to `state/.env` and replace
   `<item-id>` with the ID from a copied 1Password secret reference. Keep it
   local; it is gitignored. This bootstrap environment needs only the
   Cloudflare account ID and token.
3. Create the state bucket using its bootstrap root. This root deliberately
   keeps local state because it creates the bucket that stores the main state:

   ```sh
   op run --env-file=state/.env -- tofu -chdir=state init
   op run --env-file=state/.env -- tofu -chdir=state apply
   ```

   The Cloudflare token needs Workers R2 Storage: Edit for this one-time
   bootstrap, in addition to Workers Scripts: Edit, Workers Routes: Edit, and
   Zone: Read for the `mimifuwa.cc` zone. Keep the bootstrap state backed up;
   if it is lost, import the bucket again with
   `tofu -chdir=state import cloudflare_r2_bucket.terraform_state ACCOUNT_ID/mimifuwa-cc-terraform-state/default`.

4. Create an R2 S3 API token restricted to the `mimifuwa-cc-terraform-state`
   bucket with Object Read & Write. Save its access key ID and secret in the
   `COMMON` section of the 1Password item. Also save
   `AWS_ENDPOINT_URL_S3=https://<account-id>.r2.cloudflarestorage.com` there.
   Then copy `infra/terraform/.env.example` to `.env`, replace `<item-id>` in
   the references, and keep it local. It reads all local Cloudflare and R2
   values from 1Password; the example itself contains no account-specific ID.
   Add them as repository secrets `TF_STATE_ACCESS_KEY_ID` and
   `TF_STATE_SECRET_ACCESS_KEY` in both `mimifuwa.cc` and
   `mimifuwa.cc-content`.
5. Ensure the site's repository variables (`SITE_URL`,
   `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ZONE_ID`,
   `CLOUDFLARE_WORKER_NAME`, and `CONTENT_BUCKET`) are present before the first
   plan so Terraform can import and manage them. The Terraform import blocks
   adopt existing repository variables; future changes are managed by Terraform.
6. Move the existing local state into R2. If this checkout has the existing
   `terraform.tfstate`, run:

   ```sh
   op run --env-file=.env -- tofu init -migrate-state
   ```

   If there is no local state, use `tofu init`. Inspect the plan and import any
   existing GitHub environment variables or custom domain that are not already
   in the state before applying. Never apply a plan that replaces or deletes
   existing deployment resources unexpectedly.

7. Site CI uses the content updater GitHub App; install it on both repositories
   and grant Administration: write so it can manage environments and content
   branch protection. Content CI uses its workflow token with Administration:
   write.

After setup, pull requests show a `tofu plan`, while pushes to `main` run
`tofu apply` against the same remote state. The workflow has a per-root
concurrency group and OpenTofu state locking. CI is gated by
The workflow applies on pushes to `main`, so create the shared state bucket,
migrate both existing state files, and configure the required secrets before
merging these workflow changes.

For local Terraform commands, 1Password provides the Cloudflare and R2
credentials. For CI, Cloudflare API tokens stay in GitHub environment secrets,
and the R2 access key pair is stored as repository secrets. Do not put any of
these credentials in `terraform.tfvars`, shell history, or committed files.

## Import existing site resources

Once the remote backend is initialized, import any existing resources that are
not already present in state, then inspect the plan before applying:

```sh
tofu plan
```

The Cloudflare provider can manage the custom domain only after the preview
Worker has been deployed once. Import existing resources when applicable:

```sh
tofu import github_repository_environment.preview mimifuwa.cc:preview
tofu plan
```

Import variables only if they already exist in `preview`:

```sh
tofu import github_actions_environment_variable.site_url mimifuwa.cc:preview:SITE_URL
tofu import github_actions_environment_variable.cloudflare_account_id mimifuwa.cc:preview:CLOUDFLARE_ACCOUNT_ID
tofu import github_actions_environment_variable.cloudflare_worker_name mimifuwa.cc:preview:CLOUDFLARE_WORKER_NAME
tofu import github_actions_environment_variable.preview_spotify_playlist_id mimifuwa.cc:preview:SPOTIFY_PLAYLIST_ID
```

Repository-level variables do not need importing. Apply only after confirming
the plan has no resource replacement or deletion.

After the preview Worker has been deployed once, apply the custom domain and
GitHub environment configuration. The token needs Workers Scripts: Edit
(account), Workers Routes: Edit (the `mimifuwa.cc` zone), and Zone: Read (the
same zone). The custom domain resource creates the DNS record and certificate;
a separate DNS record resource is not needed. Until `tofu apply` succeeds,
`preview.mimifuwa.cc` will not resolve. Import the custom domain first if it
already exists. Cloudflare's custom domain API cannot attach a hostname while
it has a conflicting CNAME record; check and remove a conflicting record
before applying, if present.

```sh
tofu import cloudflare_workers_custom_domain.preview ACCOUNT_ID/DOMAIN_ID
tofu plan
tofu apply
```

Set `CLOUDFLARE_API_TOKEN` as a repository secret in `mimifuwa.cc` without
putting it in Terraform state. This is a separate copy of the token stored in
1Password for local use; Actions cannot use your desktop 1Password session.
The preview workflow uses this repository secret while keeping the `preview`
environment for GitHub deployment tracking:

```sh
gh secret set CLOUDFLARE_API_TOKEN --repo mimifuwacc/mimifuwa.cc
```

`gh secret set` prompts for the value securely or reads it from standard input.

The GitHub provider can manage repository variables but cannot retrieve
secret values. Keep `CLOUDFLARE_API_TOKEN` out of Terraform state. For local
commands, `op run` reads it from 1Password; for GitHub Actions, add the
repository secret with `gh secret set` as shown above. The content repository
also needs its own repository-level `CLOUDFLARE_API_TOKEN` secret for its
deployment workflows.

The reusable deploy workflows run in the caller's repository context, so set
`SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` as GitHub Actions environment
secrets in both the `preview` and `production` environments in
`mimifuwa.cc-content`. Keep both credentials out of Terraform variables and
state. Configure them with GitHub CLI's secure prompt:

```sh
gh secret set SPOTIFY_CLIENT_ID --env preview --repo mimifuwacc/mimifuwa.cc-content
gh secret set SPOTIFY_CLIENT_SECRET --env preview --repo mimifuwacc/mimifuwa.cc-content
gh secret set SPOTIFY_CLIENT_ID --env production --repo mimifuwacc/mimifuwa.cc-content
gh secret set SPOTIFY_CLIENT_SECRET --env production --repo mimifuwacc/mimifuwa.cc-content
```

The `preview.mimifuwa.cc` deployment runs directly from `mimifuwa.cc`. Set the
same Spotify credentials as secrets in that repository's `preview` environment:

```sh
gh secret set SPOTIFY_CLIENT_ID --env preview --repo mimifuwacc/mimifuwa.cc
gh secret set SPOTIFY_CLIENT_SECRET --env preview --repo mimifuwacc/mimifuwa.cc
```

Terraform sets `SPOTIFY_PLAYLIST_ID` as an environment variable in the site's
`preview` environment and as a repository variable in `mimifuwa.cc-content`, so
the direct preview and reusable content deployment workflows can read it.
Override the default with `spotify_playlist_id` in Terraform.

## Shared production environment module

`modules/github-environment` is a small Terraform module for creating a GitHub
Actions environment and its variables. The content repository consumes this
module and the reusable deployment workflow from the same release tag. The
release workflow opens an upgrade pull request in `mimifuwa.cc-content` after
each stable release.

The root flake provides the full development toolchain used by `mimifuwa.cc`,
including Vite+, OpenTofu, GitHub CLI, and 1Password CLI. The content
repository can consume that same default shell from a release tag instead of
maintaining a separate copy of the tool list:

```sh
nix develop 'github:mimifuwacc/mimifuwa.cc/vX.Y.Z'
```

Replace `vX.Y.Z` with a site release tag. The content repository's flake can
simply forward the site flake's `devShells` so `nix develop` there provides the
same tools. For production operations, reference the token from the `PROD`
section of the same 1Password item as `CLOUDFLARE_API_TOKEN` in the content
repository's local `.env`; keep the GitHub Actions secret configured
separately for noninteractive deployments.

The release workflow needs a GitHub App installed on `mimifuwa.cc-content`
with **Contents: read and write** and **Pull requests: read and write**. Store
its client ID and private key as the `CONTENT_REPO_APP_CLIENT_ID` and
`CONTENT_REPO_APP_PRIVATE_KEY` repository secrets in `mimifuwa.cc`. GitHub App
creation and installation are not supported by the GitHub Terraform provider;
the workflow uses the App only to create the cross-repository upgrade PR.
