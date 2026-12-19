Feature: Conversational Agent drawing
  As a designer
  I want the Agent to execute registered document actions
  So that generated drawings remain editable, collaborative, persistent, and reversible

  Background:
    Given the App opened one required non-empty fileId
    And the configured service selected the file-scoped document
    And production composed one server-action-batch provider
    And live delivery started after Core loaded the document

  # Test: playwright apps/asyra-design/e2e/conversational-ai.spec.ts :: Conversational AI drawing > executes the file-scoped server action batch through the production Agent flow
  Scenario: One server-prepared action batch enters one registered action route
    Given the user attached one accepted image
    When the user submits one Agent request
    Then the provider should POST the exact request to the same-origin backend
    And the backend should return one versioned AiActionBatch
    And the 7076 sample should read its checked-in ordered AiActionBatch instruction file directly
    And the sample should retain no SVG or alternate drawing source
    And Runtime should validate only the bounded action control envelope
    And permission, confirmation, and execution should preserve the prepared arguments identity
    And the registered action should call ordinary App common APIs
    And the frontend should not rebuild, normalize, clone, freeze, or compare the complete drawing geometry
    And no alternate provider or URL-selected execution route should exist

  # Also: vitest apps/asyra-design/server/__tests__/action-batch.test.ts :: crdt-7076 action-batch backend sample > rejects a different instruction or image before action preparation
  # Test: vitest apps/asyra-design/server/__tests__/action-batch.test.ts :: crdt-7076 action-batch backend sample > bypasses the model provider for the exact 7076 sample
  Scenario: Domain knowledge remains backend-only while the 7076 sample bypasses it
    Given the browser sends bounded App context without a domain prompt or image-tool catalog
    When an ordinary Agent request reaches the same-origin action-batch backend
    Then the backend should require a provider endpoint, model, and API key before calling the configured model
    And only the backend should add the App domain prompt and registered image-tool catalog
    And the API key should remain in the backend authorization header and never enter the browser or provider request body
    But an exact 7076 sample request should return its checked-in ordered AiActionBatch before loading the prompt, provider configuration, or model path
    And a partially matching 7076 request should fail without falling back to the configured model

  # Also: vitest apps/asyra-design/src/ai/__tests__/composition-actions.test.ts :: Asyra Design AI composition action execution > creates the canonical Group before ordered child slices without post-hoc regrouping
  # Also: vitest apps/asyra-design/src/ai/__tests__/transaction.test.ts :: Design invocation history groups > publishes each member and permits independent user Undo before sealing one AI entry
  # Test: vitest apps/asyra-design/src/ai/__tests__/composition-actions.test.ts :: Asyra Design AI composition action execution > submits one large accepted composition as ordered progressive batches
  Scenario: One bulk action creates independently editable elements
    Given one prepared action contains 513 Vector descriptors and one Group descriptor
    When the registered insert action executes
    Then the App should group its successful member transactions into one Undo entry
    And Core should create 513 independently addressable Vector elements and one Group
    And Props and Scene Tree should preflight each complete plural request before mutation
    And every accepted progressive slice should become visible through the ordinary projection route
    And Factory should create one intended Undo entry for the outer action
    And Collaboration should receive minimal ordered SharedPublications without History evidence
    And each SharedPublication payload should remain trusted after local canonical owner admission

  # Also: collaboration apps/asyra-design/e2e/collaboration.spec.ts :: partial Fill updates preserve computed and UI fields on both peers through Undo and Redo
  # Test: playwright apps/asyra-design/e2e/properties.spec.ts :: Property Management > should update element dimensions via properties panel
  Scenario: Agent output remains editable through the Property panel
    Given the Agent created a Vector composition
    When the user edits position, dimensions, rotation, fill, stroke, or a selected Vector point
    Then the App should write canonical Props data through one ordinary transaction route
    And Scene Tree should publish the corresponding local computed projection
    And Render and the Property panel should display the new value
    And the peer should receive the canonical property change
    And one Undo should restore the prior value on both Actors
    And one Redo should restore the edited value on both Actors

  # Also: collaboration apps/asyra-design/e2e/collaboration.spec.ts :: keeps create and drag previews local until pointer release
  # Test: playwright apps/asyra-design/e2e/properties.spec.ts :: Property Management > color picker drag keeps one active transaction and commits on mouse up
  Scenario: Continuous property input is immediate but creates one Undo action
    Given the user begins dragging a continuous Property control
    When the control emits intermediate values
    Then each preview should update the local editor immediately
    And only the successfully completed change should be published to the peer
    But the pointer session should remain one outer transaction
    And pointer-up should close exactly one Undo action

  # Also: collaboration apps/asyra-design/e2e/collaboration.spec.ts :: recovers a failed IndexedDB prefix with subsequent real edits and durable reload
  # Test: vitest apps/asyra-design/src/init/__tests__/collaboration-lifecycle.test.ts :: reopens the socket bootstrap and hydrates checkpoint plus tail before reconnect becomes live
  Scenario: File-scoped persistence restores accepted work
    Given the user performed manual and Agent actions
    And the user performed Undo and Redo
    And the Actor accepted one remote publication
    When the page reloads with the same fileId
    Then Core should load the server checkpoint and ordered accepted tail
    And recover local changes retained by the file-scoped outbox
    And no old-format or localStorage compatibility route should run
    And the Agent transport should not act as document persistence

  # Also: vitest apps/asyra-design/src/init/__tests__/collaboration-lifecycle.test.ts :: settles after remote apply without saving the receiving document
  # Test: vitest packages/factory/src/__tests__/factory.test.ts :: Factory > commits progressive remote slices once without Undo or outbound publication
  Scenario: Remote apply has no local History or echo
    Given Actor A and Actor B opened the same fileId
    When Actor A commits one canonical action
    Then Actor B should process each source publication through one remote Factory transaction
    And Actor B should apply ordered trusted source slices without recursive payload revalidation
    And Actor B should cross a cooperative paint boundary between visible source slices
    And Actor B should create no local Undo entry
    And Actor B should send no echo publication
    And Actor B should acknowledge application without sending a second storage request

  # Also: vitest apps/asyra-design/src/ai/__tests__/presentation.test.ts :: Asyra Design AI presentation summaries > keeps the sanitized action explanation when no member survives the failed request
  # Test: vitest apps/asyra-design/src/ai/__tests__/transaction.test.ts :: Design invocation history groups > rolls back a failed first Agent mutation with no history, commit or publication
  Scenario: Failure in the first Agent mutation leaves no committed work
    Given one registered Agent action is inside its first member transaction
    When a fatal canonical owner failure occurs
    Then Factory should use the ordinary transaction journal to compensate already visible slices
    And no separate Agent forward or inverse artifact should exist
    And no failed result should be persisted
    And the user should receive bounded terminal failure evidence without raw arguments

  # Test: vitest apps/asyra-design/src/ai/__tests__/interrupted-design.integration.test.ts :: preserves interrupted canonical members through receipts, Undo, Redo, publication and reload after %s
  Scenario: A later failure preserves only committed Agent members
    Given a progressive drawing already has a committed prefix
    When the next member rolls back
    Then only the prefix should survive publication and reload
    And one Undo and Redo should remove and restore that prefix

  # Test: vitest apps/asyra-design/src/init/__tests__/collaboration-lifecycle.test.ts :: isolates the Design session and its Reset for the public name %s
  Scenario: Design public names cannot reset another editor's document
    Given a public Design name also identifies a BIM storage key
    When the user opens and resets the Design file
    Then the room and the reset should use the distinct Design storage key

  # Test: node apps/asyra-design/__tests__/debug-global-boundary.test.mjs :: debug Window handles are defined for human DevTools but never consumed by code
  Scenario: DevTools globals remain human-only
    When a human opens browser DevTools
    Then the human may inspect the Core, Collaboration, Canvas debugger, and performance handles
    But product code, tests, E2E, and scripts should use imported owner APIs or the fixed document diagnostic service
    And no automation path should read or mutate a DevTools handle
