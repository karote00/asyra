Feature: BIM editing and document lifecycle

  # Test: playwright apps/asyra-bim/e2e/document-session.spec.ts :: recovers two columns exactly once before acceptance
  Scenario: Reopen two columns before acceptance
    Given the first creation has not been accepted
    When the user creates another column while the first send is waiting
    Then both publications should be in local storage in creation order
    And after leaving and reopening the document both clients should see the same two columns exactly once with no local Undo history

  # Test: playwright apps/asyra-bim/e2e/document-session.spec.ts :: recovers two columns exactly once after a lost acknowledgement
  Scenario: Reopen two columns after a lost acknowledgement
    Given the first creation was accepted but its acknowledgement was lost
    When the user creates another column while the first send is waiting
    Then both publications should be in local storage in creation order
    And after leaving and reopening the document both clients should see the same two columns exactly once with no local Undo history

  # Test: playwright apps/asyra-bim/e2e/document-session.spec.ts :: retry saving repairs a failed IndexedDB write before reopening the socket document
  Scenario: Recover a column after local retention fails
    Given the socket document cannot write to IndexedDB
    When the user adds a column and retries saving after storage recovers
    Then the reopened model and an independent browser should contain that column

  # Also: playwright apps/asyra-bim/e2e/browser-storage.spec.ts :: only one writer can append to the same observed checkpoint
  # Also: playwright apps/asyra-bim/e2e/browser-storage.spec.ts :: a checkpoint replacement invalidates a peer with the same journal length
  # Test: playwright apps/asyra-bim/e2e/browser-storage.spec.ts :: a stale tab cannot append after deletion or replace a newer checkpoint
  Scenario: A stale browser tab cannot overwrite a newer model
    Given two tabs opened the same model and one deleted a member
    When the other tab edits that member
    Then both journal append and checkpoint replacement should fail visibly
    And reopening the saved model should allow edits again

  # Test: playwright apps/asyra-bim/e2e/document-session.spec.ts :: socket document shares member geometry and replays Undo and Redo without peer history
  Scenario: Replay a committed model edit through the reference server
    Given two independent browsers open the same file on the reference service
    When one adds a column and invokes Undo and Redo
    Then the other sees the same geometry before and after reload without local history
    And a different file remains empty

  # Test: playwright apps/asyra-bim/e2e/browser-storage.spec.ts :: browser documents use isolated IndexedDB slots for every size
  Scenario: Open two documents in separate storage slots
    Given the model fixture for this operation is ready
    When I open two documents in separate storage slots
    Then changes in either slot leave the other file intact

  # Test: playwright apps/asyra-bim/e2e/browser-storage.spec.ts :: a checkpoint survives edit and history increments and a missing increment blocks reopen
  Scenario: Reject incomplete local history before replacing the live model
    Given an edit, Undo and Redo after a checkpoint
    When the second stored increment goes missing
    Then reopening leaves the live model intact and an explicit save replaces the damaged sequence

  # Test: playwright apps/asyra-bim/e2e/component-creation.spec.ts :: parameter column drafts are inert and confirmation survives Undo and reopening
  Scenario: Preview and confirm a parametric column
    Given the model fixture for this operation is ready
    When I preview and confirm a parametric column
    Then only confirmation creates a member that Undo and reload can restore

  # Test: playwright apps/asyra-bim/e2e/computed-presentation.spec.ts :: authored edits and duplication do not bake a computed frame and restore through history and reopen
  Scenario: Edit and duplicate a member during computed presentation
    Given the model fixture for this operation is ready
    When I edit and duplicate a member during computed presentation
    Then history and reload preserve authored values without baking the preview

  # Test: playwright apps/asyra-bim/e2e/computed-presentation.spec.ts :: drag sessions apply pointer deltas to authored positions during computed presentation
  Scenario: Move a member during computed presentation
    Given the model fixture for this operation is ready
    When I move a member during computed presentation
    Then the drag delta applies to its authored position

  # Test: playwright apps/asyra-bim/e2e/direct-modeling.spec.ts :: moving multiple members commits once and survives Undo, Redo and reload
  Scenario: Drag multiple independent members together
    Given the model fixture for this operation is ready
    When I drag multiple independent members together
    Then one Undo restores the selection and Redo survives reload

  # Test: playwright apps/asyra-bim/e2e/group-commands.spec.ts :: group commands preserve roots, duplicate hierarchy and undo deletion
  Scenario: Group and duplicate selected roots then undo deletion
    Given the model fixture for this operation is ready
    When I group and duplicate selected roots then undo deletion
    Then the nested hierarchy retains its ownership

  # Test: playwright apps/asyra-bim/e2e/group-disclosure.spec.ts :: group row modifier selection toggles once without expanding the group
  Scenario: Toggle a group row with a modifier
    Given the model fixture for this operation is ready
    When I toggle a group row with a modifier
    Then only the selection changes and the disclosure stays closed

  # Test: playwright apps/asyra-bim/e2e/group-selection.spec.ts :: group selection preserves identity and Shift spans visible group rows
  Scenario: Extend selection across visible group rows
    Given the model fixture for this operation is ready
    When I extend selection across visible group rows
    Then the selected identities match the visible range

  # Test: playwright apps/asyra-bim/e2e/multi-101.spec.ts :: multi-101 moves 40,000 individual members through one gesture and history entry
  Scenario: Move 40000 independent members of multi-101
    Given the model fixture for this operation is ready
    When I move 40000 independent members of multi-101
    Then the other 5625 members stay fixed and one history entry restores the move

  # Test: playwright apps/asyra-bim/e2e/multi-101.spec.ts :: multi-101 moves all 45,625 members in five groups through one gesture and history entry
  Scenario: Select and move the five multi-101 root groups
    Given the model fixture for this operation is ready
    When I select and move the five multi-101 root groups
    Then all 45625 members move with five selected roots and one Undo action

  # Test: playwright apps/asyra-bim/e2e/multi-properties.spec.ts :: multi-selection dimensions reuse geometry preparation once per member
  Scenario: Change dimensions on a multiple selection
    Given the model fixture for this operation is ready
    When I change dimensions on a multiple selection
    Then geometry preparation runs once per affected member

  # Test: playwright apps/asyra-bim/e2e/owner-lifecycle.spec.ts :: all member owners stay independent through duplication, deletion, Undo and reopening
  Scenario: Duplicate a member and delete the original
    Given the model fixture for this operation is ready
    When I duplicate a member and delete the original
    Then Undo and reload preserve the independent component owners

  # Test: playwright apps/asyra-bim/e2e/resize-inspector.spec.ts :: effective extents edit the same canonical resized solid and survive history and reload
  Scenario: Resize the solid using effective extents
    Given the model fixture for this operation is ready
    When I resize the solid using effective extents
    Then the inspector and reopened geometry agree after Undo and Redo

  # Test: playwright apps/asyra-bim/e2e/studio.spec.ts :: normal member editing, atomic history, invalid draft and saved reopen
  Scenario: Enter an invalid member draft after a valid edit
    Given the model fixture for this operation is ready
    When I enter an invalid member draft after a valid edit
    Then history and the reopened file preserve the last accepted member

  # Test: playwright apps/asyra-bim/e2e/tree-flags.spec.ts :: tree rename lock and visibility use canonical metadata with undo and reload
  Scenario: Rename a member then toggle lock and visibility
    Given the model fixture for this operation is ready
    When I rename a member then toggle lock and visibility
    Then history and reload restore the canonical metadata

  # Test: vitest apps/asyra-bim/src/common-apis/__tests__/movement-work.test.ts :: restores only returned presentation axes and writes the remaining release displacement once
  Scenario: Finish a member movement at a distinct release point
    Given a presented member differs from its authored position
    When a final sample restores one axis
    Then the preview shows both changes and the transaction excludes the restored axis

  # Test: vitest apps/asyra-bim/src/render-layers/__tests__/selection-feedback.test.ts :: shares one group reduction across bounds, the inspector axes and a selection until invalidated
  Scenario: Reuse valid group bounds
    Given a group contains two members
    When selection and inspector read the same geometry
    Then each member contributes once until the geometry changes
