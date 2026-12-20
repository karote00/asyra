# Test ownership and source CI execution

## Task - separate presentation from functional coverage and distribute independent tests

Development tooling and test maintenance on
`159a1de41a0a3a3ae037c9c5c7c9913aa81ffd4d` following #470. The test
infrastructure PR owner coordinates review. The scope is the 411 Vitest
files resolved to jsdom in #470's large source group, their test configuration
and direct fixtures, source execution and its proofs, and repository rules.
This is a new task requested after the editor performance work. Leave the PR
open for owner review.

### Scope and evidence

- Freeze the candidate set using the previous group's inventory and exact
  Git tree. Check paths and environment provenance against the current
  Vitest directive, command, configuration and CI planning owners. Report
  mixed assertions separately from the runtime a file needs.
- Use the actual tests, public contracts, existing BDD mappings, nearby
  stories, targeted E2E observations and prior paired measurements. Review
  the slow cases for repeated setup or redundant assertions. Preserve
  distinct integration paths, interrupted input, geometry, work counts,
  lifetimes, adverse cases and product deadlines.
- No product or Framework runtime changes, new packages, browser startup
  in source CI, weaker process supervision, blanket exclusions, full local
  CI, new hardware budgets, new releases or merge. Stop a migration when
  equivalent evidence is missing. Keep the original check active and
  record its remaining dependency. Do not build mock production mechanisms.

### Implementation and failure boundaries

1. Add a common test ownership rule under Framework rules and route the
   project and coding standards to it. Separate domain decisions, owner
   integration, component presentation and complete browser journeys. Use
   the existing BDD and test placement rules. Browser stories must be
   exercised and asserted before replacing a source check.
2. Inventory the 411 files by purpose and environment. Select the smallest
   runtime supported by existing source and public APIs. Use the existing
   Vitest configuration and directive precedence in local and hosted runs.
   Verify paired case identities, outcomes and relevant environment branches.
   Split mixed assertions where possible. Preserve required DOM integration
   even when the corresponding domain behavior has independent coverage.
   Quantify remaining cases and justify retained expensive contracts.
3. Trace the selected operation through planning, resource preparation,
   execution and validation. Dependencies, verified outputs and tool
   preparation belong to the existing group. Distribute independent,
   isolated file runs with a bounded worker budget there. Preserve serial
   barriers, deterministic evidence order and one verified process per file.
   Stop new work on failure, drain active work and clean every private tree.
4. Review the source diff, direct test consumers and validation evidence.
   Record before and after data, supported limits and open risks. Push a
   ready PR following the existing delivery workflow.

### Verification

- Freeze path membership and compare before and after test titles, status,
  case counts and assertions for every migrated file. Run the affected
  owner cases with the actual configuration. Verify ambiguous input and
  mounting contracts at the original boundary. No test may disappear into
  a static story or be counted twice. Record any extraction and its
  replacement checks. No unproven removal.
- Prove distribution on deterministic blocked and released jobs, barriers,
  restricted workers and errors. Check actual isolated execution and exact
  operation identity, per-file evidence, process controls, missing or
  duplicated results, cleanup and one shared resource preparation. Compare
  identical work on a representative sample. Timings are diagnostic.
- Run the naming and formatting checks, relevant source tests and routing
  acceptance across its sixteen dimensions. Use the existing security,
  local E2E and delivery checks for the clean candidate. Check the exact
  PR head and report remote status separately from local evidence.
