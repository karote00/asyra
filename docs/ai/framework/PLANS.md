Never record completed plans here.

# Framework Plans

This file tracks framework planning topics and points to detailed references.

## Contributor workflows

- [Contributor decision quality](plans/agent-decision-quality.md) - active.
  Verify owner selection, escalation and completion against the task contract.
- [Agent task quality](plans/agent-task-quality.md) - active. Verify completion
  claims, interaction behavior and contributor guidance with repository evals.

## Presentation and transaction lifecycle

- [Editor gesture and history latency](plans/editor-frame-latency.md) - follow-up to #457.
- [Presentation lifecycle](plans/presentation-lifecycle.md) - PR #457.

## AI Agent Runtime Ownership Transfer

- [AI Agent Runtime Ownership Transfer](plans/ai-agent-runtime-ownership-transfer-plan.md)
  - Implementation and local acceptance complete (2026-11-21); ready for PR
    review. Runtime mechanisms, optional adapters and Design policy are separated
    without old forwarding entries. The public non-Design journey and all five
    Design conversation verification groups passed.
  - Current Flow evidence is accepted, including explicit replacement of prior
    unmapped failures. PR review, merge and formal archive closeout remain separate;
    no CI monitoring or release operation is selected.

## Active Public Entry Experience Plans

These plans improve how new visitors understand and verify the existing public
Framework. They do not authorize Framework behavior changes, new public APIs,
or unsupported capability claims.

1. Website product and technical evidence

- Current homepage authority is the accepted six-chapter spatial story at `/`,
  with product evidence and three build/evaluate entries following it.
- Treat the older product-and-technical-evidence and five-chapter brand-story
  sections as version background unless a new homepage task explicitly changes
  the current spatial-story contract.
- Plan:
  `docs/ai/framework/plans/website-product-and-technical-evidence-plan.md`

## Active Adoption Entry Program

- [Adoption Entry and Onboarding Program](plans/adoption-entry-and-onboarding-program-plan.md)
  - ACTIVE. Tasks 1-8 and their recorded Starter, CLI, AI onboarding,
    publication, README gate and screenshot results remain complete.
  - The bounded remaining sequence is Asyra FieldScope fact correction (delivered in
    the current corrective PR), primary Generic Starter entry routing and
    regression coverage, and cross-domain Asyra FieldScope/Asyra Sim homepage
    evidence and direct website validation, followed by separately authorized
    production deployment and page acceptance.
  - The independent Root README evidence plan remains completed.

## Completed Release Update Guidance

- [Release Update Summaries and Consumer Integration Guidance](plans/completed/release-update-guidance-plan.md)
  - DONE (2026-10-24). Tasks 1-4 deliver development rules, npm/Cloudflare
    admission, public cross-version discovery and retained Text acceptance.
  - Original independent evidence, revision-2 errata and maintainer replay remain
    distinct and preserved. Acceptance uses pinned local candidate packages;
    publication and deployment remain separate and were not performed.

## Active Developer Agent Work

- [Asyra Developer Agent Distribution and Maintenance](plans/asyra-developer-agent-plan.md)
  - Codex 0.1.1 local candidate includes the complete Starter App standard;
    packaging and scoped validation pass. CLI installation and desktop Skill
    loading were confirmed for 0.1.0; 0.1.1 update and fresh product-task
    acceptance remain pending.
    Hosted service is deferred.

## Active Pre-Release Blockers

None.

## Atomic Property Commits and Replay

- [Atomic property commits and replay](plans/atomic-property-replay-plan.md)
  - Preserve synchronous settlement and ordered observation across plural property writes and history replay.

## Transaction History Groups

- [Transaction History Groups](plans/transaction-history-group-plan.md)
  - Framework APIs and batch publication ordering merged in PR #280.
  - Explicitly enroll committed batches without capturing intervening user or
    remote actions; seal one Undo entry when the producer completes or stops.
  - Includes grouped replay, batch publication ordering and advisory counts.
    AI product integration and object editing locks remain downstream work.

## Completed CI Workflow Split

- The repository-wide CI routing, workspace build-before-test, app-purpose
  commands, and app E2E group split were integrated in PR #264 and closed out
  after review of the retrospective plan record.
- Completed record: `plans/completed/ci-workflow-splitting-plan.md`.

The Input System environment-neutrality prerequisite completed on 2026-08-10.
Its retained plan and Inspector are:

- `docs/ai/framework/plans/completed/input-system-environment-neutrality-plan.md`
- `tools/flow-inspector/inspectors/input-system-environment-neutrality-flow-inspector.data.cjs`

No active App persistence blocker remains. The completed
socket-authoritative document-session record is:

- App semantic authority:
  `../apps/asyra-design/specs/socket-authoritative-document-session.md`.
- Completed implementation plan:
  `../apps/asyra-design/plans/completed/socket-authoritative-document-persistence-plan.md`.
- Retained Inspector:
  `../apps/asyra-design/plans/socket-authoritative-document-persistence-flow-inspector.data.cjs`.

## Framework Release Gates

None.

Framework Release Gate 5 closed with a pre-publication artifact `READY` result
on 2026-08-05. Merge, Node.js 24 migration, registry publication, create-app
release, deployment, and the formal release remain separately owned work.

## Release and Distribution Sequence

Complete these plans in order unless a plan explicitly allows read-only
research to proceed without mutating the repository or an external system.

The Node.js 24 runtime prerequisite completed with local, CI, and Vercel
Preview `READY` evidence on 2026-08-05. The retained records are:

- Completed plan:
  `docs/ai/framework/plans/completed/node-24-runtime-upgrade-and-vercel-validation-plan.md`.
- Retained Inspector:
  `tools/flow-inspector/inspectors/node-24-runtime-upgrade-flow-inspector.data.cjs`.

1. Integrated public release candidate

- Completed on 2026-08-10 with all nine child workstreams, production website
  verification, and integration PR CI accepted.
- Completed plan:
  `docs/ai/framework/plans/completed/asyra-framework-website-plan.md`

2. Framework package publication process

- Begin only after the integrated pre-publication Release Candidate is
  accepted.
- Record the historical partial public inventory without reconstructing or
  publishing an old package version from the current source.
- Let the reviewed Changeset plan and fixed-allowlist manifests own every
  selected Framework target version; active plans and validators must not
  duplicate numeric package versions.
- Freeze a clean exact source commit on `main` or the release feature branch,
  rebuild the accepted artifacts from that commit, and revalidate the
  publication manifest. Merge is not a publication prerequisite.
- Publish the manifest-derived Framework selection through one canonical
  Changesets publication operation after explicit authorization.
- Treat the all-package generator as exceptional. Normal development must add
  ordinary scoped patch Changesets as changes are made.
- Keep root `asyra`, private `@asyra/asyra-design`, CLI packages, and generated
  templates outside Framework Changesets.
- This is an operational release process, not an unimplemented Framework
  feature or active plan.
- Canonical workflow:
  `docs/ai/workflows/package-release-validation.md`
- Version authority:
  `docs/ai/framework/rules/release-version-topology.md`
- Executable owner:
  `scripts/release-full.js`

3. Applicable CLI/generated-app publication and root alignment

- If the integrated candidate changes the public CLI artifact or generated
  app, freeze a new bounded CLI release execution through the retained
  create-app Inspector before publication. A completed historical execution is
  evidence, not automatic authority for a new release.
- Obtain explicit CLI version and publication authorization before any registry
  write, then repeat the complete public-command generated-app proof.
- Begin root `asyra` family alignment only after the applicable Framework
  packages and corresponding create-app CLI are publicly verified.
- Manually align root `asyra` to `a.b.0`; never place root in a Changeset.
- Root versioning, CLI publication, tags, and pushes retain their own explicit
  authorization boundaries.
- Reference: `docs/ai/framework/rules/release-version-topology.md`

4. Public fact reconciliation and website launch

- Replace only generated/provisional package versions, commands, support facts,
  and verified URLs after their public owners resolve.
- Repeat registry-only examples, generated-app onboarding, public links,
  search, release inventory, affected visual cases, and final Preview gates.
- Obtain separate website production-deployment authorization, deploy the exact
  final candidate, and verify production.
- Close the overall release train only when every child workstream and every
  applicable external release owner is complete.

## Post-Release Roadmap

**Release tooling decision (2026-12-04, migration unscheduled).** Retire
Changesets in a future release because its versioning workflow no longer fits
Asyra's separate delivery stages. Keep Changesets for the current Framework
release. The replacement and migration timing remain open.

1. Headless Core and Core Kernel (unscheduled)

- Research a truthful non-visible runtime, optional adapter boundary, and
  runtime-owner model before adding any public API or support claim.
- The future task must distinguish Node-safe import, one process-scoped
  non-visible runtime, dependency-neutral kernel composition, and multi-runtime
  isolation rather than treating all four as “headless.”
- The [technology evolution roadmap](plans/headless-core-and-core-kernel-future-plan.md#technology-evolution)
  explores how AI could maintain product behavior across execution targets.
  Headless Core can proceed independently of compiler research.
- Future plan:
  `docs/ai/framework/plans/headless-core-and-core-kernel-future-plan.md`.
- Research index:
  `docs/ai/framework/research/headless-core-and-core-kernel-architecture-research.md`.

2. Official 2D/3D/hybrid preset profiles

- Publish a render-mode profile only after its concrete engine and canonical
  feature/property/schema/render/input default modules exist and pass the engine
  boundary contract.
- `3D` requires a supported 3D engine; `HYBRID` additionally requires an
  explicit multi-engine composition and interaction contract.
- Do not expose empty, placeholder, or capability-incomplete profiles.
- Reference: `docs/ai/framework/plans/preset-2d-3d-init-profile-plan.md`
- The completed [Preset 3D foundation plan](plans/completed/preset-3d-foundation-plan.md)
  owns the consumer migration and evidence for activated `3D`; `HYBRID` remains
  unavailable.

3. Auto-layout behavior engine (lowest-priority roadmap family)

- Advanced optional Preset behavior for design tools; it is not a first-release
  framework requirement.
- Reference: `docs/ai/framework/plans/auto-layout-behavior-engine-plan.md`

4. Unit-aware property model (auto-layout-oriented)

- Support value+unit semantics in schema/aggregates.
- Keep auto-layout implementation out of this phase.
- Reference: `docs/ai/framework/plans/unit-conversion-and-ui-aggregation-plan.md`

5. UI aggregate helpers (lowest priority, auto-layout-related)

- Mixed values and mixed units (`MIX`) helpers.
- App-level registration remains first-class.
- Reference: `docs/ai/framework/plans/unit-conversion-and-ui-aggregation-plan.md`

### Composer research (unscheduled)

- [Composer research](plans/composer-future-plan.md) can use existing Apps to
  study reusable definitions, interaction and ownership independently of
  Headless Core and compiler work.

### Shared schemas and optional Canvas (planned, unscheduled)

- [Framework composition plan](plans/shared-schema-composition-plan.md)
  connects the two studies. Consumers of a shared schema use the same data.
  The first runtime scope allows adding and removing approved tools only.
  Updating or redefining a running composition remains future research.
- [Quake](../apps/asyra-quake/plans/preparedness-composition-plan.md)
  owns the first product case. The browser work can begin independently of
  the non-visible Core lifecycle.
