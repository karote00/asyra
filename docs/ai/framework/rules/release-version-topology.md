# Rule: Release Version Topology

## Scope

This rule owns version authority and release ordering for Framework packages,
create-app CLI packages, independently versioned public tools, the root `asyra` package, private apps, and generated
app templates.

## Version Owners

- Framework Changeset entries target public packages under `packages/*` listed
  by the fixed Framework release allowlist.
- `@asyra/flow-inspector` is an independently versioned public tool under
  `tools/flow-inspector`. Its scoped Changesets record future release intent;
  it is excluded from Framework bulk-release and family-alignment scripts.
  Creating a record does not apply versions or authorize publication.
- The root data workspace `@asyra/domain-knowledge` owns its version and
  publishes independently through `yarn release:knowledge`.
- The `create-app/` directory has no version. Each CLI package under
  `create-app/<app>` owns its own manually selected version and must never be a
  Changeset release entry.
- `apps/asyra-design` and `create-app/asyra-design` share the published Asyra
  Design release version; their manifest versions must remain identical.
- Root `asyra` is the main release identity. Its stable version is always
  `a.b.0` and is changed manually only after the required release sequence.
  `apps/asyra-framework-site` is the public site for that release identity, so
  its manifest version must always equal the root version and must be changed
  in the same commit.
- A canonical private product app owns its own identity version. A generated
  template inherits that app version through the official generator; the
  template is never edited, versioned, or selected in Changesets independently.

Development PRs and plan closeout require no Changeset. Create scoped version
intent only when preparing a package release. Owner decision streams remain the
project release-note source; generated package changelogs are disabled.

## Framework Iteration Contract

Every Framework release uses one exact semantic version for every package in
`FRAMEWORK_RELEASE_PACKAGE_NAMES` in `scripts/framework-release-packages.js`.
Advance the whole set together, including unchanged packages and packages
without internal dependencies. Within root family `a.b.0`, each Framework
iteration advances the shared patch number in `a.b.n`. The root stays at
`a.b.0`. CLI, SDK, app, tool and knowledge versions follow their own owners.

While using Changesets, keep the Framework fixed group in
`.changeset/config.json` synchronized with the allowlist. A scoped entry for
one member advances the entire group. Prepare the version change with only
Framework inputs and preserve unrelated release intentions, including the
non-Framework parts of mixed entries. Never include unrelated workspaces in
the group.

Before publishing, run `yarn release:records` to reject mixed versions and
verify packed internal dependencies resolve to the shared version. Publish
in dependency order. A partial publication retries the same verified release
and skips only artifacts already verified at that version. Complete registry
verification for the whole set before advancing to the CLI stage.

## Major or Minor Family Change

Changing `a` or `b` requires the user's explicit authorization. A plan, script,
or inferred semantic-version interpretation cannot supply that authorization.

An authorized `a` or `b` transition must run in this order:

1. Align, publish, and registry-verify the Framework packages in the new
   `a.b.n` family.
2. Prove those public packages through the generated-app consumer path, then
   manually align and release the applicable `create-app/<app>` CLI package.
3. Only after the Framework and CLI stages pass, manually align root `asyra`
   and `apps/asyra-framework-site` together to `a.b.0`.

The next stage must not begin from an unpublished, unverified, or mixed prior
stage. CLI, root, and Framework site version changes remain manual even when
Framework package changes in the same release family use Changesets.

During a staged family transition, the existing root manifest may retain its
older pre-alignment version until the final root stage. That temporary state is
not permission to patch or infer the root version early.

## Current Staged Family Decision

The current authorized family is read from the Framework package manifests and
the user-approved release decision; this rule never duplicates the numeric
family or target version. The applicable create-app CLI target is selected and
materialized manually after its candidate and public Framework consumer gates
pass. Root `asyra` aligns to the same family at `a.b.0` only after the CLI stage
completes, and `apps/asyra-framework-site` aligns with root in the same commit.
Neither CLI, root, nor the Framework site belongs in the Framework Changeset.
