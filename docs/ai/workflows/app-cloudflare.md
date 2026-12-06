# Cloudflare App Delivery

Use this workflow's checks for its own outputs. Project release updates follow
[Release Update Guidance](../framework/rules/release-update-guidance.md).

Task context: standalone continuation of Cloudflare static delivery. This contract
covers App hosting, deployment verification and the later website entry update.
It does not change App runtime, backend, AI or Inspector behavior.

## Public frontend demos

| App              | Public origin                                                                                                    | Static output                         |
| ---------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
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

| GitHub Actions entry | Workflow file | Build, browser proof and publication |
| --- | --- | --- |
| Design - Cloudflare Pages | `design-cloudflare.yml` | Design only |
| FieldScope - Cloudflare Pages | `fieldscope-cloudflare.yml` | FieldScope only |
| Sim - Cloudflare Pages | `sim-cloudflare.yml` | Sim only |
| BIM - Cloudflare Pages | `bim-cloudflare.yml` | BIM only |
| Apps - Cloudflare Pages | `app-cloudflare.yml` | All four hosted Apps |
| Website - Cloudflare Pages | `site-cloudflare.yml` | Website only |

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
No additional token or permission is required. The retained environment name
also serves the primary website workflow.

The helper admits only registered App identities and rejects changed identity,
branch, subdomain or Git integration. Its project-creation path now requires
matching release guidance before POST. An initial release requires a confirmed
missing project or an empty deployment history. Other API errors and existing
unverified history block publication.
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

Before upload, the workflow saves an immutable
`release-guidance-<app>-<source>` candidate checkpoint. It restores that checkpoint
on retries, including new runners and later dispatches of the same source.
Recovery accepts only manual upstream `main` runs of the same App entry or
the combined entry. Website evidence stays separate.
Results use separate `-result-<run-attempt>` artifacts. A retained checkpoint is
not overwritten within the same run; another dispatch saves the identical
candidate in its own run. Both remain outside the uploaded static files. The
website workflow follows the same protocol with owner `asyra-framework`.

`deployment-version.json` records the exact source SHA. Public verification
waits for it with at most 30 read attempts (two seconds apart, ten-second request
timeout), then checks JavaScript/CSS delivery, preserved response headers and
real 404s for
missing APIs and Workers. A real `404.html` disables Pages' implicit SPA fallback;
these Apps navigate at their root with query parameters.

First deployment must pass for all three Apps before publishing the website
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

Choose `asyra-design`, `asyra-fieldscope`, `asyra-sim` or `all`. Run the public
check after publication. Check the selected GitHub Actions run, each publication
summary and the corresponding Cloudflare Pages project. A failed build
leaves existing deployments intact. A failed public check is not a successful
release; inspect the project and source marker before retrying. For an operational
failure, rerun the failed publication job or dispatch the same current `main`:
`restore` retrieves the original candidate/result, `prepare` preserves its
baseline and summary, and `check` verifies its bytes and recorded deployment ID.
A later failed upload retains the last known published deployment receipt and its
verification result. `deploymentId`, `published` and `verified` describe that
recorded deployment; `status`, `attemptPublished` and `attemptVerified` describe
the latest attempt. Thus a failed retry stays failed without invalidating a
previously verified baseline. A newly published deployment uses its own
verification result and cannot inherit an earlier deployment's success. No
automatic rollback or mutation retry is performed.

A newer source cannot silently use an uploaded but unverified predecessor. Verify
and record that predecessor against its original candidate before proceeding;
source fixes still require the normal PR and release process. Missing or expired
candidate/results stop publication with a coverage gap, including if an upload
succeeded without leaving a deployment receipt. Recover retained original evidence
and verify the deployment; do not regenerate a target-to-target empty summary.
Static build archives expire after seven days. Release candidates and results
use the repository artifact retention policy. Retain original verified evidence
before expiry for longer release intervals. A missing receipt still requires
recovery of the original evidence before a new deployment. Production sources predating the guidance
protocol retain their existing provider/marker baseline checks.
Bounded readiness reads
allow initial DNS/edge propagation, including transient 522 responses; they never
accept an old revision or a different App.

Guidance baseline authority: <a href="https://developers.cloudflare.com/api/resources/pages/subresources/projects/methods/get/" target="_blank" rel="noopener noreferrer">Cloudflare project canonical deployment</a>.

API authority: <a href="https://developers.cloudflare.com/api/resources/pages/subresources/projects/methods/create/" target="_blank" rel="noopener noreferrer">Cloudflare Pages project creation</a> and <a href="https://developers.cloudflare.com/api/resources/pages/subresources/projects/methods/get/" target="_blank" rel="noopener noreferrer">project lookup</a>.

Recovery transport: <a href="https://docs.github.com/en/rest/actions/artifacts" target="_blank" rel="noopener noreferrer">GitHub Actions artifacts</a> and <a href="https://cli.github.com/manual/gh_run_download" target="_blank" rel="noopener noreferrer">GitHub CLI artifact download</a>.
