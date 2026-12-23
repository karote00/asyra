# Source CI cost and scheduling

## P0 through P7

The source CI PR owner coordinates this task and retains closeout through
review. Start at main 0797ab187fbbde69e5d7c83c43a9d2caccdbb362 after #476.
Improve elapsed time and total runner use for small and large changes without
weakening source obligations. Keep the PR open for review.

This development task covers the shared source planner, operation graph,
dispatcher, resource store, hosted PR and periodic execution, collector,
integration handoffs, focused CI acceptance cases and their guidance. Use
the existing #476 reference, PR traces, representative candidate trees and
the direct callers and tests of these owners. Do not change product code,
third party dependencies, releases, branch rules, E2E admission, permissions
or the set of required source checks. Preserve one evidence record per
obligation, failure propagation, independent verification, freshness,
isolation, actual producer and origin checks and a complete cold path.

### Execution and acceptance

1. **P0 - cost accounting.** Derive job and phase costs from Actions timestamps
   and worker reports. Track work, readiness, queue and overlap, startup,
   installation, transfer, compute, verification and last completion. Keep
   diagnostics outside identity and proof inputs. Compare #476 and the
   candidate separately from identical-input replays.
2. **P1 - planning work.** Scope classification and manifest projections to
   their immutable input snapshot. Share internal graph reads without exposing
   mutable state. Batch known Git inputs at the owner before use, including
   partial hits. Check unique work counts, isolation and changed controls.
3. **P2 - incremental graph.** Reuse a verified exact base comparison and
   reverse input information within the existing index trust boundary.
   Recompute the candidate using its own policy, membership and source
   observations. Reuse only demonstrably unchanged facts. Missing provenance,
   unexpected versions, oversized or mismatched records and unsupported
   transitions must take the original complete route or reject invalid
   evidence. Test add, edit, delete, policy, ownership, probes, globs,
   dependencies, schedule transitions, forks, reruns and equivalent plans.
4. **P3 - cost-aware dispatch.** Separate hard dependencies from resource
   affinity. Coalesce tiny independent workloads, bound parallel jobs and
   distribute heavy independent work without breaking mounts, worker
   ordering, shared preparation, or per-file isolation. Use deterministic
   weights and launch critical work early. Test exact coverage, order,
   conservative barriers, zero work, heavy tails and resource demand.
5. **P4 - transfer.** Partition heavy or terminal outputs away from reusable
   products by actual demand and size. Keep every build, checksum, report,
   restore and original. Bound the number of partitions per producer.
   Exercise missing, corrupt, shared, direct and mixed consumption.
6. **P5 - workers.** Reduce repeated startup, dependency setup and input reads
   using the existing worker lifecycle. Retain tool probes, execution
   isolation, per-operation process contracts and failure cleanup.
7. **P6 - evidence.** Reduce repeated transport and verification work inside
   one attempt. Keep live candidate checks and a separate aggregate verifier.
   Reject tampering, partial results, duplicates, failures and stale proofs.
8. **P7 - contention and review.** Reproduce fixed queues of 1, 10, 50, 100
   and 500 requests. Compare tail wait, throughput, aggregate demand and
   starvation with equal capacity and inputs. Separate model assumptions
   from measurements. Review the full critical path, iterate within these
   owners for any regression or material remaining avoidable cost.

### Gates

Use permanent Node tests for affected owners and establish failing behavior
first. Assert exact IDs, reasons, dependency edges, keys and outcomes for
equivalent work, allowing intentional placement changes. Include exact work
counts and invalidation. Compare cold and warm planning for a document,
a small test change, cross-package edits, Framework and CI edits. Require
less repeated work and smaller overhead on the measured cases. Do not
apply machine-specific functional timeouts. Keep product and job safeguards.
Run naming at entry and implementation boundaries, formatting, scoped lint,
routing acceptance (all sixteen requirements), scoped local source checks,
security audit, explicit affected E2E and exact target and delivery checks.
Review staged changes and the handoffs against these invariants. Push only
the verified branch, create a ready PR and check every hosted job on the
current head. Report phase and job times, comparable baselines, independent
runner use and limitations. Do not merge.

### Feasibility review

The existing source catalog owns input discovery and dispatch receives
the complete cold plan. Reuse the authenticated parser envelope for
base facts. Never infer absence of required work from a timer, stale
index or prior success. Use a causal path for scheduling comparisons
rather than summing concurrent job durations. Worker assignment may
change but evidence follows the assigned group. No new service or
cross-request scheduler privileges are required. Preserve group-local
installation identity and count replay costs explicitly when partitioning.
The live queue is owned by GitHub. Its cross-request behavior can be
modeled and measured but cannot be guaranteed by one repository workflow.
