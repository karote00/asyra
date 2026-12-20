Feature: Bounded local Undo history
  Scenario: Retain the latest 50 actions by default
    Given a new Factory
    When 51 independent actions change a value from 0 to 51
    Then Undo stops at 1 after 50 steps
    And Redo restores all 50 actions in order

  Scenario: Count a nested batch as one action
    Given a full history
    When a nested transaction updates many properties
    Then only the oldest action expires
    And one Undo and one Redo replay the whole batch

  Scenario: Count a history group only when sealed
    Given a full history
    When a producer commits several members of a group
    Then the group consumes one slot when sealed
    And it replays as one action

  Scenario: Restore the oldest action after a late failure
    Given a full history
    When shared delivery fails during settlement
    Then rollback restores the original value and every retained action

  Scenario: Ignore changes without local Undo evidence
    Given a full history
    When an empty group, a non-undoable edit and a remote change complete
    Then every original local action remains undoable

  Scenario: Replace the redo branch after a new edit
    Given a full history with one action undone
    When a new local edit commits
    Then Redo cannot restore the old branch
    And the earlier retained action remains undoable

  Scenario: Preserve each Factory limit across document replacement
    Given two Factories with different capacities
    When one resets and stages a replacement document
    Then it keeps its own limit and the other history is unchanged

  Scenario: Reject invalid history limits
    When a Factory is constructed with an invalid capacity
    Then it rejects the setting before any transaction can start
