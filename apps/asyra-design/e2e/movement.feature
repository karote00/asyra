Feature: Design movement settlement

  # Test: vitest apps/asyra-design/src/features/move-elements/__tests__/feature.test.ts :: move canvas hierarchy target handoff > presents a distinct release once and commits the retained net changes
  Scenario: Movement returns one axis at release
    Given a selection has moved along two axes
    When the release sample restores one axis
    Then the last preview includes the return and the transaction writes the remaining displacement

  # Test: vitest apps/asyra-design/src/features/move-elements/__tests__/feature.test.ts :: move canvas hierarchy target handoff > presents and commits release-only movement beyond the threshold
  Scenario: Release arrives without an intermediate move
    Given the pointer is down on a selected shape
    When the next event is a release beyond the movement threshold
    Then the release position is previewed and committed once
