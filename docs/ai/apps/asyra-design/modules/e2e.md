# Module: E2E Coverage

## Location

- `apps/asyra-design/e2e/*`

## Current Suites

- `app.spec.ts`

  - app load/layout smoke

- `tool-switching.spec.ts`

  - keyboard and toolbar tool switching

- `element-creation.spec.ts`

  - rectangle creation flows

- `oval.spec.ts`

  - oval tool behavior

- `selection.spec.ts`

  - select/deselect via canvas and contents panel
  - drag selected element to move

- `group-interaction.spec.ts`

  - visible Group/Ungroup controls and standard shortcut route
  - nested Layers projection, collapse, undo/redo, save/load, geometry, and
    Scene Tree/Render identity preservation

- `layer-tree-reparent-reorder.spec.ts`

  - visible Layers pointer reorder and cross-Group reparent
  - collapsed Group reveal, workspace drop, multi-sibling order, cancel,
    undo/redo, save/load, geometry, and identity preservation

- `delete-element.spec.ts`

  - Delete/Backspace behavior for selected element and path-editing point delete branch

- `properties.spec.ts`

  - property panel visibility/editing

- `viewport-navigation.spec.ts`

  - zoom behavior

- `undo-redo.spec.ts`

  - history behavior

- `pen-tool.spec.ts`

  - pen tool and path-editing core flow
  - drag-to-bezier handle creation
  - curve-handle selection and point-target property visibility

- `conversational-ai.spec.ts`

  - required-file startup, server-prepared response consumption, attachment,
    vectorization, confirmation, failure, partial-result, history, and
    persistence behavior

- `collaboration.spec.ts`
  - uses the dedicated `playwright.collaboration.config.ts` composition
  - starts the repository document backend, socket server, and frontend, then
    opens three real app contexts against that complete local composition
  - covers local previews, same-file convergence after pointer-up,
    return-to-origin convergence, different-file room isolation, fixed-window
    backend checkpoint materialization, disconnect, and reconnect bootstrap;
    unit/integration suites own the exact one-synchronous-action
    publication/send assertions
  - is excluded from ordinary `playwright.config.ts` discovery so the normal
    E2E suite can select its own service composition

## Contract Notes

- tests rely on stable `data-testid` selectors
- tests assume layout constants for safe canvas click positions
- tests currently use keyboard shortcuts heavily to drive interaction state
- `APP_URL` is the single base URL for ordinary E2E, visual review,
  collaboration E2E, and the Vite server used by those suites
- ordinary and collaboration E2E run the DEV app runtime after the workspace
  build, but use imported test access and the fixed document diagnostic
  service. Human DevTools globals are not an E2E API; production
  bundle/exclusion behavior stays in separate package and build gates
- PR workflows run source checks only. Preview local browser work with
  `yarn validate:local --e2e` and run it with `yarn validate:local --e2e --run`.
  See [local validation](../../../workflows/local-affected-validation.md) for
  evidence, reuse and explicit environment requirements.
- The dedicated browser workflow runs
  `node scripts/ci/e2e/check-browser-sources.mjs` before discovery. It checks
  browser sources against each App's TypeScript project, including Design.
  The focused handoff project verifies its own dependency boundary.
- `scripts/run-e2e.sh` requires an explicit `E2E_SUITE` of `functional` or
  `render-contracts`. Collaboration has its own service launcher in
  `scripts/run-collaboration-e2e.sh`. Preserve service ownership and cleanup.
- Keep each Gherkin scenario bound to one primary executable case. Verify
  shortcuts with real browser input and document, selection, peer or durable
  results. The completion event synchronizes the command even at an empty
  history boundary. Held pointer tests send the shortcut before release.
  Transaction probes check committed changes separately from keyboard routing.
- Compare Scene Tree data with strategy input for projection regressions.
  Use engine commands and counts for work contracts. Verify visible output
  with the dedicated canvas or screenshot assertions.
- All GitHub Actions E2E jobs use the runner's installed Google Chrome channel,
  including render-contract and production-artifact checks. They do not install
  a Playwright-managed browser. Local render-contract runs use the same Chrome
  channel in headless mode.
- after creating the dense-vector fixture, the timing test waits for the active
  Collaboration session and publication outbox to become idle before installing
  phase timers; setup publication work is excluded without changing the normal
  App composition or measured workload
- the dense-vector timing scenario performs exactly 12 unmeasured warm-up
  operations on the same composed runtime before the 12 measured operations.
  Warm-up completion is checked, the measured counters are reset at one explicit
  boundary, and both sets of strategy timings are retained. The first measured
  sample is reported as `strategyGeometryFirstSampleMs`, not as a cold start.
  Phase total/p95/max values, including the former 5 ms engine handoff maximum,
  are diagnostic observations. They no longer block the general CI or local
  render-contract suite. The suite still blocks on sample counts, delta apply
  counts, rehydrate/save/snapshot work, geometry strategy execution, and exact
  snapshot correctness. Measured outliers are neither removed nor retried.
- The repository has no controlled render benchmark host or cross-version
  comparison harness. Timing output is not evidence of a performance pass and
  this policy does not establish that performance regressions are absent.
  Reference-hardware benchmarking remains an explicit validation gap.
- every render profile run writes `render-profile-samples.json` before assertions,
  including raw samples, phase timestamps, browser version and CDP performance
  metrics. `RENDER_DELTA_SAMPLES` retains the bounded warm-up/measured samples in
  CI logs. `E2E_RENDER_PERFORMANCE_TRACE=true` explicitly enables a Chrome V8/GC
  trace for diagnosis; trace overhead is not part of the default gate.
- the bounded 12-frame profile reports the lower sample quantile for p50/p95
  and separately reports max; these values describe this run only
- the 7,076-element two-actor Agent recording remains the explicit
  `RUN_AI_CRDT_VIDEO=1` resource gate and is not materialized by
  default ordinary or collaboration CI
- the collaboration suite may reuse manually started backend, socket, and app
  services; it does not replace the documented two-window manual test

## When Updating Behavior

If you change:

- tool semantics
- path editing flow
- panel visibility logic
- selector attributes

then update E2E tests in the same work.
