Feature: Element Selection
  As a user
  I want to select and deselect elements
  So that I can edit the correct target

  # Test: playwright apps/asyra-design/e2e/selection.spec.ts :: Element Selection > should select a single element by clicking on it
  Scenario: Select a single element from canvas
    Given there is an element on canvas
    And I have the "Select" tool selected
    When I click on that element
    Then the element should be selected

  # Test: playwright apps/asyra-design/e2e/selection.spec.ts :: Element Selection > should deselect element by clicking empty space
  Scenario: Deselect by clicking empty canvas
    Given an element is selected
    When I click empty canvas area
    Then no element should remain selected

  # Test: playwright apps/asyra-design/e2e/area-selection.spec.ts :: workspace area selection replaces and toggles the live canvas selection
  Scenario: Drag empty canvas to area select
    Given there are elements on canvas
    And I have the "Select" tool selected
    When I drag an empty canvas area covering the elements
    Then the elements inside the dragged area should be selected

  # Test: playwright apps/asyra-design/e2e/selection.spec.ts :: Element Selection > projects area-selection preview before pointer release
  Scenario: Preview area membership locally
    Given I start an area selection on empty canvas
    When the rectangle includes an element
    Then I see the selection before any shared selection delivery
    And release creates one reversible selection change

  # Test: playwright apps/asyra-design/e2e/selection.spec.ts :: Element Selection > commits the current area-selection preview once on wheel interruption
  Scenario: Interrupt a live area selection with the wheel
    Given I have a new area selection while the pointer is down
    When the wheel interrupts the gesture before release
    Then the last selection is committed once and the later release has no effect
    And Undo and Redo restore the previous and final memberships

  # Test: playwright apps/asyra-design/e2e/selection.spec.ts :: Element Selection > should drag selected element to a new position
  Scenario: Drag selected element to move
    Given an element is selected on canvas
    When I drag from the selected element to a new position
    Then the selected element should update its canvas position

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

  # Test: playwright apps/asyra-design/e2e/selection.spec.ts :: Element Selection > should drag hovered unlocked element even when not preselected
  Scenario: Drag unselected unlocked element to move
    Given an unlocked element exists on canvas and is not selected
    When I drag from that unlocked element to a new position
    Then that element should become selected
    And that element should update its canvas position

  # Test: playwright apps/asyra-design/e2e/selection.spec.ts :: Element Selection > should select element via Contents Panel
  Scenario: Select from contents panel
    Given an element exists in the contents panel
    When I click the element row
    Then that element should be selected

  # Test: playwright apps/asyra-design/e2e/selection.spec.ts :: Element Selection > should deselect via Contents Panel empty area click
  Scenario: Deselect from contents panel empty area
    Given an element is selected
    When I click empty area in contents panel
    Then no element should remain selected

  # Test: playwright apps/asyra-design/e2e/selection.spec.ts :: Element Selection > should update hovered element id when moving over element bounds
  Scenario: Hover element on canvas
    Given there is an element on canvas
    When I move mouse over the element's visible geometry
    Then that element should become the hovered target

  # Test: playwright apps/asyra-design/e2e/selection.spec.ts :: Element Selection > should keep element hover stable while dragging across another element
  Scenario: Keep element hover stable while dragging across another element
    Given element A is the hovered drag target
    And element B is elsewhere on canvas
    When I drag element A across element B without releasing the pointer
    Then element B should not become the hovered target during the drag
    And element A should remain the hovered target during the drag

  # Test: playwright apps/asyra-design/e2e/group-hierarchy.spec.ts :: group double-click enters one child level and preserves vector editing
  Scenario Outline: Enter one child level by double-clicking a container
    Given the Select tool is active and no path is being edited
    And a selected <container> contains a nested container with a visible unlocked vector
    When I double-click the vector's visible geometry without modifiers
    Then only the immediate child of the selected container should be selected
    And its blue selection outline should surround its visible content
    And the same double-click should not enter vector path editing
    And the document geometry and hierarchy should remain unchanged
    Examples:
      | container                         |
      | Group                             |
      | Frame                             |
      | registered type inheriting Group  |

  # Test: playwright apps/asyra-design/e2e/group-hierarchy.spec.ts :: frame double-click enters one child level and preserves vector editing
  Scenario: Repeated double-clicks enter nested containers one level at a time
    Given a selected outer Group contains an inner Group containing a vector
    When I double-click the vector's visible geometry
    Then the inner Group should be selected
    When I double-click the vector's visible geometry again
    Then the vector should be selected without entering path editing
    When I double-click the selected vector again
    Then the existing vector path editing behavior should run

  # Test: vitest apps/asyra-design/src/controllers/__tests__/canvas-hierarchy-target.test.ts :: container double-click hierarchy target > enters only one level along the actual hit chain
  Scenario: Choose the frontmost child at the pointer
    Given a selected Group has two overlapping visible unlocked children
    When I double-click their overlapping visible geometry
    Then only the frontmost child should be selected

  # Test: vitest apps/asyra-design/src/controllers/__tests__/canvas-hierarchy-target.test.ts :: container double-click hierarchy target > rejects locked or hidden ancestry at %s
  Scenario Outline: Reject unavailable child targets
    Given a single container is selected
    When a double-click resolves to <target>
    Then the drill-down action should leave selection unchanged
    Examples:
      | target                              |
      | no child at that position           |
      | the container itself                |
      | an element outside the container    |
      | a locked or hidden child            |
      | a missing or invalid hierarchy      |

  # Test: vitest apps/asyra-design/src/features/selection/__tests__/double-click.test.ts :: container double-click selection Feature > preserves other tools and path editing
  Scenario: Preserve existing interaction modes
    Given another drawing tool or path editing is active, or a selection modifier is held
    When I double-click on a container
    Then container drill-down should not take over that interaction

  # Test: vitest apps/asyra-design/src/features/selection/__tests__/double-click.test.ts :: container double-click selection Feature > replaces the parent hover in the same gesture without waiting for mouse movement
  Scenario: Drill-down replaces ancestor hover without pointer movement
    Given a selected Group with a visible unlocked child under the pointer
    And the Group is currently hovered
    When I double-click to select the child and leave the pointer still
    Then the hovered element is the selected child
    And ordinary canvas hover and selection cannot target its ancestors
    And siblings remain available within the selected parent scope
