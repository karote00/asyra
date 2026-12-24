# Rule: Release Update Guidance

## Delivery order and validation scope

Identify the current stage from the request and active plan before choosing
checks. For a coordinated release, follow the sequence below. A scoped task
validates the affected owners and their direct consumers within that sequence.
A request for a full review expands coverage within the current phase. It does
not advance the release or authorize publication, deployment or tagging.

### Development

1. **Framework development** — Verify source contracts, types, builds and
   behavior, including affected consumers.
2. **App development** — Verify standalone app behavior against the current
   Framework and preset implementations.
3. **CLI development** — Exercise the generator on current app sources in an
   isolated project. Verify generated output, installation, build and startup.
4. **SDK development** — Verify the native SDK and applicable adapters through
   their public APIs in a clean consumer.

For integration across package boundaries, pack the current local candidates
and install those tarballs in isolated consumers. Record the tested source and
dependency origin. A missing API in the local candidate, broken generator or
failing required test blocks the affected development work.

If only the published dependency lacks an unreleased API, record the version
gap for release. Likewise, check synchronization of committed distribution
templates during CLI release. Report deferred checks separately from passes
and failures. Local success cannot establish registry readiness.

### Release

5. **Framework package release** — Assign the [same exact version](release-version-topology.md)
   to the entire Framework allowlist, validate packed artifacts, publish in
   dependency order and verify every package from the registry.
6. **CLI release** — Synchronize distribution templates, check version pins
   and exercise the CLI in a clean project using its unchanged manifest and
   published dependencies. Verify the published CLI.
7. **SDK release** — Verify shared prerequisites in dependency order, then
   validate published SDKs and adapters in clean registry consumers.
8. **Website update** — Align public examples, install commands, versions and
   links with verified deliveries. Validate the site and public documentation.
9. **GitHub project release** — Summarize verified deliveries and consumer
   guidance from owner records after the website update.

Recheck deferred prerequisites at their owning stage. Preserve all required
checks in [Package and Release Validation](../../workflows/package-release-validation.md).
Keep source documentation and owner decision streams current during development.

## Workflow ownership

Each workflow validates its own inputs and outputs:

| Workflow               | Responsibility                                                           | Completion                                              |
| ---------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------- |
| Development            | Source, types, lint, builds and behavior tests                           | Applicable checks pass                                  |
| Plan closeout          | Review the implementation, archive the plan, append the owner's decision | Completed plan and owner `unreleased.md` agree          |
| Package publication    | Selected versions, packed artifacts, consumers and registry results      | Selected artifacts are published and verified           |
| Create-app publication | CLI/template distribution and required published dependencies            | The selected distribution is published and verified     |
| Project release update | Owner decision streams, shipped changes and consumer guidance            | GitHub Release information reflects verified deliveries |

Changesets calculate package versions during release preparation.
`release-configs/<app>.json` configures template generation.

## Plan closeout

Follow [plan closeout](../../workflows/plan-done-closeout.md). Record the outcome
once in the owner's `decisions/releases/unreleased.md`, linking the completed
plan. If implementation is already merged, complete closeout in a follow-up
change that references the reviewed implementation.

## Project release updates

Read owner `unreleased.md` streams and their versioned archives. Review shipped
changes against verified package or app delivery results, then prepare the
GitHub Release description and any integration guides consumers need.

Use `yarn docs:updates:check` during release-update preparation to check retained
history and referenced guides. `UPDATE_GUIDANCE_BASE_SHA` and
`UPDATE_GUIDANCE_HEAD_SHA` select committed inputs; the default compares the
working tree with HEAD. Release cuts archive the previous owner stream intact.
Corrections append new information.

## Implemented release admission and retry boundaries

Publishers bind source, the per-delivery predecessor, dependency requirements
and artifact integrity before mutation. Generated admission evidence lives at:

- Framework: `tmp/framework-release-guidance.json`
- Create-app: `tmp/create-app-release-evidence/<app>/guidance.json`
- Cloudflare: `tmp/cloudflare-release-guidance/<app>.json`

npm retries require the same version and integrity. A Cloudflare retry within
one run preserves the original predecessor, source, artifact bytes and
deployment identity. A new manual dispatch checks the current successful
Pages deployment and its source marker, including for a same-SHA redeployment.
The [public deployment records](../../workflows/app-cloudflare.md#public-deployment-records)
are independent of admission. Expired artifacts from earlier runs cannot block
a new dispatch.
Publication follows the explicit authorization in the
[Git policy](../../workflows/git-commit-push-policy.md).

## Durable public release records

Owner streams supply release prose; verified delivery results supply publication
identities. Keep the resulting GitHub Release and delivery evidence accessible.
Public documentation summaries use the existing `release-summary` format under
`docs/public/updates/releases/` and the public content manifest. The format and
reader are owned by `scripts/docs/release-history.mjs`.

Use `yarn docs:public` and `yarn docs:public:check` when updating public release
pages. Published records retain their identities and guide references; corrections
use a new record linked to the corrected release.

## Consumer guidance

Describe changes, affected consumers, necessary actions and verified versions.
Integration guides refer to current public APIs and preserve app-owned extensions.
Consumers review the relevant changes between their adopted and target releases.

For a Framework or create-app version published from a branch before a squash merge, the
publisher looks up the published commit's merged pull request with the GitHub
CLI. It verifies the published commit belongs to the PR head, the PR head and
merge commit have identical Git trees, and the merge commit is an ancestor of
both the fetched main branch and the candidate. It records the PR number, head,
merge commit and tree alongside the original registry source. The release diff
still starts at the published commit, including changes made later in that PR.
