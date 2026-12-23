# Verified source CI inputs and execution

## Task - measure and reuse source CI work across verified main revisions

Development tooling task based on `4c57f1b87e078f95892a62826f4a497ba4ae65bc`
after #473. The test infrastructure PR owner coordinates closeout after review.
Scope includes source planning, workers, evidence collection, main integration,
their workflow and acceptance contracts and related guidance. Move the
Design collaboration manifest assertions to the existing command contract
suite, preserving compiled server checks in the integration suite. Preserve Framework,
App and SDK implementations, package formats, browser selection, release,
dependency versions and branch protection. Submit a ready PR for review only.

### Review before implementation

Replaying #473 from its Git trees reproduced all 102 operations and keys.
Editing just a test command selected three builds directly and pulled in 20
prerequisites. Keeping the test changes without that command selected 18
prerequisites. The 18 outputs matched #471 exactly. The worker installed
17 tool environments. Fifteen matched the earlier run. Execution took 229 s
in that group, including transport and setup. These are baseline observations,
not deadlines. Different PR scopes cannot establish a controlled speedup.

The initial proposal needs four constraints.

- A command change can matter to a script reader, pre/post hook or a build.
  Limit projection to understood consumers. Keep unknown reads exact.
- A passing PR is not a shared cache authority. Use a successful main
  integration covering the exact merged tree. Keep original evidence,
  repository, workflow, attempt, policy, platform and output identity.
  No fork, unverified PR, failed attempt or partial record can supply a hit.
- Share only immutable inputs. A main archive may satisfy a prerequisite.
  Every directly affected check still needs its own ordinary PR proof.
  Keep the complete cold work available until each optional input passes
  authentication and materialization. Missing inputs must allow fresh work.
- Parallelism requires actual asynchronous process execution, dependency
  ordering, bounded admission and cleanup even after failure. Reproducibility
  must come from producing stable paths, never editing or weakening digests.

### Owner handoffs and acceptance

1. **P0 - observations.** Measure worker preparation, installation or
   restoration, commands and wall time with a monotonic clock. Preserve
   per-operation identities and evidence. Show batch membership and aggregate
   concurrent timings separately from elapsed time. Check counts and reject
   impossible timings. Do not use time as a functional oracle.
2. **P1 - effective inputs.** Use the operation inventory, manifest view
   and semantic keys. Check script-only edits against real build, type and
   test consumers. Include negative controls for dependency, export, command,
   source, hook and script reader changes. Retain tests of compiled products.
3. **P2 - build reuse.** Bind a main material inventory to verified merged
   PR evidence and the main checkpoint. Track bounded original provenance,
   preserve the same-request history barrier and explicitly revalidate
   build outputs. Exercise successful reuse, mixed hits, changed dependencies,
   invalid identity, corruption, absence, expiry and a failed producer.
   Reject false reports, double execution and missing obligations.
4. **P3 - installations.** Reuse the tool store and existing authenticated
   archive paths with exact projected dependencies, toolchain, lock and
   platform identity. Preserve separate per-profile environments and tree
   verification. Check warm and cold execution, invalidation and fallback.
5. **P4 - concurrency.** Run independent builds within resource limits.
   Check real child execution and ordered reports. Exercise dependency
   barriers, contention, single-slot operation, failure and cleanup.
6. **P5 - reproducibility.** Compare outputs of independent materializations,
   including source maps and hashed asset references. Preserve strict
   byte comparisons. Check for collisions and leaks between operations.

Use current repository inventory and formal routing cases. Compare cold
and warm runs on identical inputs by executed operations, validated results,
bytes and elapsed time. Test control paths with fixtures when main-only
publication cannot run before merge. Review observed selection against the
original scenarios. Require focused tests, naming, formatting and lint,
security checks, full routing acceptance, affected local browser selection,
delivery verification and the hosted PR workflow. Record timing limitations,
including any path awaiting a successful main checkpoint. Keep the branch
open. A failure of an actual check must stay visible. If an optimization
cannot retain its evidence, stop that optimization and re-evaluate within
this scope rather than skipping validation.

### Local evidence and limits

Replay the two #473 Git snapshots with the same manifest assertion split on
both sides. Keep the exact test command change and the PR's source edits.
The new plan selects 18 prerequisite builds with the same keys and no
direct builds. The five removed builds are the Design app, its reference
server, the design system, SDK components and Design SDK. The server suite
no longer runs for an unrelated script edit. Its manifest assertions run
in the entrypoint suite. The compiled server still runs for its own inputs.

In an isolated local worker, the resulting group verified 23 outcomes in
both runs. One cold run took 52.37 s with 18 builds and 11 installations.
Using locally archived outputs took 26.06 s with 18 restored products and
three restored installations. Four test files and one type check executed
in both. A separate production configuration change with the server test
selected verified 22 outcomes twice. The Design application built on both
passes. Compare by operation ID because the last cold output can be a
different prerequisite. The application output tree matched byte for byte.

These observations include local archive creation and opening but exclude
GitHub network transfer, queueing and checkout. The main publication step
can only run on a subsequent push to main. Recheck a later hosted PR with
the same policy and inspect its restored products before attributing any
hosted wall time savings to cross-request reuse.
