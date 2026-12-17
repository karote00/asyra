# Asyra Skill maintenance

## Purpose and boundaries

Asyra Skill helps users build products with Asyra in Codex,
Claude Code and Grok Build. Plugins provide host-specific installation. Its public entry is
[installation and usage](../../../../plugins/asyra-skill/README.md).
Its instruction owner is the plugin's `skills/asyra-skill/SKILL.md`.
Canonical SDK, Framework and App documentation stays authoritative. For SDK routing, update the [consumer overview](../../../../sdk/README.md) and the relevant package guide before regenerating the offline bundle.

The [persistent scope exception](../../workflows/task-context.md#asyra-developer-agent-scope-exception)
excludes this adoption tooling from Flow Inspector admission, readiness and
execution. Future conversations do not need renewed permission for that
exception. Framework/App runtime work, including `@asyra/ai-agent-runtime`,
retains the ordinary rules. This exception does not grant remote publication,
dependency upgrades or writes outside the project.

## App guidance authority

Asyra Design is the best-practice reference for the Framework combined with a
complete App. Starter targets users seeking the complete, flexible Framework with
an accessible starting point; it does not cover every App concern or define the
architecture standard. Guide decisions from Design's actual owner handoffs, then
adapt capabilities, product behavior and scale to the user's needs.

The Skill routes to the canonical public composition guide. That guide carries
portable decisions and links to Design's current source walkthrough. Starter docs
explain the example and its known alignment gaps. Do not turn a failed App case
into a universal requirement to copy Design's tools, backend or workload.

## Source and packaging owners

- `.agents/plugins/marketplace.json` registers the local plugin with Codex.
- `plugins/asyra-skill/bundle.config.json` owns the shared release identity.
- Codex and Claude plugin manifests are generated from that identity.
- `.claude-plugin/marketplace.json` exposes the same plugin tree to Claude Code.
- `bundle.config.json` lists the exact public guides to distribute.
- `scripts/developer-agent-bundle.mjs` produces references and `bundle.json`.
- `bundle.json` records source and output hashes and sorted reference versions.
  The public API index is a deliberate input. Its offline projection carries
  exports and call paths, with search terms and lifecycle boundaries from
  the task table in the custom composition guide. The packager verifies every
  task receiver and compares versions and entry points to the package inventory.
  Cosmetic edits to the separate package inventory have no effect. File hashes
  help reproduce a build and confer no trust or compatibility guarantee.

The plugin contains its required guides, so consumer projects do not need the
Asyra checkout. Unbundled source links are optional online provenance and can
show newer content. Always inspect the consumer's installed public APIs.

## Maintain and release

1. Change canonical documentation or the Skill for the intended behavior.
2. When public documentation changes, run its existing generator first:
   `node scripts/docs/public-documentation.mjs --write`.
3. Run `node scripts/developer-agent-bundle.mjs --write`, then `--check`.
   Generated references are never edited directly.
4. Run `node --test scripts/__tests__/developer-agent-bundle.test.mjs` and
   `yarn lint:naming`, plus the affected public-document checks.
5. For a release, retain the previous released `bundle.json` inside the project
   and run `node scripts/developer-agent-bundle.mjs --check --baseline <path>`.
   Changed plugin contents require a higher three-part plugin version. Ordinary
   development checks do not imply a release comparison was performed.
6. Update the changelog, test discovery in each claimed host and both product scenarios
   below, and record the client version, source revision, package versions and
   actual results. Obtain the ordinary publication authorization before release.

An unrelated App change need not bump the plugin. A guide/API change affecting
its bundled behavior does. Update the reference allowlist deliberately; the
script rejects missing sources, stale files, traversal, symlinks and unknown
plugin files. Hashes detect drift; they do not authenticate an untrusted bundle.

See [installer validation](installer-validation.md) for the bounded real-CLI
install/update gate and its versioned file-delivery evidence.

## Native and behavioral acceptance

Packaging tests prove reproducibility, release version checks and standalone
reference resolution. They cannot prove that a model follows the instructions
or that a particular Codex client discovers the plugin.

Use the permanent [acceptance scenarios](acceptance.md) for new-product creation
and a subsequent feature extension in a fresh conversation. Review the delivered
owners, UI subscriptions, measured updates, history, persistence and lifecycle;
API usage alone is insufficient. For SDK maintenance, run the [two-conversation workaround trial](acceptance.md#maintain-an-sdk-workaround-across-conversations) against the same evolving consumer project. Record actual loaded Skill location and bundle
version. The packaging relocation test proves relative resource resolution, not
that the host or model always uses the correct path.

The [bundle configuration](../../../../plugins/asyra-skill/bundle.config.json) identifies the current candidate. Its public display name is **Asyra Skill** and its installation identity is `asyra-skill`. See the [capability guidance plan](capability-guidance-plan.md)
and [support evidence](support-evidence.md). Previous native loading trials are
versioned historical observations. The [Design SDK cold-start trials](../../sdk/cold-start-dx.md) measure consumer outcomes and record which resources the agent opened. A plugin
is an installation wrapper; the host agent owns execution and product quality.

The standalone export generates current guide bytes and a matching bundle record
from canonical sources. It does not require a prior `--write`, read retained
reference copies as authority, or mutate the maintained plugin. With synchronized
sources its output is byte-identical to the maintained Skill. Missing or unsafe
inputs fail before the destination is created; existing destinations are refused.
Export is preparation, not release admission: before publishing, synchronize the
maintained plugin and run `--check --baseline` with the previous release record.

`--check` remains read-only and rejects real source drift. PR selection consumes
`bundleInputPaths` from the packaging owner, so allowlisted guide and inventory
changes run the same packaging checks before merge, alongside existing document
checks. Unrelated catalog metadata requires no bundle update or version bump.

Cloudflare delivery validates its own production artifacts and dependencies;
its publication does not depend on this adoption tool's packaging tests.
The repository CI still runs them and reports failures normally.

`inspectSkill` verifies only the record's Skill subtree; `inspectPlugin` verifies
the full distribution. `pluginVersion` remains the shared release version for
compatibility with existing version-check prompts. A standalone Skill does not
need sibling plugin metadata. Export to a new project-relative directory with
`--export-skill dist/asyra-skill`; the command never writes host settings.

## Capability decision guidance

The canonical problem-oriented entry is
`docs/public/start/assess-an-existing-product.md`. Keep diagnosis routes independent of a
particular widget: applicability, supported capability, App duties, limits,
source contract and proof belong together. SKILL.md routes tasks to that guide;
it does not duplicate every capability contract. Bundle decision-critical public
references so standalone users need no contributor checkout.

Distill public guidance from maintained ownership and computation rules. Do not
ship internal governance or require a consumer to copy another App's structure.
Existing non-Asyra products need an adoption assessment before composition.
Record no-adoption and unsupported outcomes in the acceptance scenarios, and
keep model decision quality separate from deterministic bundle/link checks.

## Responsibility and failure attribution

The model owns requirement interpretation, implementation choices and review.
The plugin supplies Asyra-specific contracts and routes to maintained Starter
and verification resources. Starter and Framework owners supply correct source
behavior. Keep generic development advice out of the Skill unless an observed
failure demonstrates a missing Asyra-specific decision aid.

Use the acceptance protocol to separate source defects, stale knowledge, model
execution and verification gaps. Preserve uncertainty when evidence cannot
identify the cause. Synchronizing a reference proves freshness; it does not prove
better model decisions. Exposed product scenarios are acceptance exercises, not
independent holdout evidence. Do not substitute the eval tool's unrelated toy
cases for real Asyra product trials or add new infrastructure for this sync.

The retained `baselines/0.1.1.bundle.json` is the local installed-candidate
identity, not a public release claim. Compare a candidate with:

```sh
node scripts/developer-agent-bundle.mjs --check --baseline docs/ai/tools/developer-agent/baselines/0.1.1.bundle.json
```

Tasks 2 and 3 in `docs/ai/framework/plans/asyra-developer-agent-plan.md` retain
historical Starter adoption evidence; they do not override the current Design
best-practice authority. Required bundled sources include the public composition
guide and Starter's `ARCHITECTURE.md` and `ONBOARDING.md`. Correct the owning
source first when guidance changes, then regenerate the plugin. Never edit
bundled copies or the installed cache to conceal source drift.

## Public discovery identity

Use `asyra-skill` for the current installation identifier and paths. The prior
plans and support evidence retain the identities actually used in those trials.
OpenSkills targets the exact public Skill subdirectory. Native plugin and ZIP
installation use the routes in the plugin README. Historical installer trials
remain in [installer validation](installer-validation.md); retired discovery
routes are not current installation instructions.

## Demand-driven architecture verification

The composition guide's "Select architecture proofs from the product need"
section owns portable channel/UI/lifecycle/delta decisions. SKILL.md keeps the
six essential choices directly available and routes only selected concerns to
that section. Design source supplies provenance, not mandatory product behavior.

Run `node --test scripts/__tests__/developer-agent-practices.test.mjs` for the
executable public excerpts. The suite extracts the shipped code and checks
selected-value notifications, retirement/rebinding, field-level delivery and
preparation at 2 and 40,000 rows. Deliberately broad/leaking candidates must fail
identical oracles. These are consumer algorithm examples, not substitutes for
installed-package or browser tests and not agent success-rate measurements.
The source plan selects the bundle contract directly. No runtime package modification is needed.
