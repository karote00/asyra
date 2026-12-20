# Design API contracts and shared source test scheduling

## Task - partition the Design delivery audit and route source tests by responsibility

Development and test infrastructure work requested after #471. Base
`cf4f49afd08f2d5c4d297262088eced8a04bae8a`. The test infrastructure PR
owner coordinates closeout after review. Keep the PR open for owner review.

### Evidence and scope

The existing Node audit passed 1,400 distinct case titles in one file.
Summed case time was 190.21 seconds on the development machine. The 391
null-input checks used less than one second together. The 209 native usage
cases used about 68 seconds, including repeated enumeration and copying of
the same catalogue. Stateful recovery and deliberately broken discovery
fixtures need independent runtimes. These observations guide partitioning
and are not time limits.

Change the audit, its test-only fixtures, direct launchers and current
test references, shared source assignment and execution planning, routing
proofs and associated documentation. Inspect existing test names, import
edges, runner configuration, event plans, affected operations and actual
job timings. Keep Framework, product code, public APIs, packages, browser
routing, publication and unrelated tests outside this change. Do not add
dependencies, alter runner deadlines or run unrelated local suites.

### Implementation and review order

1. Freeze the baseline title multiset, case groups and results. Split the
   suite along observable contracts. Preserve table order, titles and all
   independent oracles. Keep fast negative checks, schema semantics and
   representative successful and adverse delivery paths on affected changes.
   Give expensive enumerations, corruption and recovery their own scheduled
   files. Keep an explicit local way to run every contract.
2. Eliminate repeated full catalogue reconstruction within a stable fixture.
   Verify ownership, invalidation and independent execution. Never share
   a modified runtime, spy history or result between independent probes.
3. Use the existing test inventory and operation graph. Allow exact source
   files to opt into one primary trigger for change, daily or weekly.
   Fail closed on missing, ambiguous or ineligible assignments. Preserve
   existing defaults and the weekly rollup of daily work. Retain ordinary
   dependencies and the existing exact-result reuse rules. A product file
   can affect several distinct contracts. Do not assign tests by substring
   or sever real dependency edges to shrink a group.
4. Check the actual Design movement edit against the selected PR operations
   and periodic coverage. Verify the canonical inventory and owners as well
   as execution. Align local launchers, live case references and authoring
   guidance with the resulting split.

### Acceptance and stop conditions

- Run the affected Vitest files in Node and compare original and new full
  titles and outcomes as multisets. Require all 1,400 originals exactly
  once across primary assignments. Account separately for new assertions.
  Exercise independent probes and catalogue work counts. Inspect moved
  assertion bodies and the optional inventory path for parity.
- Exercise positive and negative shared routing fixtures for Node and
  Vitest. Check affected selection, scheduled execution and absence of
  duplicate execution in each plan. Verify actual affected and scheduled
  membership, including a movement change. Keep the existing safety checks
  on disappearing tests. If evidence cannot be scheduled, retain the
  original check on changes until the gap is resolved.
- Run scoped formatting, lint, naming and type checks, routing acceptance,
  security policy, affected local validation and delivery checks. Review
  the bounded diff and resolve regressions before pushing. Open a regular
  PR, monitor required checks and report per-job elapsed time, critical
  path, baseline limitations and unverified scheduled runs. Do not merge.

### Audit map and maintenance

Paths are relative to `apps/asyra-design/server/__tests__/`. Counts describe
this catalogue. Keep the tables driven by registrations as the App evolves.

| Primary trigger | File                                        | Cases | Observations                                                                                                                 |
| --------------- | ------------------------------------------- | ----: | ---------------------------------------------------------------------------------------------------------------------------- |
| Change          | `api-delivery-audit.integration.test.ts`    |   397 | Native and action boundaries, scopes, actual final response, delivery controls and 389 exact searches including continuation |
| Change          | `api-delivery-schema.test.ts`               |     8 | Independent schema semantics and converter corruption                                                                        |
| Change          | `api-delivery-catalog.test.ts`              | 2 new | Enumeration count, invalidation, fixture isolation and duplicate names                                                       |
| Daily           | `api-delivery-actions.integration.test.ts`  |   338 | Independent direct Basic and qualified action usage                                                                          |
| Daily           | `api-delivery-native.integration.test.ts`   |   628 | Registration identity, optional export, usage, library composition and declared failures                                     |
| Daily           | `api-delivery-faults.integration.test.ts`   |    17 | Healthy and corrupted handoffs with isolated discovery producers                                                             |
| Daily           | `api-delivery-recovery.integration.test.ts` |    12 | Correction and partial progress across real invocation routes                                                                |

From `apps/asyra-design`, run
`yarn vitest run --environment node --no-file-parallelism server/__tests__/api-delivery-`
for the audit. The existing response harness also includes all seven files.
The existing inventory export is optional. Its registration equality check
runs even without export. The catalogue index is scoped to a host and
revision. Basic probes use an independent host so action probes still
observe cold production. Recovery and corruption keep fresh state per case.

The shared scheduling tests cover a one-time transition for an unchanged
test moving from changes to a periodic run. The original retirement guard
still blocks a missing, rewritten or manually hidden check. Movement affects
the focused delivery file on changes and all four periodic integration
files through real imports. Neither pure helper test depends on movement.
