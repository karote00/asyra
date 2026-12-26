# Asyra Design App Context

This folder is the app-level implementation context for **Asyra Design**.

## Read Order

1. `APP_ESSENTIALS.md`
2. `CODING_STANDARDS.md`
3. `ARCHITECTURE.md`
4. `API_SURFACES.md`
5. `WORKFLOW.md`
6. `REQUEST_ROUTING.md`
7. `CONSTRAINTS.md`
8. `PLANS.md`
9. `rules/*`
10. `specs/*`
11. `modules/*`
12. `features/*`
13. `apps/asyra-design/e2e/*`
14. `prd/*`
15. `epics/*`
16. `golden-paths/*`
17. `task-breakdowns/*`
18. `BEST_PRACTICES.md`
19. `decisions/releases/*` (app decision history by release timeline)

## Source and diagnostic test entry points

Use `yarn workspace @asyra/asyra-design test:manual:recorded-bootstrap` for
the recorded-document encoding probe. Only this explicit probe reads the
large recording for this measurement. The server response harness excludes
the recording and browser discovery contracts. Source checks do not enable
diagnostics through environment flags. Use `typecheck:manual` to check
the native and recording contracts. Run `test:bundles` and
`test:framework-bundles` explicitly for production output checks.

### Source test schedules

The [test policy](../../../../scripts/ci/test-cadence.json) assigns individual
files using the [source test schedules](../../workflows/local-affected-validation.md#source-test-schedules).
Ordinary Design tests continue to run on affected changes and in scheduled
suites. The explicit App commands remain available for direct verification.

A test belongs on affected changes when a failure should block the merge.
Compare the failing input, real owner, observed result and trigger with the
proposed replacement. A short test of a related helper may miss a regression
at a caller. Use elapsed time to plan isolation and parallelism.

- **Changes** exercise provider admission, privacy, process cleanup, cancellation,
  report settlement, Responses exchanges and retries. Exercise real creation,
  attachment, receipt and tool chains to catch replay, wrong targets and lost
  progress. Verify executable discovery and Knowledge examples at the consumer.
  Exercise prepared history, inspection invalidation, recorded vector round trips,
  compilation counts and byte limits even on large documents.
- **Daily** extends the same three reference import queries from the published
  name and one opaque name on changes to two more opaque names. Both suites
  share the ranking, schema, qualified execution and no-dispatch assertions.
  The separate API delivery enumeration and fault suites retain their schedules.
  Weekly includes each Daily test once.
- **Weekly only** samples repeated vector pack, encode, parse and admission times
  for both representations. The matching change tests check the same recorded
  drawings, both wire paths and the single compilation independently of timing.

When splitting a file, keep the same case names, assertions, fixtures and
runner environment. Update the type project and explicit commands that
selected the original. Check the real operation graph in
[the catalog tests](../../../../scripts/__tests__/operations/catalog.cases.mjs)
and run every moved file. A change that moves an intact file off the PR
path still runs it once during the transition.

## Interpretation Priority

When docs overlap, follow this order:

1. `rules/*` (hard rules)
2. `specs/*` (product semantic and inspector contracts)
3. `modules/*` (app contracts and boundaries)
4. `features/*` (feature behavior contracts)
5. `apps/asyra-design/e2e/*` (behavior expectations)
6. `prd/*` (product-level requirements)
7. `epics/*` (capability grouping and scope)
8. `golden-paths/*` (project-approved implementation playbooks)
9. `task-breakdowns/*` (execution slices)
10. `BEST_PRACTICES.md` (general guidance)
11. `PLANS.md` (future work index only)

## Scope

These docs are for **app-level behavior** only.
Framework-level contracts belong to `docs/ai/framework/*`.
Cross-cutting history rules come from `docs/ai/decisions/README.md`.

Asyra Design also inherits all framework hard rules, including
`docs/ai/framework/rules/bugfix-test-first.md` and
`docs/ai/framework/rules/no-patch-fixes.md`. App fixes must repair the canonical
owner step, must first prove whether existing formal tests detect the bug, and
must not add app-specific patch render output, patch UI state, patch export
output, or visual fallback paths.

## Source-of-Truth Rule

If app implementation changes contract-level behavior, update this folder in the same work.
