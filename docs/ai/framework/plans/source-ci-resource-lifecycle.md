# Source CI resource lifecycle and trusted execution

## P0 through P4

The source CI owner retains closeout through review. Start from main
0729b7c3c857efd3b09f78d6b4c201f1422fe07a after #477. This is a development
task. The objective is to remove repeated computation, transfer and worker
startup across source requests without weakening a single obligation.
Deliver one ready PR and leave it open for review.

### Scope and evidence

Use the source planner, access declarations and their direct audit consumers,
hosted request, execution, receipt, main integration and transport owners,
their workflows, acceptance cases and validation guidance. Follow these paths
from the baseline and the #477 and #478 receipts. Limit subsequent review to
the changed paths and their handoffs. Do not edit product behavior, release
policy, dependencies, E2E eligibility, required checks, credentials or branch
settings. Keep the cold path, current admission, cancellation, bounded
parallelism, per-command isolation and independent verification.

The measurement PR #478 required six checks and sixteen prerequisites.
Fourteen builds and zero active installations came from main. Its job times
were 24, 27, 31 and 19 seconds for planning, the two workers and validation.
The job span was 89 seconds and runner use was 101 seconds. Compare against
this workload by replay. For hosted CI changes use the first #477 attempt
(32, 41, 34 and 16 seconds, 106 seconds span and 123 runner seconds) and
report changes in scope, queueing and policy separately. Never compare a
modeled duration with a measured improvement as if both were observations.

### Execution and verification

1. **P0 - Preserve origins.** Trace the final validated PR receipt to the
   original same-request builds and installations it consumed. Bind each
   reference to the exact key, kind, identity or report, attempt, head and
   producer. Recheck successful receipts, assets and current policy at main
   admission. Keep provenance flat, bounded and deduplicated. Do not promote
   outcomes, source objects, unrelated outputs or inherited main references.
   Missing, revoked, altered, expired, ambiguous or unavailable evidence cannot
   create a hit. Test multi-push recovery, failed attempts, foreign producers,
   checksum and profile substitutions, expiry and a complete cold request.
2. **P1 - Physical installations.** Make one locked environment shareable
   across logical tool roles. Preserve logical owner, operation identity,
   authorized input files, mounts and command capabilities. Include the actual
   dependency closure, patches and execution environment in physical identity.
   Prove one preparation for equivalent consumers in either order and distinct
   preparations after material changes. Check delivery, permission isolation
   and invalidation on both cold and restored paths.
3. **P2 - Exact read sets.** Separate audit readers at the source of discovery.
   Reuse ordinary dependency traversal and access declarations. Distinguish
   code-only reads from readers that actually check data. Preserve full JSON
   naming coverage, code checks, new and deleted membership, controls, shared
   helpers, portable templates and browser boundaries. Test the actual inputs,
   obligations and bytes excluded with changed code and data. No path-based
   exemption in the scheduler.
4. **P3 - Worker topology.** Schedule independent work from proven resource
   availability and launch cost before sealing the plan. Use fewer workers
   for small requests, preserve parallelism for heavy work and retain all
   dependencies and deterministic operation order. Keep planning and final
   verification on separate clean runners from commands. Never expose runner
   credentials, workflow command files or other operations' writable roots
   to a child. A hint changes placement only. A miss still performs all work.
   Verify exact group membership, per-operation reports, independent active
   attempt checks, fork and rerun isolation, tampering, failed or missing
   workers and zero-work requests. Exercise cold, warm and partial plans.
5. **P4 - Transport.** Remove redundant metadata reads and archive transfers
   at their owning boundaries. Scope reuse to verified immutable inputs in one
   role and attempt. Keep separate live reads and independent validation.
   Minimize cross-request payloads, measure API calls, downloaded bytes,
   archive counts and origin checks. Test repeated consumers, replacement,
   expiration, pagination, metadata mismatches, stale attempts and unavailability.

### Review and gates

Author and check this plan first. Review feasibility against the baseline
before implementation. Establish permanent failing regressions before fixes.
For each stage check work counts together with behavior. Preserve the same
required outcomes for identical inputs except for demonstrably irrelevant
reads. Compare source checks, preparation, group placement, accepted evidence
and critical path separately. Measure exact-input replays and the candidate
hosted run, including scheduling gaps and combined runner seconds. Do not set
machine-dependent time thresholds. Independent trust takes precedence over
a shorter schedule.

Run naming before implementation and at identifier boundaries, focused Node
contracts and affected audits, lint and formatting, scoped validation, audit,
all sixteen routing requirements, affected local E2E and exact target and
delivery checks. Review the staged diff and provenance against the same
candidate. Fix regressions at their owner. Stop delivery on an unverified
candidate or an unresolved privilege boundary. Verify the pushed PR head and
every required hosted job, report timings and limitations, and do not merge.

### Feasibility review

The baseline selects main inputs after sealing placement. Move selection ahead
of placement while keeping every cold dependency. A verified receipt already
identifies original build reports. Installation effects need an explicit,
independently checked origin because they have no outcome entry. Preserve
both cases without walking an unbounded chain. The worker already constructs
operation-specific mounts and limited child environments. Reuse that boundary
and keep the required validator on its own runner. Neither a scheduler hint
nor a worker report can grant a capability or certify its own producer.
