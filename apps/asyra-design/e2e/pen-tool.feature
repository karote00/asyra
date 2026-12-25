Feature: Pen Tool and Path Editing
  As a user
  I want to create and edit vector paths
  So that I can draw custom vector shapes

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > creates a new vector on empty canvas click
  Scenario: Create a new vector when pen is active
    Given I have the "Pen" tool selected
    And I am not in path editing mode
    When I mouse down on canvas
    Then a new vector should be created
    And first anchor point should be added

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > dragging while adding a connected point keeps new anchor selected
  Scenario: Append points to selected path-editing vector
    Given I have the "Pen" tool selected
    And path editing mode is active for one selected vector
    When I mouse down on canvas
    Then a new anchor point should be appended to that vector

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > second-point drag creates curve handles in the edited path
  Scenario: Drag after appending connected point creates bezier handles
    Given I have the "Pen" tool selected
    And path editing mode is active for one selected vector
    And the new point has a connected previous point in the current subpath
    When I mouse down and drag on canvas
    Then bezier handles should be created for both the connected point and the new point
    And the selected point target should remain the new point anchor

  # Test: collaboration apps/asyra-design/e2e/collaboration.spec.ts :: pen drag-to-add commits topology and curve frames together on release
  Scenario: Connected drag-to-add reaches peers after settlement
    Given two connected clients are editing the same vector
    When one client mouse downs to append a connected point
    Then only the author should see the new anchor and segment
    When that client drags to create bezier handles and releases the pointer
    Then the peer should receive the committed topology and curve data
    And the complete drag-to-add action should remain one undoable action

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > second-point micro drag below threshold keeps first segment straight
  Scenario: Second-point micro drag below threshold keeps first segment straight
    Given I have the "Pen" tool selected
    And path editing mode is active for one selected vector
    When I create the second point with movement below drag threshold
    Then the first segment should remain straight
    And no unintended connected-point bezier handle should be created

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > dragging first point of a subpath does not create bezier handles
  Scenario: Drag on first point of a subpath does not create bezier handles
    Given I have the "Pen" tool selected
    And I am adding the first point of a subpath
    When I mouse down and drag on canvas
    Then no bezier handle should be created for that first point

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > moving selected anchor point also translates its curve handles
  Scenario: Moving selected anchor also translates its curve handles
    Given path editing mode is active with a selected anchor that has curve handles
    When I drag the selected anchor to a new position
    Then the connected curve handles should move with that anchor

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > dragging selected out-handle updates handle position and keeps target selected
  Scenario: Dragging selected handle updates handle position and keeps handle target
    Given path editing mode is active with a selected out-handle target
    When I drag that selected out-handle to a new position
    Then that out-handle position should update
    And the selected point target should remain out-handle

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > prepend-point drag in path editing keeps the new anchor selected
  Scenario: Prepend-point drag keeps new anchor selected
    Given I have the "Pen" tool selected in path editing mode
    And split/new-subpath mode is active with a valid endpoint continuation source
    When I drag to prepend a new connected point
    Then the newly inserted anchor should remain selected after drag end

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > enter enables path editing mode for one selected vector
  Scenario: Enter path editing mode with Enter key
    Given exactly one vector element is selected
    When I press Enter
    Then path editing mode should start for that vector

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > double click on vector enables path editing mode
  Scenario: Enter path editing mode by double click
    Given exactly one vector element is selected
    When I double click within that vector bounds
    Then path editing mode should start for that vector

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > escape disconnects then exits path editing to select before creating a new vector
  Scenario: Escape disconnects pen continuation before exiting path editing
    Given path editing mode is active
    And the primary tool is pen
    And pen has a connected continuation preview
    When I press Escape
    Then path editing mode should remain active
    And pen should be disconnected from the current continuation

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > escape removes a single-point subpath created after disconnecting pen continuation
  Scenario: Escape removes a newly created single-point subpath
    Given path editing mode is active
    And the primary tool is pen
    And pen has created a new subpath with only one point
    When I press Escape
    Then that single-point subpath should be removed
    And path editing mode should remain active

  # Test: playwright apps/asyra-design/e2e/scenario-coverage.spec.ts :: Leave path editing after disconnecting the Pen
  Scenario: Escape exits path editing after pen continuation is disconnected
    Given path editing mode is active
    And the primary tool is pen
    And pen is disconnected from the current continuation
    When I press Escape
    Then path editing mode should exit
    And the primary tool should be select

  # Test: vitest apps/asyra-design/src/features/pen-tool/__tests__/transient-preview-cancel.test.ts :: Pen Tool transient preview cancellation > discards the Pen curve preview before forced rollback cleanup returns
  Scenario: Forced rollback discards transient vector preview
    Given a pen or vector-point drag has updated local computed preview
    And canonical Props still contain the pre-preview vector values
    When the Feature System invokes forced-rollback cancel
    Then the affected transient vector caches should be cleared as one batch
    And current canonical Props should be reprojected to local computed data
    And no Undo action, shared publication, CRDT data, or persistence snapshot should be created

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > canonical selection drives each successive Pen connection before display refresh
  Scenario: Point selection in path editing mode
    Given path editing mode is active
    And primary tool is not pen
    When I click on a hovered vector point
    Then that point should become selected point state

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > curve control handle can be selected and shown in properties panel
  Scenario: Curve handle selection exposes handle data
    Given path editing mode is active with visible curve handles
    And primary tool is not pen
    When I click on a hovered out-handle
    Then that out-handle should become selected point target state
    And properties panel should show the selected handle target and coordinates

  # Test: vitest packages/preset/src/__tests__/vector-path-editing-render-layer.test.ts :: vector path editing handle visibility > uses selected point index to wrap neighbors for closed subpaths
  Scenario: Closed subpath handle visibility wraps around selected endpoint
    Given path editing mode is active for a closed subpath
    And an endpoint anchor is selected
    Then curve handles for `n-1`, `n`, and `n+1` anchors should all be visible

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > select mode hovers and selects segment in path-editing mode
  Scenario: Segment hover/selection in path editing mode
    Given path editing mode is active for one vector
    And primary tool is not pen
    When I hover a segment away from anchor/control points
    Then segment hover state should be set for that editing vector
    When I click that hovered segment
    Then segment selection state should be set for that editing vector

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > split mode enables ghost insert point while connected preview mode keeps it hidden
  Scenario: Pen preview mode controls ghost insert point visibility
    Given I have the "Pen" tool selected in path editing mode
    And continuation preview segment is connected
    When I hover a segment away from anchor/control points
    Then ghost insert point preview should stay hidden
    When split/new-subpath mode is active and I hover the segment again
    Then ghost insert point preview should be visible

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > pen source-select can continue from an arbitrary anchor and connect to another anchor
  Scenario: Pen add mode only allows endpoint anchor hover
    Given I have the "Pen" tool selected in path editing mode
    And continuation preview segment is connected
    When I hover a non-endpoint anchor on the editing path
    Then hovered vector point state should stay empty
    When I hover an endpoint curve control point
    Then hovered vector point state should stay empty
    When I hover a valid endpoint anchor
    Then hovered vector point state should target that anchor

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > connected endpoint click merges two subpaths into one subpath
  Scenario: Connected endpoint click merges two subpaths
    Given I have the "Pen" tool selected in path editing mode
    And continuation preview segment is connected
    And there are at least two open subpaths in the editing vector
    When I click an endpoint anchor on a different subpath
    Then no new anchor point should be created by that click
    And those two subpaths should merge into one open subpath
    And split/new-subpath mode should become active

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > connected endpoint click on opposite side closes current subpath
  Scenario: Connected endpoint click closes current subpath
    Given I have the "Pen" tool selected in path editing mode
    And continuation preview segment is connected
    When I click the opposite endpoint of the current open subpath
    Then that subpath should become closed in network data
    And split/new-subpath mode should become active

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > split mode segment click splits in-place and inserted point is shared by two segments
  Scenario: Segment split keeps split/new-subpath mode
    Given I have the "Pen" tool selected in path editing mode
    And I split a segment by clicking its insert preview point
    Then split/new-subpath mode should remain active
    And connected append preview segment should stay hidden
    And the inserted anchor should be shared by the two resulting segments

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > split mode click on endpoint selects it before continuing subpath append
  Scenario: Split mode endpoint click sets continuation source before append
    Given I have the "Pen" tool selected in path editing mode
    And split/new-subpath mode is active
    When I click an endpoint anchor of the editing path
    Then that endpoint should become the selected continuation source
    When I add the next point
    Then append should continue from that selected endpoint

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > path editing blocks hover/selection on non-editing elements
  Scenario: Path editing blocks other-element hover and selection
    Given path editing mode is active for one vector
    And primary tool is Select
    When I move pointer over a different element
    Then hovered element id should stay null for that non-editing element
    When I click that different element
    Then element selection should remain on the editing vector

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > keeps editing the newly created vector until Escape
  Scenario: Pen session keeps editing the new vector until Escape exit
    Given I create a new vector with the Pen tool
    When I continue clicking with Pen active
    Then additional points should keep appending to that same editing vector
    When I press Escape with no vector point or segment selection
    Then path editing should exit

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > creates a new vector when selected element is not vector
  Scenario: Pen action creates new vector when current selection is non-vector
    Given a non-vector element is selected
    And I have the "Pen" tool selected
    When I click on canvas
    Then a new vector should be created for pen editing

  # Test: playwright apps/asyra-design/e2e/pen-tool.spec.ts :: Pen Tool - Editing Flow > keeps one render object per persisted vector id after client reload
  Scenario: Refresh keeps one render object per vector element id
    Given a vector exists on canvas
    When the page is refreshed
    Then each vector element id should map to exactly one render object

  # Also: collaboration apps/asyra-design/e2e/collaboration.spec.ts :: pen drag-to-add commits topology and curve frames together on release
  # Test: vitest apps/asyra-design/src/features/pen-tool/__tests__/transient-preview-cancel.test.ts :: Pen Tool transient preview cancellation > previews Pen handles and settles them once
  Scenario: Finish a connected point and its curve in one action
    Given a peer can see the first point
    When I press to append the second point and drag its handles
    Then the peer receives the added point and final controls only after settlement
    And one Undo removes the new point and its controls together
