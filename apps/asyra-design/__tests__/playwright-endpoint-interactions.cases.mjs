import assert from 'node:assert/strict'
import test from 'node:test'
import { specSource, highDetailSource } from './playwright-endpoint-sources.mjs'

test('endpoint measurements isolate local attribution and two-actor interactions', () => {
  const localURLSource = specSource.slice(
    specSource.indexOf('const singleActorAppURL'),
    specSource.indexOf('const waitForCollaboration')
  )

  assert.match(localURLSource, /fileId/)
  assert.match(
    specSource,
    /single-Actor local attribution[\s\S]*profiledSingleActorAppURL\(fileId\)[\s\S]*waitForCollaboration\(actor\.page,\s*['"]Actor A['"]\)/
  )
  const localAttributionSource = specSource.slice(
    specSource.indexOf("test('single-Actor local attribution'"),
    specSource.indexOf("test('creation-only high-detail endpoint proof'")
  )

  assert.ok(
    localAttributionSource.indexOf('await createActor(') <
      localAttributionSource.indexOf('await waitForGuardReady('),
    'the blank Actor must exist before the stable process baseline is accepted'
  )
  assert.match(
    localAttributionSource,
    /startGuardPhase\(['"]local-request['"]\)[\s\S]*endGuardPhase\(['"]local-request['"]\)/
  )
  assert.ok(
    localAttributionSource.indexOf('prepareAiTurn(actor.page, prompt)') <
      localAttributionSource.indexOf('await waitForGuardReady('),
    'prompt fill and locator actionability must finish before request timing'
  )
  assert.ok(
    localAttributionSource.indexOf("startGuardPhase('local-request')") <
      localAttributionSource.indexOf('triggerPreparedAiTurn(preparedTurn)'),
    'the prepared request dispatch must begin inside local-request'
  )
  assert.ok(
    localAttributionSource.indexOf("endGuardPhase('local-request')") <
      localAttributionSource.indexOf(
        'assertPreparedAiTurnSettled(preparedTurn)'
      ),
    'UI correctness assertions must run after product timing'
  )
  const measuredLocalRequestSource = localAttributionSource.slice(
    localAttributionSource.indexOf("startGuardPhase('local-request')"),
    localAttributionSource.indexOf("endGuardPhase('local-request')")
  )

  assert.doesNotMatch(
    measuredLocalRequestSource,
    /getBy|\.locator\(|expect\(|\.fill\(|\.boundingBox\(/
  )
  assert.match(
    measuredLocalRequestSource,
    /triggerPreparedAiTurn\(preparedTurn\)[\s\S]*heartbeat\.waitForComplete/
  )
  assert.doesNotMatch(
    localAttributionSource,
    /startGuardPhase\(['"](?:app|collaboration|agent)/
  )
  assert.ok(
    localAttributionSource.indexOf('await installBoundedDiagnostics(') <
      localAttributionSource.indexOf('await waitForGuardReady('),
    'harness diagnostics must be installed before request identity is frozen'
  )
  assert.ok(
    localAttributionSource.indexOf(
      "waitForCollaboration(actor.page, 'Actor A')"
    ) < localAttributionSource.indexOf('await waitForGuardReady('),
    'Collaboration must be ready before request identity is frozen'
  )
  assert.ok(
    localAttributionSource.indexOf('await openAgent(actor.page)') <
      localAttributionSource.indexOf('await waitForGuardReady('),
    'Agent bootstrap must complete before request identity is frozen'
  )
  const localHeartbeatControllerSource = specSource.slice(
    specSource.indexOf('const createLocalAttributionHeartbeatController'),
    specSource.indexOf('const readCanonicalSummary')
  )

  assert.match(localHeartbeatControllerSource, /latestCompletedPhase/)
  assert.match(localHeartbeatControllerSource, /activeHeartbeatPhase/)
  assert.match(
    localHeartbeatControllerSource,
    /activePhase:\s*activeHeartbeatPhase[\s\S]*phase:\s*latestCompletedPhase/
  )
  assert.doesNotMatch(
    localAttributionSource,
    /finally\s*{[\s\S]{0,500}postPhaseBoundary\(['"]end['"]/
  )
  assert.match(
    specSource,
    /completed\.publications\.actorALocalSent\)\.toBeGreaterThan\(0\)[\s\S]*actorBRemoteProcessed\)\.toBe\(0\)/
  )
  const twoActorActivitySource = specSource.slice(
    specSource.indexOf("test('two-Actor operation and idle attribution'"),
    specSource.indexOf("test('creation-only high-detail endpoint proof'")
  )

  assert.match(twoActorActivitySource, /Performance\.getMetrics/)
  assert.match(twoActorActivitySource, /summarizeRendererPerformanceWindow/)
  assert.match(twoActorActivitySource, /prepareAiTurn\(\s*actorA/)
  assert.match(twoActorActivitySource, /triggerPreparedAiTurn\(preparedTurn\)/)
  assert.match(
    twoActorActivitySource,
    /completePhase\(['"]post-completion-idle['"]\)[\s\S]*assertPreparedAiTurnSettled\(preparedTurn\)/
  )
  assert.match(
    twoActorActivitySource,
    /waitForBothComplete[\s\S]*endGuardPhase\(['"]operation['"]\)[\s\S]*startPhase\(['"]post-completion-idle['"]\)[\s\S]*delay\(10_000\)[\s\S]*completePhase\(['"]post-completion-idle['"]\)/
  )
  assert.match(
    twoActorActivitySource,
    /let requestedItems: ServerResponseItemCount\s*=\s*16[\s\S]*endpointAttributionCase\s*===\s*['"]1280-two-actor-attribution['"][\s\S]{0,80}requestedItems\s*=\s*1280[\s\S]*expectedTotal\s*=\s*requestedItems\s*\+\s*1/
  )
  assert.match(
    twoActorActivitySource,
    /requestedItems\s*===\s*1280[\s\S]*create the 1280-item CRDT performance fixture/
  )
  assert.match(
    twoActorActivitySource,
    /endpointAttributionCase\s*===\s*['"]320-two-actor-attribution['"][\s\S]{0,80}requestedItems\s*=\s*320/
  )
  assert.match(
    twoActorActivitySource,
    /requestedItems\s*===\s*320[\s\S]*create the 320-item CRDT performance fixture/
  )
  assert.match(
    twoActorActivitySource,
    /proofKind:\s*['"]collaboration-attribution['"]/
  )
  assert.match(twoActorActivitySource, /actorAOperation/)
  assert.match(twoActorActivitySource, /actorBOperation/)
  assert.match(twoActorActivitySource, /actorAIdle/)
  assert.match(twoActorActivitySource, /actorBIdle/)
  assert.match(
    twoActorActivitySource,
    /actorAIdleStart[\s\S]*delay\(10_000\)[\s\S]*summarizeRendererPerformanceWindow\(\s*actorAIdleStart/
  )
  assert.match(
    twoActorActivitySource,
    /idleDurationMs:\s*idleCompletedAtMs\s*-\s*idleStartedAtMs/
  )
  assert.match(specSource, /visibleWorkerTargets/)
  const preparedTurnSource = specSource.slice(
    specSource.indexOf('const prepareAiTurn'),
    specSource.indexOf('const triggerPreparedAiTurn')
  )

  assert.match(
    preparedTurnSource,
    /\.fill\(prompt\)[\s\S]*click\(\{\s*trial:\s*true\s*\}\)[\s\S]*boundingBox\(\)[\s\S]*data-endpoint-prepared-ai-submit/
  )
  const triggerPreparedTurnSource = specSource.slice(
    specSource.indexOf('const triggerPreparedAiTurn'),
    specSource.indexOf('const assertPreparedAiTurnSettled')
  )

  assert.match(triggerPreparedTurnSource, /page\.mouse\.click/)
  assert.match(specSource, /turnAccepted/)
  assert.match(specSource, /readLatestTurnSettlement/)
  assert.match(specSource, /readLatestFactoryTransactionStatus/)
  assert.match(
    specSource,
    /AI turn settled before[\s\S]*snapshot\.turnSettlement/
  )
  assert.match(
    specSource,
    /Prepared request click did not reach the armed Send control/
  )
  assert.match(specSource, /Agent did not accept the dispatched request/)
  assert.match(specSource, /readCanonicalElementCount/)
  assert.match(specSource, /readCounterTotal/)
  assert.match(specSource, /readFactoryPublicationCount/)
  assert.match(specSource, /profile:read-actor-sample/)
  assert.match(specSource, /readViewportPosition/)
  assert.match(specSource, /readZoom/)
  const coreDebugHandle = ['__', 'Core', '__'].join('')

  assert.equal(specSource.includes(coreDebugHandle), false)
  assert.match(specSource, /RuntimeDiagnosticEvents\.REQUEST/)
  assert.match(
    specSource,
    /RuntimeDiagnosticEvents\.LOCAL_INTERACTION_PROBE_REQUEST/
  )
  assert.match(specSource, /samples[/\\]crdt-7076[/\\]reference-image\.png/)
  assert.match(specSource, /totalCount:\s*7076/)
  assert.match(specSource, /vectorCount:\s*7075/)
  assert.match(specSource, /groupCount:\s*1/)
  assert.match(specSource, /115_000/)
  assert.match(specSource, /test\.skip\(\s*!endpointGuardEnabled/)
  assert.doesNotMatch(specSource, /renderLayer|getAllElements\(\)\.size/)
  assert.match(specSource, /hierarchySha256/)
  assert.match(specSource, /hierarchyOrderMatches/)
  assert.match(specSource, /equivalenceProofMs/)
  assert.match(
    specSource,
    /actorASample\.localSent\s*===\s*actorBSample\.remoteProcessed/
  )
})

test('high-detail creation preserves interaction probes and measured phase boundaries', () => {
  assert.doesNotMatch(highDetailSource, /readCanonicalSummary\(actorB\)/)
  assert.match(highDetailSource, /receiverConvergenceSummary/)
  assert.match(
    highDetailSource,
    /let totalCreationPreparationMs = 0[\s\S]*totalCreationPreparationMs \+= Date\.now\(\) - preparationStartedAtMs[\s\S]*const totalCreationFlowMs = totalCreationPreparationMs \+ convergedMs/
  )
  assert.doesNotMatch(
    highDetailSource,
    /Date\.now\(\) - totalCreationFlowStartedAtMs/
  )
  const actorADeadlineIndex = highDetailSource.indexOf(
    'expect(actorACompleteMs).toBeLessThanOrEqual('
  )
  const actorBWaitIndex = highDetailSource.indexOf(
    'heartbeat.waitForBothComplete('
  )
  const actorBDeadlineIndex = highDetailSource.indexOf(
    'expect(convergedMs).toBeLessThanOrEqual('
  )
  const totalDeadlineIndex = highDetailSource.indexOf(
    'expect(totalCreationFlowMs).toBeLessThanOrEqual('
  )

  assert.ok(
    actorADeadlineIndex >= 0 &&
      actorADeadlineIndex < actorBWaitIndex &&
      actorBWaitIndex < actorBDeadlineIndex &&
      actorBDeadlineIndex < totalDeadlineIndex,
    'endpoint creation deadlines must fail fast in Actor A, Actor B, total order'
  )
  assert.match(highDetailSource, /sourceBounds/)
  assert.match(highDetailSource, /documentEventAttempts/)
  assert.match(highDetailSource, /documentEventDeliveries/)
  assert.doesNotMatch(
    highDetailSource,
    /documentEventPreventions|blockedActionAttempts/
  )
  const interactionAttemptObserverSource = specSource.slice(
    specSource.indexOf('const recordAttempt ='),
    specSource.indexOf('const rectangleControl')
  )

  assert.match(
    interactionAttemptObserverSource,
    /documentEventAttempts\[action\] \+= 1/
  )
  assert.doesNotMatch(interactionAttemptObserverSource, /defaultPrevented/)
  assert.match(highDetailSource, /duringCreation/)
  assert.match(
    highDetailSource,
    /keyboard: toolSwitchEvidence\(keyboardActiveState\)/
  )
  assert.match(
    highDetailSource,
    /pointer: toolSwitchEvidence\(pointerActiveState\)/
  )
  assert.match(highDetailSource, /ordinaryKeyboardToolSwitchAccepted/)
  assert.match(highDetailSource, /focusLocalInteractionKeyboardTarget/)
  assert.match(highDetailSource, /loadingConnected\)\.toBe\(true\)/)
  assert.match(highDetailSource, /canonicalElements\)\.toBeLessThan\(7076\)/)
  assert.match(specSource, /stableLoadingFrameCount/)
  assert.match(
    specSource,
    /loadingFrameVisibleCount:\s*request<number>\(\s*['"]profile:readCounterTotal['"],\s*\[\s*['"]ai-drawing:loading-frame-visible['"]\s*\]\s*\)/
  )
  assert.match(
    specSource,
    /canonicalWorkUnitCount:\s*request<number>\(\s*['"]profile:readPhaseCount['"],\s*\[\s*['"]ai-app:create-composition-batch['"]\s*\]\s*\)/
  )
  const localInteractionProbeSource = specSource.slice(
    specSource.indexOf('const installLocalInteractionProbe'),
    specSource.indexOf('const waitForLocalInteractionProbe')
  )

  assert.match(localInteractionProbeSource, /MutationObserver/)
  assert.match(localInteractionProbeSource, /waitForBoundedProbeFrames/)
  assert.match(
    localInteractionProbeSource,
    /case ['"]first-visible['"]:[\s\S]*canonicalElements\s*>\s*0[\s\S]*loadingConnected/
  )
  assert.doesNotMatch(
    localInteractionProbeSource,
    /requestAnimationFrame\(inspect\)/
  )
  assert.match(specSource, /const ENDPOINT_HEARTBEAT_INTERVAL_MS = 5_000/)
  const heartbeatControllerSource = specSource.slice(
    specSource.indexOf('const createHeartbeatController ='),
    specSource.indexOf('const installLocalInteractionProbe =')
  )

  assert.equal(
    heartbeatControllerSource.match(/delay\(ENDPOINT_HEARTBEAT_INTERVAL_MS\)/g)
      ?.length,
    2
  )
  assert.doesNotMatch(heartbeatControllerSource, /delay\(1_000\)/)
  assert.match(heartbeatControllerSource, /unchangedActorBProgressSamples/)
  assert.match(
    heartbeatControllerSource,
    /unchangedActorBProgressSamples\s*>=\s*2/
  )
  assert.equal(
    heartbeatControllerSource.match(
      /readFinalDiagnostics\(\s*actorA,\s*expectedFixture\.vectorCount/g
    )?.length,
    1
  )
  assert.equal(
    heartbeatControllerSource.match(/readFinalDiagnostics\(\s*actorB/g)?.length,
    1
  )
  assert.match(
    heartbeatControllerSource,
    /ownerEvidence:\s*stalledOwnerEvidence/
  )
  assert.match(specSource, /turnOutcome/)
  assert.match(specSource, /AI turn settled before/)
  assert.match(
    highDetailSource,
    /pointerActiveState\.turnAccepted\)\.toBe\(true\)[\s\S]*pointerActiveState\.turnOutcome\)\.toBeNull\(/
  )
  assert.match(
    highDetailSource,
    /pointerActiveState\.documentEventDeliveries[\s\S]*rectangleShortcut:\s*1[\s\S]*keyboardReleasedState\.documentEventDeliveries\.rectangleShortcut[\s\S]*toBe\(2\)/
  )
  assert.match(highDetailSource, /readLocalInteractionProbe/)
  assert.match(highDetailSource, /settleFailureEvidenceWithin/)
  const highDetailFailureSource = highDetailSource.slice(
    highDetailSource.indexOf('} catch (error) {')
  )

  assert.equal(
    highDetailFailureSource.match(/readFinalDiagnostics\(\s*actorA/g)?.length,
    1
  )
  assert.equal(
    highDetailFailureSource.match(/readFinalDiagnostics\(\s*actorB/g)?.length,
    1
  )
  assert.match(highDetailFailureSource, /ownerEvidence:\s*failureOwnerEvidence/)
  assert.doesNotMatch(specSource, /readConversationSnapshot/)
  assert.match(
    highDetailSource,
    /const browserErrors[\s\S]*getCapturedBrowserErrors\(actorA\)[\s\S]*getCapturedBrowserErrors\(actorB\)/
  )
  assert.match(highDetailSource, /\.slice\(-4\)/)
  assert.match(highDetailSource, /drawingProgress\.milestones/)
  assert.match(
    highDetailSource,
    /drawingProgress\.cooperativeYieldCount\)\.toBeGreaterThan\(0\)/
  )
  assert.doesNotMatch(
    highDetailSource,
    /drawingProgress\.cooperativeYieldCount\)\.toBe\(\s*completed\.publications\.actorALocalSent/
  )
  assert.doesNotMatch(
    highDetailSource,
    /drawingProgress\.cooperativeYieldCount\)\.toBe\(\s*drawingProgress\.visibleElementSampleCount/
  )
  assert.match(
    highDetailSource,
    /drawingProgress\.canonicalWorkUnitCount\)\.toBeGreaterThan\(0\)/
  )
  assert.doesNotMatch(
    highDetailSource,
    /drawingProgress\.canonicalWorkUnitCount\)\.toBe\(\s*drawingProgress\.visibleElementSampleCount/
  )
  assert.doesNotMatch(
    highDetailSource,
    /drawingProgress\.canonicalWorkUnitCount\)\.toBe\(\s*completed\.publications\.actorALocalSent/
  )
  assert.match(
    highDetailSource,
    /peerConvergenceHeartbeat\s*=\s*await heartbeat\.assertGuarded\(\s*heartbeat\.sample\(\)/
  )
  assert.match(
    highDetailSource,
    /assertGuarded\(\s*postHeartbeat\('progress', peerConvergenceHeartbeat\)/
  )
  const creationPhaseIndex = highDetailSource.indexOf(
    "heartbeat.startPhase('creation')"
  )
  const guardedCreationHeartbeatIndex = highDetailSource.indexOf(
    "createConnectivityHeartbeat('actors-ready', 'endpoint', 'creation')"
  )
  const creationStartedAtIndex = highDetailSource.indexOf(
    'const creationStartedAtMs = Date.now()'
  )
  const creationMarkIndex = highDetailSource.indexOf(
    'heartbeat.markCreationStarted(creationStartedAtMs)'
  )

  assert.ok(creationPhaseIndex >= 0)
  assert.ok(guardedCreationHeartbeatIndex > creationPhaseIndex)
  assert.ok(creationStartedAtIndex > guardedCreationHeartbeatIndex)
  assert.ok(creationMarkIndex > creationStartedAtIndex)
  assert.ok(
    highDetailSource.indexOf('triggerPreparedAiTurn(preparedTurn)') >
      creationMarkIndex
  )
  const requestReadyToDispatchSource = highDetailSource.slice(
    highDetailSource.indexOf(
      "waitForGuardReady(createConnectivityHeartbeat('request-ready'))"
    ),
    highDetailSource.indexOf('triggerPreparedAiTurn(preparedTurn)')
  )

  assert.doesNotMatch(requestReadyToDispatchSource, /heartbeat\.sample\(\)/)
  assert.equal(
    requestReadyToDispatchSource.match(
      /createConnectivityHeartbeat\('actors-ready', 'endpoint', 'creation'\)/g
    )?.length,
    1
  )
  const firstVisibleHandoffIndex = highDetailSource.indexOf(
    "waitForLocalInteractionProbe(actorA, 'first-visible'"
  )
  const firstMouseMoveIndex = highDetailSource.indexOf('actorA.mouse.move(')
  const quarterProgressIndex = highDetailSource.indexOf(
    'waitForLocalCanonicalProgress(\n        actorA,\n        Math.ceil(expectedFixture.vectorCount * 0.25)'
  )
  const halfProgressIndex = highDetailSource.indexOf(
    'waitForLocalCanonicalProgress(\n        actorA,\n        Math.ceil(expectedFixture.vectorCount * 0.5)'
  )
  const threeQuarterProgressIndex = highDetailSource.indexOf(
    'waitForLocalCanonicalProgress(\n        actorA,\n        Math.ceil(expectedFixture.vectorCount * 0.75)'
  )
  const zoomInputIndex = highDetailSource.indexOf(
    "actorA.keyboard.down('Meta')"
  )
  const rectangleShortcutIndex = highDetailSource.indexOf(
    "actorA.keyboard.press('r')"
  )
  const pointerActivationIndex = highDetailSource.indexOf(
    'const pointerActiveState ='
  )

  assert.ok(firstVisibleHandoffIndex > creationMarkIndex)
  assert.ok(firstMouseMoveIndex > firstVisibleHandoffIndex)
  assert.ok(quarterProgressIndex > firstMouseMoveIndex)
  assert.ok(zoomInputIndex > quarterProgressIndex)
  assert.ok(halfProgressIndex > zoomInputIndex)
  assert.ok(rectangleShortcutIndex > halfProgressIndex)
  assert.ok(threeQuarterProgressIndex > rectangleShortcutIndex)
  assert.ok(pointerActivationIndex > threeQuarterProgressIndex)
  assert.match(
    highDetailSource,
    /firstVisibleState\.canonicalElements\)\.toBeGreaterThan\(0\)[\s\S]*firstVisibleState\.canonicalElements\)\.toBeLessThan\(7076\)[\s\S]*firstVisibleState\.loadingConnected\)\.toBe\(true\)/
  )
  assert.ok(
    highDetailSource.indexOf(
      "waitForLocalInteractionProbe(actorA, 'loading-at-zero')"
    ) < highDetailSource.indexOf('triggerPreparedAiTurn(preparedTurn)'),
    'the loading-at-zero observer must be armed before the prepared request is dispatched'
  )
})
