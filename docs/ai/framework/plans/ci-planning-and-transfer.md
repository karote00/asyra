# Source CI planning and transfer

## P0 through P4

The CI infrastructure PR owner coordinates this one development task and
retains closeout ownership through review. Base is main at
`14d76221b544cc0bfc78f53a9d1c015e7e2d21b5`. The verified build input work
in #474 is already in that base. The goal is less repeated planning,
evaluation and transfer for all source requests with the same required
proofs. Submit a ready PR and leave the merge to the reviewer.

Bound changes to the source CI planner, hosted handoffs, worker resource
preparation, source workflow, Agent evaluation tests and their source
contracts, focused fixtures and related guidance. Inspect the base
workflow, operation inventory and direct consumers of those paths. Review
the resulting diff, those consumers and the gates below. Preserve Framework,
Apps, SDKs, package versions, release processes, branch protection, local
browser selection and evaluator behavior. No new dependency or service.

## Evidence and acceptance

The #474 hosted plan took 50 s and g1 took 54 s including Actions setup.
New requests parsed 4,277 inputs. One referenced document triggered the
entire 43-test evaluation suite with 211 broker commands and 222 actions.
A warm consumer needed 8,284,941 bytes of a 122,872,677-byte installation
artifact. Compare identical inputs and record work counts, evidence,
transferred bytes and elapsed time separately. No timing threshold decides
functional correctness. Different changes and machines are not controls.

1. **P0 - immutable parser inputs.** Main integration may publish a reference
   to syntax from the verified producer of its exact tree. Authenticate the
   checkpoint, source identity, attempt, policy, platform, content and scope.
   Prefer eligible same-request evidence. Only immutable syntax by path and
   blob and verified control bytes can cross requests. Resolve edges, affected
   operations, checks and outcomes anew. Prove equivalent cold and warm plans,
   edits, deletion, identity changes and malformed, missing, expired, failed
   and fork inputs. Keep the original history barrier and direct obligations.
2. **P1 - case ownership.** Separate the evaluator replay contracts by
   catalog case and shared scenarios. Resolve literal references through
   the existing inventory. Exercise the document-only path and shared
   evaluator changes. Preserve all positive, negative, hostile, CLI,
   historical, review, holdout and regression scenarios and exact per-process
   outcomes including product timeouts. Account for private fixture creation
   in each isolated worker. Check catalog completeness, missing or extra
   actions and registrations. Keep the full local test command. A scenario
   must still run when any input it consumes changes.
3. **P2 - transfer by demand.** Separate tools needed by direct checks
   from those used exclusively by prerequisite builds. A shared profile
   belongs in the direct partition once. Preserve object and product
   handling, original producer names, digests, inventory and platform checks.
   Check cold, warm, mixed and invalid inputs. Inspect actual files requested,
   including the case where every prerequisite hits. Bound upload count
   independently of the number of operations.
4. **P3 - observations.** Measure planning phases with a monotonic clock.
   Report Git collection and hydration, parser preparation, syntax work,
   graph construction, selection, serialization and remote lookups. Distinguish
   nested measurements from wall time. Count reuse and verify observation
   boundaries independently of machine speed. Exclude diagnostics from keys.
5. **P4 - fixed costs.** Reuse a checkpoint lookup within a planning job.
   Preserve independent collector verification. Avoid preparing the package
   manager for fully restored workers. Cover missing optional resources,
   real package manager probes, audit, and a single setup per worker.
   Keep verified cold execution available and fail on invalid proof.

## Verification sequence

- Check naming before and during implementation. Establish permanent
  failing regression cases for unhandled behavior before changing owners.
  Use the existing source routing and isolated worker fixtures. Exercise
  actual workflows, source operations, archive selection and case outcomes.
- Check equivalent obligations and results at each boundary. Force invalid
  identities, omissions, corrupt transfers and cold paths. Compare selected
  work and command counts against the base. Separate local evidence from
  hosted evidence. A new policy needs its own verified main checkpoint
  before a later PR can consume it.
- Run focused source and evaluator tests, changed-file lint and formatting,
  naming, routing acceptance, the security audit, affected local validation
  and the explicit local browser gate. Verify delivery on the clean commit
  and recheck target and browser evidence before push and PR creation.
  Monitor each hosted job to completion and report timing by job with the
  baseline and limitations. Stop before merge. A failed check or a loss
  of evidence requires correcting the owner and repeating its affected gates.

## Pre-implementation review

The existing syntax scope deliberately contains the request number. Keep
that guard for ordinary history. Admit a different request only through a
verified main pointer to an original scope with the same parser profile.
Publish only for the exact tip, never inherit a syntax pointer from an
older checkpoint. The PR collector must still verify actual material use
independently of the planner. Retain one lookup per job, no process-global
cache. A request that changes the CI policy starts cold.

Splitting the evaluator changes fixture lifetimes. Count one private Git
setup per isolated fixture and retain the reviewed application actions.
Do not drop a negative test to fit the old process count. Keep policy
and case coverage explicit at the source operation boundary.

Partition installation outputs by their producing group's dependency
roles. A warm consumer may need a different subset, so recover the
producer's partition from its verified material record. Defer setup only
when every remaining action has a verified tool candidate and retain a
real installation path for a miss. Record nested timing spans without
adding them twice. Keep scope limited to this plan and its direct gates.
