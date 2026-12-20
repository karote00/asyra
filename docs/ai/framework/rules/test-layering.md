# Rule - test ownership and execution environments

Use this rule for all Framework, Preset, App, SDK, CLI, tool and script
tests. Apply it to new and changed behavior. The scope and test permissions
of the task still apply.

## Separate the decisions

Classify each assertion by the behavior that can break. Then choose the
smallest environment that can actually observe it. A unit or integration
label alone does not decide whether a DOM is necessary.

| Responsibility | Evidence                                                                               | Preferred boundary                                                                                                                  |
| -------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Business logic | Commands, validation, calculations, state transitions, ordering and invalidation       | Give the existing owner data and assert results in Node. Avoid booting UI for inputs it does not need.                              |
| Integration    | Registration, dispatch, persistence, subscriptions, handoffs, cleanup and work counts  | Exercise the actual connected owners with the smallest valid fixture. Use Node where sufficient.                                    |
| Presentation   | Rendered state, semantics, accessibility, styling and user interactions on a component | Exercise an isolated component with controlled inputs and explicit assertions. Prefer executable Storybook stories where supported. |
| End to end     | A complete user journey across real browser and product boundaries                     | Reuse the owning application's dedicated E2E scenarios.                                                                             |

Keep presentation assertions separate from business rules. Test rule
permutations at the rule owner. Keep focused integration checks when real
delivery can fail even if both endpoints pass in isolation. For example,
a shortcut mapping can be checked without UI. A listener attached to the
wrong element can only be detected by exercising the host connection.
A numeric geometry invariant belongs with the data producer even if the
result is visible on a canvas.

## Environment selection

- Default new functional suites to Node. Explicitly scope DOM dependencies
  to the files or coherent suites that need them. State the observed host
  behavior in the test name or fixture. Check transitive startup and
  environment-dependent branches before changing a runtime.
- A DOM integration may need event targets, focus, browser APIs or a mounted
  subscription. Keep the real supported boundary. Do not add fake globals,
  type casts or test-only production switches just to claim Node coverage.
  Layout, actual browser input, native downloads and graphics require
  suitable browser evidence when those behaviors are the contract.
- Keep CI and local runtime selection aligned. Honor explicit file directives.
  Exercise browser-based stories in an explicit browser workflow only.
  Preserve source-only PR checks and supervised processes.

## Primary execution

Give each behavior one primary test and one primary execution trigger
where possible. Keep different owners or failure modes separate even
when they import the same module. Separate inexpensive contracts from
large enumerations and stateful recovery before assigning a cadence.
Follow the [source test schedules](../../workflows/local-affected-validation.md#source-test-schedules)
and verify positive and negative selection against actual changes.
A dependency edge alone does not justify removing coverage.

## Migration and cost

Before deleting, moving or consolidating a case, identify its failure mode,
fixture, input and observations. Show where each observation is still
exercised. Verify matching case discovery and outcomes for environment
changes. For a replacement, prove the same failure is detected before
retiring the original. Static examples, snapshots of unrelated output
and a passing build are insufficient. Keep each existing BDD scenario
mapped to its own executable primary test.

Measure startup, fixture cost, execution and scheduling separately when
possible. Preserve isolation, deterministic results, fail-fast behavior,
outer safeguards and cleanup. Follow [file and test maintainability](file-and-test-maintainability.md)
for the necessity and timing review and [test placement](../CODING_STANDARDS.md#test-placement-standards)
for file locations.
