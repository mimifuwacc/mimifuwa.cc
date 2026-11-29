# Preview infrastructure

This Terraform root manages the `preview` GitHub Actions environment and the
`preview.mimifuwa.cc` Worker custom domain in `mimifuwa.cc`. Production
configuration lives in the `mimifuwa.cc-content`
repository so each repository owns its own deployment settings.

| Setting                                         | Source                                                               |
| ----------------------------------------------- | -------------------------------------------------------------------- |
| Preview URL (`SITE_URL`)                        | Terraform variable                                                   |
| Cloudflare account ID (`CLOUDFLARE_ACCOUNT_ID`) | Terraform-managed GitHub environment variable                        |
| Worker name (`CLOUDFLARE_WORKER_NAME`)          | GitHub Actions variable and Terraform input                          |
| Cloudflare zone ID                              | Terraform variable                                                   |
| Cloudflare API token                            | 1Password for local Terraform; GitHub environment secret for Actions |

Void declares and deploys Worker code, bindings, and generated static assets in
`packages/web/void.config.ts`. This Terraform root does not manage
Worker scripts.

## Adopt existing settings

1. Enter `nix develop` (it provides OpenTofu, GitHub CLI, and 1Password CLI),
   enable 1Password CLI integration in the 1Password desktop app, then
   authenticate with `gh auth login`.
2. From `infra/terraform`, copy `.env.example` to `.env` and replace
   `<item-id>` with the item ID from a copied secret reference. The item title
   contains `/`, so use its ID instead of its title in the reference. Keep
   `.env` local; it is gitignored. This loads the account ID and zone ID
   from the `COMMON` section and the preview token from `PREVIEW`, injecting
   them only into the OpenTofu process:

   ```sh
   op run --env-file=.env -- tofu plan
   op run --env-file=.env -- tofu apply
   ```

   The token needs Workers Scripts: Edit, Workers Routes: Edit, and Zone: Read
   for the `mimifuwa.cc` zone. For commands that manage GitHub environments,
   set `GITHUB_TOKEN` from `gh auth token` as well:

   ```sh
   export GITHUB_TOKEN="$(gh auth token)"
   ```

3. Run `tofu init`.
4. Import the existing environment, then inspect the plan before applying:

   ```sh
   tofu import github_repository_environment.preview mimifuwa.cc:preview
   tofu plan
   ```

   Import variables only if they already exist in `preview`:

   ```sh
   tofu import github_actions_environment_variable.site_url mimifuwa.cc:preview:SITE_URL
   tofu import github_actions_environment_variable.cloudflare_account_id mimifuwa.cc:preview:CLOUDFLARE_ACCOUNT_ID
   tofu import github_actions_environment_variable.cloudflare_worker_name mimifuwa.cc:preview:CLOUDFLARE_WORKER_NAME
   ```

   Repository-level variables do not need importing. Apply only after
   confirming the plan has no resource replacement or deletion.

5. After the preview Worker has been deployed once, apply the custom domain
   and GitHub environment configuration. The token needs Workers Scripts: Edit
   (account), Workers Routes: Edit (the `mimifuwa.cc` zone), and Zone: Read
   (the same zone). The custom domain resource creates the DNS record and
   certificate; a separate DNS record resource is not needed. Until `tofu apply`
   succeeds, `preview.mimifuwa.cc` will not resolve. Import the custom domain
   first if it already exists. Cloudflare's custom domain API cannot attach a
   hostname while it has a conflicting CNAME record; check and remove a
   conflicting record before applying, if present.

   ```sh
   tofu import cloudflare_workers_custom_domain.preview ACCOUNT_ID/DOMAIN_ID
   tofu plan
   tofu apply
   ```

6. Set the preview token for GitHub Actions without putting it in Terraform
   state. This is a separate copy of the token stored in 1Password for local
   use; Actions cannot use your desktop 1Password session:

   ```sh
   gh secret set CLOUDFLARE_API_TOKEN --repo mimifuwacc/mimifuwa.cc --env preview
   ```

`gh secret set` prompts for the value securely or reads it from standard input.
The preview token should have only the Cloudflare permissions needed for the
preview Worker and its content storage.

Terraform state contains account metadata. Keep state out of Git and use an
encrypted, access-controlled backend before running Terraform from multiple
machines.

The GitHub provider can manage environment variables but cannot retrieve
secret values. Keep `CLOUDFLARE_API_TOKEN` out of Terraform state. For local
commands, `op run` reads it from 1Password; for GitHub Actions, add it with
`gh secret set` as shown above. Avoid putting the token in `terraform.tfvars`,
shell history, or committed files.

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
