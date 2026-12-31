# Cloudflare App Delivery

Use this workflow's checks for its own outputs. Project release updates follow
[Release Update Guidance](../framework/rules/release-update-guidance.md).

Task context: standalone continuation of Cloudflare static delivery. This contract
covers App hosting, deployment verification and the later website entry update.
It does not change App runtime, backend or AI behavior.

## Public frontend demos

| App              | Public origin                                                                                              | Static output                         |
| ---------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Asyra Design     | <a href="https://design.asyra.dev/?fileId=demo" target="_blank" rel="noopener noreferrer">Open Design</a>  | `apps/asyra-design/dist/frontend`     |
| Asyra FieldScope | <a href="https://fieldscope.asyra.dev" target="_blank" rel="noopener noreferrer">Open Asyra FieldScope</a> | `apps/asyra-fieldscope/dist/frontend` |
| Asyra Sim        | <a href="https://sim.asyra.dev" target="_blank" rel="noopener noreferrer">Open Sim</a>                     | `apps/asyra-sim/dist`                 |

BIM publishes the static output from `apps/asyra-bim/dist` to
<a href="https://asyra-bim.pages.dev" target="_blank" rel="noopener noreferrer">its Pages project</a>.

These deployments contain frontend assets only. Editing, local history, browser
storage and local Workers remain available. They do not host API routes, AI
providers, collaboration servers or durable backend storage. Design explicitly
builds with an empty `VITE_COLLABORATION_WS_URL`. For full service integration,
clone the repository and follow each App's README and local `.env.example`.
Browser data belongs to its origin; data saved at a previous origin is not copied
to a Pages origin.

## Native response configuration

Each App owns `public/_headers` in native Cloudflare Pages syntax. Preparation
validates and copies that file unchanged; public verification and the Sim
browser proof read the same policy. The current App contract permits literal
global `/*` rules only. Unsupported patterns, placeholders and duplicate headers
fail before publication rather than silently escaping verification. Apps without
custom headers keep an explicit comment-only file. Sim retains its same-origin
CSP and security headers. The website separately generates `_headers` from its
existing `site-security-headers.mjs` owner during `build:static`.

## Manual publication

Choose **Actions**, select a manual entry, then use **Run workflow** on `main`.
Pushes, merges, schedules and completed CI runs never publish.

| GitHub Actions entry          | Workflow file               | Build, browser proof and publication |
| ----------------------------- | --------------------------- | ------------------------------------ |
| Design - Cloudflare Pages     | `design-cloudflare.yml`     | Design only                          |
| FieldScope - Cloudflare Pages | `fieldscope-cloudflare.yml` | FieldScope only                      |
| Sim - Cloudflare Pages        | `sim-cloudflare.yml`        | Sim only                             |
| BIM - Cloudflare Pages        | `bim-cloudflare.yml`        | BIM only                             |
| Apps - Cloudflare Pages       | `app-cloudflare.yml`        | All four hosted Apps                 |
| Website - Cloudflare Pages    | `site-cloudflare.yml`       | Website only                         |

The five App entries pin their targets and call
`.github/workflows/cloudflare-app-delivery.yml` at the same revision. The
website has its own workflow. To restore a disabled manual entry, enable it
after the configuration reaches `main`. Enabling an entry does not run it.

The shared workflow checks the upstream repository, event and branch, audits
dependencies, builds the selected Apps in one Turbo graph and verifies their
isolated artifacts in Chrome. The same selection produces the publication matrix.
Unknown or missing targets fail closed. Only the successful build in the same
run can authorize uploads. The shared concurrency group serializes App runs.

Only publication jobs use the existing `website-production` environment:
`CLOUDFLARE_API_TOKEN` (Pages Write) and `CLOUDFLARE_ACCOUNT_ID`. Its branch
policy must remain main-only. Credentials never enter the build or artifacts.
Only the separate records job receives repository write access. The retained environment name
also serves the primary website workflow.

The helper admits only registered App identities and rejects changed identity,
branch, subdomain or Git integration. Its project-creation path now requires
matching release guidance before POST. An initial release requires a confirmed
missing project or an empty deployment history. Other API errors and existing
history without a successful canonical deployment block publication.
Wrangler 4.149.0 runs in an isolated npm directory, then uploads only the
verified static directory from the same workflow run. Obsolete main revisions
are skipped before publication. Per-App jobs report failures independently. Guidance preparation reads the current
provider deployment ID and confirms the public SHA, then admission rechecks the
same source, downloaded bytes and online baseline immediately before upload.
The provider deployment URL identifies the previous upload. Only the verified
pre-rename FieldScope revision `a65d5be091668f09e9d2fa8bb979c1064d8f9a00`
uses the historical `fieldscope` marker and source directory. New artifacts and
public acceptance require `asyra-fieldscope`. Public verification uses the
registered origins above directly, with redirects rejected.

Every new manual dispatch starts from the current Pages production deployment.
It checks the deployment status, project URL, source SHA and version marker.
The provider identifies the previous version for the change summary. This does
not certify that the previous public smoke check passed. A dispatch at the
same SHA records an explicit redeployment and checks its own new build.

Before upload, the workflow saves an immutable
`release-guidance-<app>-<source>` candidate. A retry can restore only the
candidate and earlier results from the same manual upstream `main` run.
The upload step produces a separate `-result-<run-attempt>` receipt even
when the upload or public verification fails. Skipped uploads have no new
receipt. Both files stay outside the static site. The website uses this
protocol with owner `asyra-framework`.

`deployment-version.json` records the exact source SHA. Public verification
waits for it with at most 30 read attempts (two seconds apart, ten-second request
timeout), then checks JavaScript/CSS delivery, preserved response headers and
real 404s for
missing APIs and Workers. A real `404.html` disables Pages' implicit SPA fallback;
these Apps navigate at their root with query parameters.

First deployment must pass for all four Apps before publishing the website
entry changes. Review and merge use the repository Git policy; deployment
configuration does not itself grant an agent permission to merge.

## Verification and recovery

```bash
export VITE_COLLABORATION_WS_URL=''
target=asyra-fieldscope
node scripts/app-cloudflare.mjs build "$target"
SOURCE_SHA=$(git rev-parse HEAD) node scripts/app-cloudflare.mjs prepare "$target"
APP_ARTIFACT_ROOT=tmp/cloudflare-apps node scripts/app-cloudflare.mjs test "$target"
APP_PUBLIC_TEST=1 node scripts/app-cloudflare.mjs test "$target"
```

Choose `asyra-design`, `asyra-fieldscope`, `asyra-sim`, `asyra-bim` or `all`. Run the public
check after publication. Check the selected GitHub Actions run, each publication
summary and the corresponding Cloudflare Pages project. A failed build
leaves existing deployments intact. A failed public check is not a successful
release. Inspect the project and source marker before retrying.

- Rerun a failed job to resume the same candidate. Recovery checks the original
  source and bytes, the baseline and any matching publication receipt. A change
  to the live deployment ID requires a matching receipt from the same run.
- Start a new manual run from current `main` if the original checkpoint is
  missing, its files expired or a fix is needed. This builds and verifies a
  new candidate. Prior Actions artifacts and archived records are never inputs
  to a new dispatch. Missing or conflicting production markers still block it.

For the website, a pending version or stale sitemap can trigger bounded
read-only retries within the publication job. Rerunning a job with a successful
upload receipt verifies that same deployment when its ID, source and artifact
still match. It skips Wrangler and records `attemptPublished: false` with the
new verification outcome. See the
[website recovery procedure](../../../apps/asyra-framework-site/docs/static-delivery.md).

After each verified production deployment of the website, the operator must
complete the [Search Console checklist](../../../apps/asyra-framework-site/docs/google-services.md#production-indexing-checklist).
Track sitemap submission, per-page requests and observed indexing separately.
Resume outstanding requests after recovery.

A later failed upload retains the last known published deployment receipt and its
verification result. `deploymentId`, `published` and `verified` describe that
recorded deployment; `status`, `attemptPublished` and `attemptVerified` describe
the latest attempt. Thus a failed retry stays failed without invalidating a
previously verified baseline. A newly published deployment uses its own
verification result and cannot inherit an earlier deployment's success. No
automatic rollback or mutation retry is performed.

Static build archives expire after seven days. Candidates and results follow
the repository artifact retention policy. Bounded readiness reads allow initial
DNS and edge propagation, including transient 522 responses. They never accept
an old revision or a different App.

## Public deployment records

After a manual production run completes, `cloudflare-records.yml` uses the
default branch writer to archive each available candidate and matching result
as one JSON file on the separate `deployment-records` branch. The path is
`<owner>/<source-sha>/<run-id>/<attempt>.json`. The first write creates an
independent root commit. Later writes fast-forward that branch. Keep these
records public and free of credentials, logs and build contents.

Only the archive job requests `actions: read` and `contents: write` on its
short-lived GitHub token. The latter permission covers repository contents.
The writer targets only the records branch and has no production environment.
It checks the upstream repository, branch, event, workflow, source, owner and
candidate hash before writing. It never executes a downloaded artifact.

Check the separate records run for the number of archived receipts. An upload
that never produced a receipt cannot be archived. For an archive failure,
rerun the records job while the original artifacts are available. Identical
records produce no new commit. An archive failure does not roll back Pages or
block a new deployment.

Guidance baseline authority: <a href="https://developers.cloudflare.com/api/resources/pages/subresources/projects/methods/get/" target="_blank" rel="noopener noreferrer">Cloudflare project canonical deployment</a>.

API authority: <a href="https://developers.cloudflare.com/api/resources/pages/subresources/projects/methods/create/" target="_blank" rel="noopener noreferrer">Cloudflare Pages project creation</a> and <a href="https://developers.cloudflare.com/api/resources/pages/subresources/projects/methods/get/" target="_blank" rel="noopener noreferrer">project lookup</a>.

Recovery transport: <a href="https://docs.github.com/en/rest/actions/artifacts" target="_blank" rel="noopener noreferrer">GitHub Actions artifacts</a> and <a href="https://cli.github.com/manual/gh_run_download" target="_blank" rel="noopener noreferrer">GitHub CLI artifact download</a>.
