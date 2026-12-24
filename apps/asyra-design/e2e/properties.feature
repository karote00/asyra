Feature: Properties Panel
  As a user
  I want to view and edit selected target values
  So that I can make precise adjustments

  # Test: playwright apps/asyra-design/e2e/properties.spec.ts :: Property Management > should show properties for selected element
  Scenario: Show layout properties for selected element
    Given an element is selected
    When I open the properties panel
    Then I should see X, Y, W, H, and R fields

  # Test: playwright apps/asyra-design/e2e/properties.spec.ts :: Property Management > should show empty state when no element is selected
  Scenario: Hide layout properties when nothing is selected
    Given no element is selected
    When I open the properties panel
    Then layout fields should not be shown

  # Test: playwright apps/asyra-design/e2e/properties.spec.ts :: Property Management > should update element position via properties panel
  Scenario: Update numeric layout property
    Given an element is selected
    When I input a valid number in a layout field
    Then the element computed data should update

  # Test: playwright apps/asyra-design/e2e/scenario-coverage.spec.ts :: Reject non-finite input without changing position or history
  Scenario: Reject invalid numeric input
    Given an element is selected
    When I input a non-finite value in a numeric field
    Then the update should be rejected
    And previous valid value should remain effective

  # Test: playwright apps/asyra-design/e2e/properties.spec.ts :: Property Management > vector point fields project canonical geometry with one-step undo and redo
  Scenario: Show vector point panel in path editing context
    Given path editing mode is active for a vector
    And a vector point is selected
    When I open the properties panel
    Then I should see point X/Y fields instead of layout fields

  # Test: playwright apps/asyra-design/e2e/properties.spec.ts :: Property Management > should show fills section for selected element
  Scenario: Show fills section for selected element
    Given an element is selected
    When I open the properties panel
    Then I should see the fills section
    And at least one editable fill row

  # Test: playwright apps/asyra-design/e2e/properties.spec.ts :: Property Management > should show fills section for selected vector element
  Scenario: Show fills section for selected vector element
    Given a vector element is selected
    When I open the properties panel
    Then I should see the fills section
    And at least one editable fill row

  # Test: playwright apps/asyra-design/e2e/properties.spec.ts :: Property Management > should update fill color via properties panel color picker
  Scenario: Update fill color via color picker
    Given an element is selected
    And the fills section is visible
    When I change a fill color from the color picker
    Then the selected element computed `fills` color should update

  # Test: playwright apps/asyra-design/e2e/gradient-fill-handles.spec.ts :: Gradient Fill Handles > uses centered vertical handles when switching to gradient
  Scenario: Seed gradient metadata when switching fill type
    Given an element is selected
    And the fills section is visible
    When I switch a fill type from solid to gradient
    Then that fill entry should include gradientType, gradientStops, and gradientHandles data

  # Test: playwright apps/asyra-design/e2e/gradient-fill-handles.spec.ts :: Gradient Fill Handles > dragging the start handle updates normalized gradient data and keeps it after mouse up
  Scenario: Drag active gradient handles on canvas
    Given an element is selected
    And a gradient fill is active for editing
    When I drag a gradient handle on canvas
    Then the selected element computed `fills` gradientHandles should update
    And the drag should produce one undoable action

  # Test: playwright apps/asyra-design/e2e/properties.spec.ts :: Property Management > gradient strip stop drag previews locally and commits only the last position
  Scenario: Settle a gradient stop after local feedback
    Given an editable gradient fill
    When I drag a color stop along the strip
    Then the preview changes without sharing intermediate positions
    And release records the final position in one reversible action
