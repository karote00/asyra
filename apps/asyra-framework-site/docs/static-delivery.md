# Independent static website delivery

Cloudflare Pages is the website's only production deployment target. Each build
uses an explicit `NEXT_PUBLIC_SITE_URL` for canonical metadata, social images,
robots and sitemap. The production origin is `https://asyra.dev`.

The static target preserves the public pages listed in the sitemap, native
document navigation, Runtime Atlas, the interactive CI Atlas at
`/engineering/ci`, the six-chapter homepage, product sliders, reduced-motion and
mobile behavior. It has no Pages Functions or Worker. A generated `404.html`
keeps missing paths, including the retired `/story`, as genuine 404 responses.
Security headers are owned by `lib/site-security-headers.mjs` and emitted into
the native Pages `_headers` file by `scripts/prepare-static.mjs`. Only hashed
Next.js assets receive immutable one-year caching; other files retain the
platform's default revalidation behavior. Documentation responses add
`Cache-Control: no-transform` so Cloudflare delivers literal package versions
in code blocks and inline commands. Readers can select and copy these commands
with JavaScript disabled.

Keep each documentation index at its directory URL. For example, the
`updates/index` manifest entry exports `docs/updates/index.html`. Navigation,
canonical metadata, the sitemap and website `llms.txt` use `/docs/updates/`.
Cloudflare Pages redirects a request for the explicit index path. Every
URL listed in the sitemap must return HTTP 200 without following redirects.

## Blog

Blog links and both shortcuts (`/blog` and `/blog/`) open `/blog/Asyra`.
Keep this essay first in each desktop and mobile article list. It has no
executable scripts or Playground. Native links open the interactive articles on demand.
Keep the article files, standalone demo, source downloads and checksum manifests
together. The examples identify their Framework revision and include their
local packages for reproducible installs.

Append each approved article to `lib/blog-entry.mjs` with its route, title,
artwork and Playground requirements. Keep the approved offline HTML and its
checksum in the release together. Include a specific, unique meta description,
a matching `h1`, the author in `.by strong` and the reading text in `.copy`.
An optional catalog `description` supplies an approved web summary when the
offline edition uses different copy. No separate feed or Markdown edits are
needed. The sitemap and Next.js rewrites use the same article list. The
standalone demo stays outside article discovery.

During `build:static`, `scripts/export-blog.mjs` verifies the release checksums
and derives the following from each listed article.

- The HTML head carries an absolute canonical URL, description, social cards,
  non-executable BlogPosting JSON-LD and alternate links for Markdown and RSS.
  The preview images appear only in metadata.
- `/blog/<article>.md` preserves the introduction, reading text, code and
  links to the original examples and downloads without the Playground runtime.
- `/llms.txt` keeps the generated public documentation index and adds a Blog
  section with summaries, Markdown and HTML links, and the feed URL.
- `/blog/rss.xml` lists articles in reverse catalog order with their canonical
  URLs as stable identifiers. Builds do not assign publication dates.

The production smoke check verifies the public Blog headers, structured data,
Markdown responses, feed links and discovery entries alongside robots and the
sitemap. These checks test anonymous access. Use Search Console URL inspection
for index status and Cloudflare events for crawler-specific access issues.

Keep each exported article at or below 1.5 MiB of uncompressed HTML, half
the LinkedIn preview limit. For interactive articles, export moves the exact
embedded Playground JSON to `/blog/playground-<sha256>.json`. The article
fetches it from the same origin with SHA-256 integrity verification before
starting the original Playground. Readers can retry a failed load without
losing the article.
The exported manifest covers HTML, Markdown, RSS and separate data files.
The original offline documents, downloads and release manifest in
`public/blog/` stay intact.

Each document has an explicit policy for its file URL and its extensionless
Pages URL. The preview iframe runs scripts in a sandbox without same-origin
access. The 2D Preset and Design SDK examples use the Pixi shader compiler.
The policy allows it only on the article that runs them and the standalone demo.
Use the static Playwright configuration to verify navigation and execution
after exporting the site.

## Media

Original artwork lives in `assets/`, outside the public deployment. Run
`yarn workspace @asyra/asyra-framework-site media:encode` from the repository
root to regenerate committed delivery assets from those originals. The existing
Next.js dependency provides Sharp; no additional dependency is required.

Social images use JPEG at quality 85. The homepage retains its original
dimensions. Blog previews use a centered 1200 × 630 crop and ship under
`/illustrations/blog/`. Tests cap each social image at 400,000 bytes.
Story artwork uses WebP at quality 78 with lossless alpha and retains its
dimensions. Tests cap the two referenced story images at 500,000 bytes
combined, compare dimensions and alpha, and bound color error.
Product screenshots retain their original dimensions and content.

## Build and inspect

Install the declared dependencies with `yarn install --immutable`. Preserve the
app's local `.env`; use `.env.example` only when it does not exist. Set the target
HTTPS origin, `SITE_ENV=production`, and the existing GA4 measurement ID there.
Google verification is optional and independent of GA. `SITE_ENV=production`
is required to enable production indexing and analytics; use `preview` for
non-production exports.

From the repository root:

```sh
yarn workspace @asyra/asyra-framework-site build:static
STATIC_EXPORT_TEST_ENABLED=1 node --env-file-if-exists=apps/asyra-framework-site/.env --test apps/asyra-framework-site/__tests__/static-delivery.test.mjs
SITE_URL=http://127.0.0.1:3039 node --env-file-if-exists=apps/asyra-framework-site/.env apps/asyra-framework-site/scripts/preview-static.mjs
```

`build:static` builds required framework packages through the existing Turbo task,
exports to `apps/asyra-framework-site/out`, generates `_headers`, and checks
that the artifact fits dashboard upload limits. The local preview is a test
server, not a production service or a complete Cloudflare emulator. Record its
PID and stop it after testing.

Use a preview build for broad E2E verification without analytics collection:

```sh
SITE_ENV=preview yarn workspace @asyra/asyra-framework-site build:static
SITE_URL=http://127.0.0.1:3039 yarn workspace @asyra/asyra-framework-site test:routes
SITE_URL=http://127.0.0.1:3039 yarn workspace @asyra/asyra-framework-site test:e2e
```

Then rebuild production and run the GA suites with
`GOOGLE_SERVICES_TEST_ENABLED=1` and `NEXT_PUBLIC_GA_MEASUREMENT_ID` matching the
build. Those suites intercept Google requests. The transfer spec records fresh
browser-context navigation plus all homepage image loads at 390 and 1440 pixels.
It retains per-resource encoded-body and transfer bytes as JSON attachments;
preloaded images count as images regardless of their initiator type. Compare
first-party transfer separately from the externally hosted analytics library.

## Publish and verify

Upload only the contents of `out` to the `asyra-framework` Pages Direct Upload
project. A zip must contain `index.html`, `_headers` and the other exported files
at its root. Never upload the repository, `.env`, source artwork, or test output.
The dashboard currently permits 1,000 files and 25 MiB per file; the preparation
script checks both. Direct Upload can be updated manually or through an
explicitly authorized CLI/CI deployment. It cannot be converted in-place to a
Git-integrated Pages project.

After deployment, run the production smoke and social preview test against the
anonymous HTTPS URL. Inspect home, documents and Atlas, check real 404 status,
verify the emitted security/cache headers, and verify GA requests use the new
page location. Dashboard deployment success alone is not acceptance. The old `asyra-framework.pages.dev` hostname redirects to the custom domain;
verify path and query preservation after publication.

Complete the [production indexing checklist](google-services.md#production-indexing-checklist)
after every verified website deployment. Report the sitemap result and
per-URL confirmations separately from the Cloudflare deployment result.
List any outstanding URLs before handing off.

References:

- <a href="https://developers.cloudflare.com/pages/get-started/direct-upload/" target="_blank" rel="noopener noreferrer">Cloudflare Direct Upload</a>
- <a href="https://developers.cloudflare.com/pages/configuration/headers/" target="_blank" rel="noopener noreferrer">Cloudflare response headers</a>
- <a href="https://developers.cloudflare.com/pages/configuration/serving-pages/" target="_blank" rel="noopener noreferrer">Cloudflare static routing and caching</a>

## Manual production delivery

`.github/workflows/site-cloudflare.yml` runs only when an operator chooses
**Actions > Website - Cloudflare Pages > Run workflow**, selects `main`, and
starts the run. Pushes, merges, schedules and completed CI runs never deploy.

The manual run checks out its exact source SHA, installs locked dependencies,
audits high-severity dependency findings, runs website lint/unit checks, builds
the static export, and checks generated types, metadata, discovery files, headers
and browser behavior. Only a successful build job passes its same-run artifact
to the separate publication job. Forks and non-main branches cannot publish.
Repository `CI` runs independently and does not start a deployment.

The publication job uses the `website-production` GitHub Environment. Only
this job receives the Cloudflare token. It checks the current main SHA before
uploading; obsolete candidates are skipped. Publication is serialized and does
not cancel an in-progress deployment. Wrangler runs in a separate temporary
folder so its installation files cannot enter the public artifact.

After upload, the website checks the public `deployment-version.json` against
the candidate SHA before and after the production smoke checks. A pending
revision, a stale sitemap, HTTP 429 or 5xx responses and transient connection
failures can trigger up to six read-only retries within two minutes. Each
attempt requests fresh responses from the same public URLs. Content or header
failures and a revision change at the final check fail immediately. Exhausting
the verification budget fails the job. There is no automatic rollback.

For [verification and recovery](../../../docs/ai/workflows/app-cloudflare.md#verification-and-recovery),
rerun the failed publication job to resume its original candidate. After a
successful upload, this verifies the recorded deployment without uploading
again. The source, artifact, live Pages deployment ID and receipt must agree.
If the deployment changed, inspect it before starting a new manual dispatch.
A fresh dispatch builds and uploads a new candidate and needs no previous
Actions artifact. A separate workflow archives each attempt with a result on
`deployment-records`.

To activate the workflow after review:

1. Create the `website-production` GitHub Environment, allowing only the branch
   `main`, with the existing environment approval policy.
2. Create a Cloudflare API token restricted to this account, with
   `Account - Cloudflare Pages - Edit`. This permission applies to Pages projects
   in the selected account; it is not a project-only token. Store it only as the
   environment secret `CLOUDFLARE_API_TOKEN`, not in source, logs or workflow inputs.
3. Set environment variable `CLOUDFLARE_ACCOUNT_ID` to the existing account ID.
   Optional `GOOGLE_SITE_VERIFICATION` is a repository variable because the build
   job deliberately has no production environment credentials. The public GA ID
   and primary site origin are explicit workflow build inputs.
4. Approve the pinned Cloudflare Wrangler Action and Wrangler `4.149.0` as the
   deployment tooling, then merge the reviewed source changes through the
   repository's normal PR flow. No additional project dependency is required.
5. Start a manual run in GitHub Actions under
   **Website - Cloudflare Pages**, confirm the public source revision, and inspect
   its matching Cloudflare deployment. A local workflow file alone is not a
   verified deployment. Confirm the manual run completes successfully.

Every publication requires a separate **Run workflow** action, including after
a reviewed merge or an out-of-Git configuration change. The separate **Apps - Cloudflare Pages** workflow updates the three frontend
demos and does not update the primary website.
Cloudflare's deployment list and the GitHub job summary retain deployment IDs.

If the workflow was disabled to stop automatic delivery, merge the manual-only
workflow first, then choose **Enable workflow** in Actions. Enabling does not
publish anything; a separate manual run is required. Never re-enable a revision
that still declares `push`, `workflow_run` or scheduled deployment triggers.

Reference:
<a href="https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/" target="_blank" rel="noopener noreferrer">Cloudflare Direct Upload with continuous integration</a>.

## Search discovery setup - 2026-10-10

The existing Search Console property reports nine Vercel documentation URLs as
discovered but not indexed in its October 4 report. All nine corresponding
Cloudflare URLs return HTTP 200, allow indexing, use the Cloudflare canonical
origin, and appear in the new sitemap. This is not evidence of nine ownership
verification failures, nor does the report establish that the later Vercel
suspension caused the exclusions.

The GA stream retains measurement ID `G-LGCR34S33S` and now names the Cloudflare
origin. A separate URL-prefix Search Console property is awaiting ownership
verification. Its public HTML verification value is configured in the local
environment and the GitHub repository variable `GOOGLE_SITE_VERIFICATION`.
After publication, verify that property and submit `/sitemap.xml`. Google
controls crawl scheduling and indexing; passing website checks does not
guarantee inclusion or a particular completion date.

## Local acceptance - 2026-10-10

The retained baseline at `0dd9e2c0e` measured 1,666,065 first-party transfer
bytes on both 390px and 1440px viewports. The optimized static preview measured
1,433,426 bytes with the same complete-homepage image loading procedure (14.0%
less). Image bodies decreased from 1,371,195 to 1,136,945 bytes. These figures
exclude the externally served GA library and do not predict CDN compression.
The social image is separate from ordinary homepage image loading: its body
fell from 2,457,204 to 213,636 bytes (91.3%).

Both Vercel and static production builds passed. Local verification passed
25 Inspector contracts, 103 unit tests, 46-page route smoke, two static artifact
checks, naming, scoped lint and typecheck. Browser verification passed 97 cases
in the full preview run plus both corrected transfer cases on rerun; five
conditional cases were skipped. The configured production analytics suite
passed its five applicable cases. The transfer correction excludes normal
browser-aborted speculative document requests from network failure assertions;
it still requires successful navigation and decoded images and retains all
resource timing entries. Desktop, mobile, intermediate story, product evidence,
resource handoff and footer screenshots were inspected.

## Public acceptance - 2026-10-10

The independent production website is available at
<a href="https://asyra-framework.pages.dev" target="_blank" rel="noopener noreferrer">asyra-framework.pages.dev</a>.
Cloudflare deployment `3ab4fe7e-6780-40fa-8d70-6010292d5b09` contains the
static production build from local commit `e17bcbaff`. The uploaded archive
contains 318 files and has SHA-256
`a7b257ba7dc7565024c8df67166655694fec5f9e46812e446cb8623801d2191f`.
The Vercel project was not changed; no repository push was performed.

Anonymous HTTPS verification passed all 46 public pages, real 404 behavior,
robots and sitemap origin checks, six security headers, three social-preview
cases, three desktop/mobile visual cases, and both homepage transfer cases.
The deployed story images match the local artifact byte-for-byte, and hashed
JavaScript responses use a one-year immutable cache policy. Screenshots at
390px and 1440px were inspected.

All five configured analytics cases passed, including a focused rerun that
counts actual library execution across client navigation. Cloudflare Early
Hints may preload the Google library again; the regression assertion checks
that the library executes once and bootstrap configuration remains unique.
Google requests are intercepted by these tests, so this verifies integration
behavior rather than receipt of events in the GA reporting service.

Public homepage encoded resource bodies measured 1,394,774 bytes at 390px and
1,394,790 bytes at 1440px. Resource Timing transfer totals can omit Early Hints
preload bodies; use the controlled local comparison above for the reduction
percentage instead of comparing those public transfer totals with the baseline.
