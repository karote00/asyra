Feature: Whiteboard editing and document lifecycle

  # Test: playwright apps/asyra-whiteboard/e2e/document-session.spec.ts :: recovers two rectangles exactly once before acceptance
  Scenario: Reopen two rectangles before acceptance
    Given the first creation has not been accepted
    When the user creates another rectangle while the first send is waiting
    Then both publications should be in local storage in creation order
    And after leaving and reopening the document both clients should see the same two rectangles exactly once with no local Undo history

  # Test: playwright apps/asyra-whiteboard/e2e/document-session.spec.ts :: recovers two rectangles exactly once after a lost acknowledgement
  Scenario: Reopen two rectangles after a lost acknowledgement
    Given the first creation was accepted but its acknowledgement was lost
    When the user creates another rectangle while the first send is waiting
    Then both publications should be in local storage in creation order
    And after leaving and reopening the document both clients should see the same two rectangles exactly once with no local Undo history

  # Test: playwright apps/asyra-whiteboard/e2e/document-session.spec.ts :: retry saving repairs a failed IndexedDB write before reopening the socket document
  Scenario: Recover a shape after local retention fails
    Given the socket document cannot write to IndexedDB
    When the user draws a rectangle and retries saving after storage recovers
    Then the reopened board and an independent browser should contain that rectangle

  # Test: playwright apps/asyra-whiteboard/e2e/document-session.spec.ts :: a rejected asset upload can retry without dropping history or duplicating the image
  Scenario: Retry an unavailable image upload
    Given image storage rejects the initial upload and first retry
    When the user retries saving
    Then the peer should receive one image
    And the user should still be able to undo its insertion

  # Test: playwright apps/asyra-whiteboard/e2e/document-session.spec.ts :: socket document shares one reversible shape without echo across isolated browsers
  Scenario: Replay a committed shape through the reference server
    Given two independent browsers open the same file on the reference service
    When one creates a rectangle and invokes Undo and Redo
    Then the other sees the same identity and width after reload without local history
    And an image inserted later opens on the peer and a fresh client
    And a different file remains empty

  # Test: playwright apps/asyra-whiteboard/e2e/arrow-segments.spec.ts :: bound segments drag live, preserve ports, undo and reopen with inline labels
  Scenario: Drag a bound arrow segment and edit its label
    Given the board fixture for this operation is ready
    When I drag a bound arrow segment and edit its label
    Then the ports stay connected through Undo and reload

  # Test: playwright apps/asyra-whiteboard/e2e/assets.spec.ts :: image bytes survive reload, portable import into a clean client and PNG export
  Scenario: Export a board containing an image and import it into a clean editor
    Given the board fixture for this operation is ready
    When I export a board containing an image and import it into a clean editor
    Then the image bytes survive reload and appear in the PNG

  # Test: playwright apps/asyra-whiteboard/e2e/collaboration.spec.ts :: two clients converge, recover offline edits, and enforce view-only access
  Scenario: Edit a shared board offline and reconnect
    Given the board fixture for this operation is ready
    When I edit a shared board offline and reconnect
    Then both clients converge and a viewer cannot write

  # Test: playwright apps/asyra-whiteboard/e2e/connectors.spec.ts :: direct connections bind, follow targets, undo and survive reload without switching tools
  Scenario: Connect two objects directly and move one target
    Given the board fixture for this operation is ready
    When I connect two objects directly and move one target
    Then the arrow tracks its target through Undo and reload

  # Test: playwright apps/asyra-whiteboard/e2e/connectors.spec.ts :: connection cancellation and read-only views expose no accidental editing path
  Scenario: Cancel a connection gesture
    Given the board fixture for this operation is ready
    When I cancel a connection gesture
    Then no edge remains and view-only mode exposes no editing control

  # Test: playwright apps/asyra-whiteboard/e2e/editor-chrome.spec.ts :: corner resize fixes the opposite corner, cancels and commits one undo
  Scenario: Resize a corner and cancel before repeating the gesture
    Given the board fixture for this operation is ready
    When I resize a corner and cancel before repeating the gesture
    Then the opposite corner remains fixed and the accepted resize takes one Undo

  # Test: playwright apps/asyra-whiteboard/e2e/editor.spec.ts :: acknowledged local edits reopen with their style and text
  Scenario: Change text and style and wait for local acknowledgement
    Given the board fixture for this operation is ready
    When I change text and style and wait for local acknowledgement
    Then reopening restores the accepted edits

  # Test: playwright apps/asyra-whiteboard/e2e/editor.spec.ts :: resize and rotate controls commit once and restore through Undo
  Scenario: Resize and rotate the selected shape
    Given the board fixture for this operation is ready
    When I resize and rotate the selected shape
    Then each control commits once and Undo restores the previous state

  # Test: playwright apps/asyra-whiteboard/e2e/editor.spec.ts :: group, move, duplicate and ungroup preserve visible children after reload
  Scenario: Group and duplicate shapes then ungroup the copy
    Given the board fixture for this operation is ready
    When I group and duplicate shapes then ungroup the copy
    Then the visible child geometry survives reload

  # Test: playwright apps/asyra-whiteboard/e2e/editor.spec.ts :: read-only URL allows selection and export but rejects edit controls
  Scenario: Open a read-only board
    Given the board fixture for this operation is ready
    When I open a read-only board
    Then selection and export work without admitting edits

  # Test: playwright apps/asyra-whiteboard/e2e/fill-visibility.spec.ts :: multi-selection distinguishes shared and mixed properties through edits and Undo
  Scenario: Select shapes with different fills and change their appearance
    Given the board fixture for this operation is ready
    When I select shapes with different fills and change their appearance
    Then shared and mixed values remain distinct after Undo

  # Test: playwright apps/asyra-whiteboard/e2e/fit-zoom.spec.ts :: fit rolls back an active drag through Feature arbitration before changing the camera
  Scenario: Fit the document while a drag is active
    Given the board fixture for this operation is ready
    When I fit the document while a drag is active
    Then the drag rolls back before the camera moves

  # Test: playwright apps/asyra-whiteboard/e2e/interaction-recovery.spec.ts :: marquee narrows on click and reserves its double click for selection
  Scenario: Click one member after marquee selection
    Given the board fixture for this operation is ready
    When I click one member after marquee selection
    Then the member becomes the sole selection without opening text editing

  # Test: playwright apps/asyra-whiteboard/e2e/interaction-recovery.spec.ts :: shift-click narrows on click and reserves its double click for selection
  Scenario: Click one member after Shift selection
    Given the board fixture for this operation is ready
    When I click one member after Shift selection
    Then the member becomes the sole selection without opening text editing

  # Test: playwright apps/asyra-whiteboard/e2e/interaction-recovery.spec.ts :: select-all narrows on click and reserves its double click for selection
  Scenario: Click one member after selecting all objects
    Given the board fixture for this operation is ready
    When I click one member after selecting all objects
    Then the member becomes the sole selection without opening text editing

  # Test: playwright apps/asyra-whiteboard/e2e/performance.spec.ts :: mixed 1000 object import, edit, camera and recovery
  Scenario: Import and edit 1000 mixed objects
    Given the board fixture for this operation is ready
    When I import and edit 1000 mixed objects
    Then camera changes and recovery preserve the accepted board

  # Test: playwright apps/asyra-whiteboard/e2e/performance.spec.ts :: mixed 10000 object import, edit, camera and recovery
  Scenario: Import and edit 10000 mixed objects
    Given the board fixture for this operation is ready
    When I import and edit 10000 mixed objects
    Then camera changes and recovery preserve the accepted board
