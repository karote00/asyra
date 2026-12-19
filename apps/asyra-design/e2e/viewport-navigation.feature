Feature: Viewport Navigation
  As a user
  I want to navigate the canvas quickly
  So that I can inspect details and overall composition

  # Test: playwright apps/asyra-design/e2e/viewport-navigation.spec.ts :: Viewport Navigation > should zoom in when scrolling mouse wheel up
  Scenario: Zoom in with wheel + modifier key
    Given I am over the canvas
    When I scroll wheel up while holding Meta/Ctrl
    Then zoom level should increase

  # Test: playwright apps/asyra-design/e2e/viewport-navigation.spec.ts :: Viewport Navigation > should zoom out when scrolling mouse wheel down
  Scenario: Zoom out with wheel + modifier key
    Given I am over the canvas
    When I scroll wheel down while holding Meta/Ctrl
    Then zoom level should decrease

  # Test: playwright apps/asyra-design/e2e/scenario-coverage.spec.ts :: Pan the canvas without changing its zoom
  Scenario: Pan with wheel without zoom modifier
    Given I am over the canvas
    When I scroll wheel without Meta/Ctrl
    Then viewport position should pan

  # Test: playwright apps/asyra-design/e2e/viewport-navigation.spec.ts :: zoom fit centers portrait content with AI panel closed
  Scenario: Zoom fit shortcut
    Given the document has content
    When I run zoom-fit shortcut
    Then viewport should frame all content with padding
