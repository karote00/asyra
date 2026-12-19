Feature: Undo and Redo
  # Test: playwright apps/asyra-design/e2e/undo-redo.spec.ts :: Undo/Redo Actions > should undo element creation
  @undo-create
  Scenario: should undo element creation
    Given I created an element
    When I trigger Undo
    Then the created element should be removed

  # Test: playwright apps/asyra-design/e2e/undo-redo.spec.ts :: Undo/Redo Actions > should redo element creation
  @redo-create
  Scenario: should redo element creation
    Given I created an element and then undid it
    When I trigger Redo
    Then the element should be restored

  # Test: playwright apps/asyra-design/e2e/undo-redo.spec.ts :: Undo/Redo Actions > should undo multiple actions in sequence
  @multiple-actions
  Scenario: should undo multiple actions in sequence
    Given I created three elements
    When I trigger Undo three times
    Then the element count decreases one at a time to zero
    When I trigger Redo twice
    Then the element count increases one at a time to two

  # Test: playwright apps/asyra-design/e2e/undo-redo.spec.ts :: Undo/Redo Actions > drag-create keeps immediate canonical updates in one undo commit
  @drag-create
  Scenario: drag-create keeps immediate canonical updates in one undo commit
    Given I draw a rectangle by dragging on the canvas
    When I release the pointer
    Then there is one new Undo entry
    And one Undo removes the rectangle

  # Test: playwright apps/asyra-design/e2e/undo-redo.spec.ts :: Undo/Redo Actions > drag-move creates one Undo entry for the complete gesture
  @move-selected
  Scenario: drag-move creates one Undo entry for the complete gesture
    Given a selected rectangle
    When I drag it across multiple pointer samples
    Then one Undo restores the original position
    And one Redo restores the final position

  # Test: playwright apps/asyra-design/e2e/undo-redo.spec.ts :: Undo/Redo Actions > Undo interrupts the active drag and preserves Redo through durable reload
  @interrupt-drag
  Scenario: Undo interrupts the active drag and preserves Redo through durable reload
    Given the document contains a saved rectangle
    When I drag the rectangle without releasing the pointer
    Then the displayed position changes and the document remains unchanged
    When I press Undo and then release the pointer
    Then the saved rectangle retains its original position
    When I trigger Redo and reopen the saved document
    Then the rectangle is at the last previewed position

  # Test: playwright apps/asyra-design/e2e/undo-redo.spec.ts :: Undo/Redo Actions > drag on an unselected target selects it and creates one move Undo entry
  @move-unselected
  Scenario: drag on an unselected target selects it and creates one move Undo entry
    Given one rectangle is selected
    When I drag another unlocked rectangle
    Then the dragged rectangle becomes selected
    And one Undo restores its original position
    And the other rectangle still exists
