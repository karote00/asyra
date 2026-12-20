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
- No product or Framework runtime changes beyond the approved Design debug
  entry boundary below. No new packages, browser startup
  in source CI, weaker process supervision, blanket exclusions, full local
  CI, new hardware budgets, new releases or merge. Stop a migration when
  equivalent evidence is missing. Keep the original check active and
  record its remaining dependency. Do not build mock production mechanisms.

### Design development entry

The owner clarified that browser development must keep the Core handle
while test imports must not publish it. The existing import touches window
before 39 files can run in Node. Move only this development assignment
to standalone browser bootstrap. Verify the original failure, a simulated
DOM import with no assignment, Node imports, the development handle and
the absence of production exposure. Verify the generated Design entry
in an isolated candidate. Synchronizing the committed distribution stays
with CLI release. Preserve SDK isolation and production behavior.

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

### Revised verification order

The isolated runner exposed two direct consumers that the initial
focused checks missed. Verify the Design handle policy together with its
import test, including rejection of an unintended global. Run the agent
guidance contract on the compact entry and its links before routing
acceptance. Keep the 10 KiB entry budget, the shared rule as the
authoritative source, and all existing browser and delivery checks.
Review only these owners and their isolated execution. A direct pass
cannot replace the full routing result.

### Hosted concurrent execution regression

Run 50620816294 reached an existing Design server evaluation deadline
before sending the first turn. This Node fixture is a direct consumer of
the new scheduler outside the 411-file environment inventory. Verify the
same eight modes and expired-start case under a controlled clock. Advance
work and report deadlines only after the simulated transport receives
the held request. Assert turn counts and the original result, interruption,
execution and cleanup checks. Preserve the real provider deadlines and
admission policy. Run the affected file, check the exact candidate again
and verify the hosted result.

### Reviewed placement and evidence

The #470 source group resolved 411 **files** to jsdom. Of these, 230
inherited a workspace default, 134 came from configuration or command
selection and 47 carried an explicit directive. Inspect the assertion
before selecting the environment. A functional test may still observe
a DOM integration.

| Owner         | Verified in Node | Kept in jsdom |
| ------------- | ---------------: | ------------: |
| Design        |              102 |            41 |
| Fieldscope    |                0 |             3 |
| Office        |               58 |             6 |
| Sim           |                7 |            15 |
| Whiteboard    |                7 |            53 |
| Starter       |                0 |             6 |
| Core          |               20 |            10 |
| Design System |                0 |             3 |
| Input System  |                0 |             6 |
| Preset        |               33 |            13 |
| Render        |               26 |             2 |
| Total         |              253 |           158 |

- 384 functional files cover commands and state (145), rendering data
  (61), scene geometry (58), owner integration (53), startup and lifecycle
  (26), input and focus (17), mounted subscriptions (14), and browser
  APIs or storage (10). Keep the actual handoffs. The remaining DOM tests
  include event dispatch, canvas creation, DOM parsing and focus.
- Eight isolated presentation candidates cover App, ElementIcon,
  GroupDisclosure, element properties, workbench, project controls,
  ColorPicker and IconButton. Nineteen files mix presentation with
  behavior. Separate the Whiteboard count's accessible output from its
  subscription and work-count test. Verify ColorPicker with and without
  alpha, IconButton disclosure and Input at minimum through four browser
  play functions. Keep source assertions active, including mixed tests
  where no automated equivalent covers the original handoff. Further
  extraction depends on a maintained browser gate for the same observations.
  None of these files as a whole requires replacement with an E2E journey.
- Pair the 4,084 migrated cases by title and outcome. Office keeps the
  two complete-scene observations with the existing scene fixture and
  separate asset tests. Design still needs DOMRect, DOMParser or browser
  startup in four of the 39 files previously blocked by the debug import.
  No new Framework runtime contract is needed.
- Local diagnostics for the first 211 files totaled 167.20 s in jsdom and
  128.83 s in Node across six owner runs. The separate 1,400-case Design
  API delivery audit spent about 182 s in cases in either environment.
  Keep distinct registration, mutation and schema checks. The environment
  change cannot remove that work. In the isolated CI runner, eight Render
  files with 56 identical results ran in 6.33 s at one slot and 2.36 s at
  four slots after tool preparation. Compare whole-job results on the PR.
  These samples are observations, never time limits.
