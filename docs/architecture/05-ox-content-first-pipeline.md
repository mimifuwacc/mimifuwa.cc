# Ox Content-first site and publishing pipeline

**Status:** In progress. This document records the target design and the migration work completed so far.

## Context

The `mimifuwa.cc-content` repository is the source of truth for posts and works. The website application and CLI are maintained here and packaged together so the content repository can build and deploy the site without checking out this repository.

The current pipeline already points Ox Content at the selected Markdown `srcDir` and uses Ox Content collections to render posts and works. The surrounding lifecycle is split across several owners:

- Vue and Void define the site's routes, page templates, and visual theme.
- The CLI separately invokes Ox Content for collection HTML, enriches embeds, resolves relative article images, writes an asset payload, and publishes that payload to R2.
- The Worker reads a per-revision manifest and serves published assets.
- Content build and content publish each run content processing; web deploy builds the website again.

The split makes it difficult to tell which step owns resource resolution and causes the content processing and asset discovery work to be repeated. This proposal makes Ox Content the primary content pipeline while keeping the site's presentation entirely custom.

## Goals

- Keep all visual design, Vue components, page templates, and site-specific interaction code in this repository.
- Treat Ox Content as the authority for the content source tree, collections, Markdown transforms, embeds, and page resources.
- Build one immutable artifact that is validated, published, and used for deployment.
- Upload only asset objects whose content hashes are absent from the destination bucket.
- Keep content revisions immutable and activate a revision only after its assets and manifest are available.
- Preserve local content preview, pull request previews, production publishing, and the existing content repository layout during migration.

## Non-goals

- Adopting the Ox Content standard theme or replacing the current Vue site design.
- Moving every site-specific JSON setting into Markdown collections as part of the first migration.
- Changing article URLs, frontmatter, or the content repository's authoring format.
- Replacing R2 or the current revision-based asset serving contract before an equivalent migration path exists.

## Proposed ownership

### Ox Content

Ox Content owns the content root and its Markdown processing contract. Posts and works remain collections under the configured `srcDir`. Relative resources referenced by a Markdown document are resolved in the context of that document and the source root. Embed transforms and local development behavior should be configured once and shared by preview, build, and publish.

The installed Ox Content 3.10.0 package exports `writeResourceFiles`, which fingerprints and rewrites resources for host-rendered HTML. The CLI now uses this public API for collection HTML and enables resource deduplication for both preview/build and publish. The old relative-image resolver and copy path have been removed. Missing-resource diagnostics fail the transform so a broken reference cannot silently produce an incomplete artifact. The remaining compatibility work is to validate representative content output and dev refresh behavior in CI.

Ox Content does not own the site's theme. Existing Vue pages continue to render the home page, indexes, details, links, and other custom views. The design should evaluate whether Ox Content's custom-host lifecycle can coordinate those pages without requiring the standard theme. If it cannot do so cleanly, keep Vite/Void as the rendering host and integrate Ox Content through its public collection and resource APIs.

### Site application

The site owns its Vue presentation and site-specific data types. `data/site-content.json` can remain a separate application input in the first stage; its relationship to `srcDir` should be reconsidered only if a concrete collection or validation benefit justifies changing the content contract.

### CLI and deployment adapter

The CLI owns orchestration and storage-provider integration, not Markdown or image semantics. It should consume a build artifact containing rendered pages, emitted resources, and a manifest. Its R2 adapter should:

1. Map each emitted asset's digest to a stable, content-addressed object key.
2. Check which digest objects already exist and upload only missing objects.
3. Write an immutable manifest for the content revision.
4. Deploy the Worker artifact built against that same revision.
5. Activate the revision only after the assets, manifest, and Worker deployment have succeeded.

The active revision pointer remains a small, explicit publish step. Failed uploads or deployments must leave the previously active revision usable.

## Artifact and cache contract

The build artifact should have a stable manifest with, at minimum:

- the source revision;
- logical emitted paths used by generated HTML;
- content hashes and object keys for each emitted file;
- the files required by the Worker deployment.

The artifact is the boundary between build and publication. CI validation must not require Cloudflare credentials or mutate R2. Reusing an identical artifact must produce no asset object uploads. A changed file produces a new content-addressed object; unchanged files are referenced from the new revision manifest without another upload.

The cache key for generated remote media and OG images should include the source URL or source content plus relevant transform settings. A cache hit may avoid fetching or regenerating an asset, but the final artifact manifest remains authoritative for what the revision uses.

## Migration sequence

### 1. Verify the Ox Content integration surface — in progress

The public API is integrated for collection HTML. Validate output paths, rewritten URLs, error behavior, cache behavior, and dev-server refresh behavior against representative content, then record any feature that must remain in a small mimifuwa.cc-specific adapter.

### 2. Define a build artifact without changing production behavior

Refactor the current build/publish path to produce a local artifact and manifest. Keep the existing R2 layout and Worker routes. Compare rendered HTML, media references, and revision manifests before and after the refactor.

### 3. Make build, publish, and deploy consume the same artifact

Have CI build once, validate that output, and pass the artifact to publication and deployment. Remove duplicate collection rendering and asset enumeration. Pull request previews must continue to use isolated content revisions and must not activate production content.

### 4. Remove duplicate resource handling — partly complete

The custom relative-image resolver and copy path have been replaced with Ox Content's resource API. Confirm output parity and identify whether downloaded embed media or generated OG images need a narrow adapter. Retain only provider-specific R2 key mapping, manifest writing, and embed behavior that Ox Content does not expose as a public operation.

### 5. Simplify and document

Remove superseded code and workflow steps. Update the architecture and CLI documentation with the final ownership boundaries and artifact format.

## Acceptance criteria

- The site theme and Vue page components remain custom and visually unchanged.
- A content-only build resolves article resources from the configured `srcDir` and produces a complete manifest.
- A second publish of identical content uploads zero asset objects while still publishing the correct revision manifest.
- Changing one image uploads only the new content-addressed object; unchanged images are reused.
- The generated HTML refers only to resources present in that revision's manifest.
- A failed build, upload, or Worker deployment does not advance the active revision pointer.
- Local dev, content PR preview, sample-content preview, and production use the same Ox Content options and resource behavior.
- Build output and asset manifests can be inspected locally without Cloudflare credentials.

## Risks and decisions to validate

- Ox Content's resource API may not cover downloaded embed media or generated OG images. The fixture spike must establish which outputs it owns and where a narrow adapter remains necessary.
- A single artifact spanning Worker deployment and R2 publication needs a clear revision handoff. The deployment workflow must not rebuild content with different network responses or cache state.
- Existing asset URLs and revision query parameters are part of the current runtime contract. Keep them stable until the replacement route and cache behavior are verified.
- Garbage collection of old revisions and deduplicated objects is a separate lifecycle problem. This migration should not delete shared objects unless reachability can be proven from retained manifests.
- The separate packaged-CLI `InferProps` build failure is an independent compatibility issue and should be resolved on its own branch before releasing a package that the content repository can build.
