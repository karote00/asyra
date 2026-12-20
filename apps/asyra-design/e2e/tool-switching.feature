Feature: Tool Switching
  As a user
  I want to switch between tools quickly
  So that I can perform different actions on the canvas

  # Test: playwright apps/asyra-design/e2e/tool-switching.spec.ts :: Tool Switching > should switch to Rectangle tool when pressing R key
  Scenario: Switch to Rectangle tool via keyboard
    Given I have the "Select" tool selected
    When I press "R"
    Then the "Rectangle" tool should become active

  # Test: playwright apps/asyra-design/e2e/oval.spec.ts :: Oval Tool > should switch to Oval tool when pressing O key
  Scenario: Switch to Oval tool via keyboard
    Given I have the "Select" tool selected
    When I press "O"
    Then the "Oval" tool should become active

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > switches to pen tool with keyboard shortcut
  Scenario: Switch to Pen tool via keyboard
    Given I have the "Select" tool selected
    When I press "P"
    Then the "Pen" tool should become active

  # Test: playwright apps/asyra-design/e2e/tool-switching.spec.ts :: Tool Switching > should switch to Select tool when pressing V key
  Scenario: Switch to Select tool via keyboard
    Given I have a non-select tool active
    When I press "V"
    Then the "Select" tool should become active

  # Test: playwright apps/asyra-design/e2e/tool-switching.spec.ts :: Tool Switching > should switch to Rectangle tool when clicking toolbar button
  Scenario: Switch tools via toolbar buttons
    Given the toolbar is visible
    When I click a tool button
    Then the clicked tool should become active
