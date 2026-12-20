Feature: Design document recovery

  # Test: collaboration apps/asyra-design/e2e/collaboration.spec.ts :: recovers two rectangles exactly once before acceptance
  Scenario: Reopen two rectangles before acceptance
    Given the first creation has not been accepted
    When the user creates another rectangle while the first send is waiting
    Then both publications should be in local storage in creation order
    And after leaving and reopening the document both clients should see the same two rectangles exactly once with no local Undo history

  # Test: collaboration apps/asyra-design/e2e/collaboration.spec.ts :: recovers two rectangles exactly once after a lost acknowledgement
  Scenario: Reopen two rectangles after a lost acknowledgement
    Given the first creation was accepted but its acknowledgement was lost
    When the user creates another rectangle while the first send is waiting
    Then both publications should be in local storage in creation order
    And after leaving and reopening the document both clients should see the same two rectangles exactly once with no local Undo history
