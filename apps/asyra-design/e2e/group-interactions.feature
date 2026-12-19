Feature: Group and Ungroup interactions
  As a designer
  I want Group and Ungroup to use one canonical command contract
  So that hierarchy, selection, history, and collaboration remain consistent

  # Test: vitest apps/asyra-design/src/features/group-elements/__tests__/index.test.ts :: Group and Ungroup feature transaction > groups and selects only the created official Group in one transaction
  Scenario: Group an eligible selection
    Given the current selection is eligible for Group
    When I invoke the Group command
    Then one official Group should replace the selected siblings at their canonical slot
    And only the new Group should be selected
    And the visible child geometry should remain at the same world positions
    And the operation should create one intended undo commit

  # Test: vitest apps/asyra-design/src/features/group-elements/__tests__/index.test.ts :: Group and Ungroup feature transaction > ungroups normal and empty Groups with exact post-selection
  Scenario: Ungroup one selected official Group
    Given exactly one eligible official Group is selected
    When I invoke the Ungroup command
    Then the former children should replace the Group at its canonical slot
    And the former children should be selected in canonical order
    And their identities and visible world positions should remain unchanged
    And the operation should create one intended undo commit

  # Test: vitest apps/asyra-design/src/controllers/__tests__/group-commands.test.ts :: Group command eligibility and intent > rejects empty, duplicate, missing, workspace, and mixed-parent selection
  Scenario: Reject an unavailable Group command without mutation
    Given the current selection is not eligible for Group
    When I invoke the Group command
    Then no hierarchy or selection state should change
    And no transaction, undo entry, or shared publication should be created

  # Test: vitest apps/asyra-design/src/controllers/__tests__/group-commands.test.ts :: Group command eligibility and intent > allows ungroup only for one projected official Group with a parent
  Scenario: Reject an unavailable Ungroup command without mutation
    Given the current selection is not eligible for Ungroup
    When I invoke the Ungroup command
    Then no hierarchy or selection state should change
    And no transaction, undo entry, or shared publication should be created

  # Test: vitest apps/asyra-design/src/features/group-elements/__tests__/index.test.ts :: Group and Ungroup feature transaction > maps the registered shortcut snapshot to Group or Shift+Ungroup
  Scenario Outline: Invoke Group from the platform shortcut
    Given Group is currently eligible
    And the app uses the "<platform>" shortcut mapping
    When I press "<shortcut>"
    Then the existing Group feature command should run exactly once

    Examples:
      | platform      | shortcut |
      | macOS         | Meta+G   |
      | Windows/Linux | Ctrl+G   |

  # Test: vitest apps/asyra-design/src/config/__tests__/group-shortcuts.test.ts :: Group shortcut routing > registers one Meta and one Ctrl combo without a duplicate Shift combo
  Scenario Outline: Invoke Ungroup from the platform shortcut
    Given Ungroup is currently eligible
    And the app uses the "<platform>" shortcut mapping
    When I press "<shortcut>"
    Then the existing Ungroup feature command should run exactly once

    Examples:
      | platform      | shortcut          |
      | macOS         | Meta+Shift+G       |
      | Windows/Linux | Ctrl+Shift+G       |

  # Test: playwright apps/asyra-design/e2e/scenario-coverage.spec.ts :: Keep group commands out of the layers header
  Scenario: Exclude Group commands from the Layers header
    Given the Layers/Contents panel is visible
    Then the header should not expose Group or Ungroup buttons
    And the existing Group and Ungroup features should remain reachable through Context Menu and platform shortcuts
