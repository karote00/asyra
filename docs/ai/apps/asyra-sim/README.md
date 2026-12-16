# Asyra Sim Development Entry

> We provide a trustworthy environment for executing experiments, not a guarantee that users' experimental assumptions hold.

Asyra Sim is a free, extensible simulation and experiment workbench. Its first
domain is **offline geometric interference and clearance experiments for a
single robot workcell**, not a complete factory simulator.

## Status and Location

- Original-part geometry replaces the previous visual/proxy split. Complete
  supplied triangles, closed-solid admission and continuous evidence share one
  domain source. See [the method contract](specs/original-part-method-v1.md)
  and PLANS.md for implementation evidence and remaining public-release gates.
- The development workbench was merged as PR #156. See
  [the completed plan](plans/completed/development-workbench.md). M1 is closed
  and M0 feasibility/M2/M3 acceptance remain complete. The user closed
  [M3.5 workflow usability](plans/completed/m3-5-workbench-flow.md) and
  [M4 comparison and extensions](plans/completed/m4-comparison-extensions.md)
  on 2026-09-12. The user has also closed the [M5 delivery stage](plans/completed/m5-controlled-pilot.md)
  with resource/hardware gaps retained. PR #192 is merged and
  [M6 pilot/release-review development](plans/m6-pilot-review.md) is active; see [PLANS.md](PLANS.md). R0 release gates remain open.
- The hosted workbench uses the permanent domain `sim.asyra.dev` and
  production branch `main`. See [hosting and browser-local data boundaries](release/HOSTED_PREVIEW.md).
- App workspace: `apps/asyra-sim/`, alongside `apps/asyra-design/`.
- The normal CUSTOM workbench renders and edits a synthetic six-axis model.
  Canonical editing, analytical numerical kernels, and basic browser proofs
  exist. Run-linked observations and opaque attachments are implemented;
  representative resource validation, independent distribution and pilots remain pending.
- At the user's request, this plan supersedes the former Asyra CAD roadmap.
  Useful content has been integrated without retaining its phase numbering or
  claiming that the old plan was implemented. See the roadmap's replacement
  notes.
- [Framework documentation](../../framework/README.md) remains authoritative for
  Framework contracts.
- Implementation follows each bounded owner contract. The [CUSTOM engine contract](specs/custom-engine-v0.md)
  defines the current adapter boundary. The
  [runtime profile](specs/runtime-profile-v0.md) freezes initial environment,
  distribution, and resource choices. A working viewport does not establish
  R0 readiness.

## Consumer isolation checks

Run `node --test apps/asyra-sim/scripts/__tests__/consumer-isolation.test.mjs`
from the repository root for the portable profile and host contract. PRs
exercise both cases without launching an independent consumer.

Changes to consumer isolation also require the native check on macOS before
delivery. Run
`node --test apps/asyra-sim/scripts/__tests__/consumer-sandbox.manual.test.mjs`.
It launches the real sandbox and verifies access to local packages, denial
of ancestor packages and denial of symlink escapes. An unsupported host
cannot provide that evidence.

## Reading Guide

Before resuming implementation, read the requested
[Core integration review](validation/CORE_INTEGRATION_REVIEW.md). It records the publication/persistence and upstream projection gaps found at
`a379a0ee2` and their completed corrections. See the
[M2 closeout](plans/completed/m2-import-contract.md) for final acceptance;
M3 acceptance is archived in [its completion record](plans/completed/m3-formal-analysis.md);
M3.5, M4 and the accepted M5 delivery stage are archived as well. Consult the
roadmap M6 scope and carried release gaps before pilot/release-review work.

| Question                                                                         | Document                                                        |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Who needs it, what does it help with, and what does it not promise?              | [PRODUCT.md](PRODUCT.md)                                        |
| What can the first version do, and what are its inputs, outputs, and exceptions? | [Robot workcell R0 contract](specs/robot-workcell-v0.md)        |
| What do the App, Framework, renderer, and solver each own?                       | [ARCHITECTURE.md](ARCHITECTURE.md)                              |
| How are methods replaced, and how do user settings differ from third-party code? | [R0 extension contract](specs/extensions-v0.md)                 |
| How can we test without confidential factory data?                               | [Testing and credibility strategy](validation/TEST_STRATEGY.md) |
| What must be complete for the first public release?                              | [First-release gates](release/FIRST_RELEASE.md)                 |
| What are the delivery order, dependencies, and stop conditions?                  | [Milestone roadmap](plans/asyra-sim-roadmap.md)                 |
| What work has actually started?                                                  | [PLANS.md](PLANS.md)                                            |
| Why was this direction chosen?                                                   | [App decision history](decisions/releases/unreleased.md)        |

## Document Ownership

- `PRODUCT.md`: user value, audience, and limits of the product promise.
- `specs/*`: proposed user behavior and public contracts, not claims that APIs
  already exist.
- `ARCHITECTURE.md`: intended ownership and data flow; M0 verifies actual
  Framework gaps.
- `validation/*`: required formal tests, oracles, and evidence, not passing-test
  records.
- `release/*`: first-release scope and blockers, not publication authorization.
- `plans/*`: dependencies, milestones, and open decisions; no separate product
  semantics.
- `decisions/*`: agreed direction and planning tradeoffs, not execution status.

Resolve conflicts against Framework hard rules and the product contract, then
update the single owning document. A roadmap, test expectation, renderer, or
solver must not redefine product behavior independently.

## Agreed Direction and Outstanding Evidence

Agreed: the Asyra Sim name, an independent App in the same repository, free
baseline capabilities, replaceable methods, user-defined experiments, local
analysis scope, a robot-workcell starting point, and no guarantee of real-world
outcomes.

This plan makes the following first-version choices concrete: a local browser
workbench, one fixed-base serial robot, explicit joint trajectories, original
part geometry, JSON/CSV import, sequential candidate comparison, and trusted
local method extensions. These are implementation targets, not available
features unless the implemented checkpoint below says otherwise.

The implemented checkpoint includes public-boundary 3D, canonical workcell and
experiment edits, isolated interval-geometry runs, immutable evidence, A/B/C
comparison, portable projects, and restricted GLB references. Ordinary browser
tests cover visual placement, Undo/Redo, damaged-source rejection, and historical
replay through complete App replacement. Initial resource/environment choices
are frozen. Trusted pre-start methods share one catalog and Worker protocol;
an independent analytical sphere example, typed parameters, retained declarations,
missing-module history and declaration-aware comparison are implemented. New
studies use measured 100,000-evaluation/30-second defaults without rewriting saved
budgets. Typed acceptance predicates and nested AND/OR groups now retain separate
evidence-based evaluations through editing, Worker execution, reports, comparison
and portable history. Run-linked field observations now support versioned text,
bounded opaque attachments, Undo/Redo, independent export and integrity-checked
reopening without changing immutable run reports. Independent distribution,
reference-hardware performance, and pilot acceptance remain unfinished.
The [numerical contract](specs/numerical-method-v0.md) defines the method's support
limits; passing local tests is not an independent numerical review or a
real-world accuracy claim.

## Working Rules

Run a capacity investigation through the matching `test:manual:<name>`
workspace script, for example `yarn workspace @asyra/asyra-sim test:manual:adjacent-witness-profile`.
Each command selects one diagnostic file under the supervisor. The
`planar-region` and `convex-support-reuse` diagnostics also need their
reviewed `SIM_PLANAR_CENSUS_FILE` and `SIM_SUPPORT_REUSE_CONTROL_FILE`
respectively. Ordinary runs exclude these diagnostics regardless of environment.

Inherit the
[bounded-scope](../../framework/rules/bounded-task-scope-and-closure.md),
[test-first](../../framework/rules/bugfix-test-first.md),
and [no-patch](../../framework/rules/no-patch-fixes.md) rules.

Freeze a new mutation scope before M0 or implementation. Any general-purpose
Framework change needs its own owner, contract, and tests; this plan does not
authorize broader changes.

## Smallest Success Story

An engineer at a small automation company builds a workcell, imports a joint
trajectory, selects the tool, workpiece, and fixtures to analyze, and finds a
collision or clearance problem. They duplicate the scenario, adjust the
configuration, compare three runs, export a report with assumptions and
versions, and independently validate their chosen candidate on site.

**The first public product is R0 Public Alpha. It requires M0-M6, not merely an
M1 viewport demo.** TCAD, whole-factory scheduling, AI, and cloud capabilities
after M7 are not R0 prerequisites.
