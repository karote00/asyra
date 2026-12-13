import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { URL } from 'node:url'

test('the AI CRDT recording owns dedicated fresh app and collaboration servers', async () => {
  const [configSource, manifestSource, recordingSource] = await Promise.all([
    readFile(
      new URL('../playwright.collaboration.config.ts', import.meta.url),
      'utf8'
    ),
    readFile(new URL('../package.json', import.meta.url), 'utf8'),
    readFile(
      new URL('../e2e/collaboration-ai-agent-video.spec.ts', import.meta.url),
      'utf8'
    )
  ])
  const manifest = JSON.parse(manifestSource)
  const command = manifest.scripts['test:e2e:ai-crdt-video']

  assert.match(configSource, /E2E_OWN_SERVERS/)
  const { default: config } =
    await import('../playwright.collaboration.config.ts')

  assert.equal(config.timeout, 0)
  assert.equal(config.webServer.length, 3)
  for (const server of config.webServer) {
    assert.equal(server.timeout, 120_000)
  }

  assert.match(configSource, /reuseExistingServer:\s*!ownsTestServers/g)
  assert.match(command, /E2E_OWN_SERVERS=1/)
  assert.match(command, /APP_URL=http:\/\/127\.0\.0\.1:3011/)
  assert.match(command, /COLLABORATION_WS_PORT=4111/)
  assert.match(
    command,
    /VITE_COLLABORATION_WS_URL=ws:\/\/127\.0\.0\.1:4111\/collaboration/
  )

  const recordingCase = recordingSource.slice(
    recordingSource.indexOf(
      "test('records two live CRDT clients while Agent creates"
    )
  )

  assert.match(
    recordingSource,
    /chromium\.launchPersistentContext\([\s\S]*--window-position=\$\{left\},\$\{top\}[\s\S]*--window-size=\$\{width\},\$\{height\}/
  )
  assert.match(
    recordingSource,
    /deviceScaleFactor:\s*undefined,[\s\S]*viewport:\s*null/
  )
  assert.match(
    recordingCase,
    /launchIndependentActor\([\s\S]*actor-a-profile[\s\S]*launchIndependentActor\([\s\S]*actor-b-profile/
  )
  assert.match(
    recordingSource,
    /spawn\('\/usr\/sbin\/screencapture',[\s\S]*-R\$\{left\},\$\{top\},\$\{width\},\$\{height\}/
  )
  assert.match(recordingSource, /captureProcess\.kill\('SIGINT'\)/)
  assert.doesNotMatch(recordingSource, /captureProcess\.stdin\.(?:write|end)/)
  assert.match(
    recordingSource,
    /'\/usr\/bin\/avconvert'[\s\S]*PresetHighestQuality/
  )
  assert.match(
    recordingCase,
    /prepareCompleteCatViewport\(actorA\)[\s\S]*prepareCompleteCatViewport\(actorB\)[\s\S]*startNativeScreenRecording\([\s\S]*await openAgent\(actorA\)[\s\S]*submitTurn\(\s*actorA,\s*exactCatOnlyPrompt,\s*1\s*\)/
  )
  assert.match(
    recordingCase,
    /await actorA\.bringToFront\(\)[\s\S]*await actorB\.bringToFront\(\)[\s\S]*startNativeScreenRecording\(/
  )
  assert.match(recordingSource, /const recordingOperationDeadlineMs = 300_000/)
  assert.match(
    recordingSource,
    /const HIGH_DETAIL_ACTOR_A_CREATION_TIMEOUT_MS = 15_000/
  )
  assert.match(
    recordingSource,
    /const HIGH_DETAIL_ACTOR_B_CREATION_TIMEOUT_MS = 30_000/
  )
  assert.match(
    recordingSource,
    /const HIGH_DETAIL_TOTAL_CREATION_TIMEOUT_MS = 45_000/
  )
  assert.match(recordingSource, /const HIGH_DETAIL_HISTORY_TIMEOUT_MS = 30_000/)
  assert.doesNotMatch(
    recordingSource,
    /waitForConnectedCounts\((?:7076|0), (?:7076|0), 120_000\)/
  )
  const highDetailHistoryCase = recordingSource.slice(
    recordingSource.indexOf(
      "test('keeps two connected Actors converged through one complete high-detail cat Undo and Redo'"
    )
  )

  assert.match(
    recordingSource,
    /creationActorADurationMs\)\.toBeLessThanOrEqual\(\s*HIGH_DETAIL_ACTOR_A_CREATION_TIMEOUT_MS\s*\)/
  )
  assert.match(
    highDetailHistoryCase,
    /timeout:\s*Math\.max\(\s*1,\s*creationStartedAt\s*\+\s*HIGH_DETAIL_ACTOR_A_CREATION_TIMEOUT_MS\s*-\s*Date\.now\(\)\s*\)/
  )
  assert.match(
    recordingSource,
    /creationConvergenceMs\)\.toBeLessThanOrEqual\(\s*HIGH_DETAIL_ACTOR_B_CREATION_TIMEOUT_MS\s*\)/
  )
  assert.match(
    recordingSource,
    /creationTotalDurationMs\)\.toBeLessThanOrEqual\(\s*HIGH_DETAIL_TOTAL_CREATION_TIMEOUT_MS\s*\)/
  )
  assert.match(
    recordingSource,
    /undoConvergenceMs\)\.toBeLessThanOrEqual\(\s*HIGH_DETAIL_HISTORY_TIMEOUT_MS\s*\)[\s\S]*redoConvergenceMs\)\.toBeLessThanOrEqual\(\s*HIGH_DETAIL_HISTORY_TIMEOUT_MS\s*\)/
  )
  assert.match(
    highDetailHistoryCase,
    /undoStartedAt\s*\+\s*HIGH_DETAIL_HISTORY_TIMEOUT_MS\s*-\s*Date\.now\(\)[\s\S]*redoStartedAt\s*\+\s*HIGH_DETAIL_HISTORY_TIMEOUT_MS\s*-\s*Date\.now\(\)/
  )
  assert.match(
    highDetailHistoryCase,
    /await openAgent\(actorA\)\s*const creationTotalStartedAt = Date\.now\(\)\s*await dropReferenceImage\(actorA\)[\s\S]{0,800}submitTurn\(\s*actorA,\s*exactCatOnlyPrompt,\s*1,\s*\(\) => \{\s*creationStartedAt = Date\.now\(\)/
  )
  assert.doesNotMatch(
    highDetailHistoryCase,
    /getCanonicalAiDrawingSnapshot\(actorB\)/
  )
  const historyActorADeadlineIndex = highDetailHistoryCase.indexOf(
    'expect(evidence.creationActorADurationMs).toBeLessThanOrEqual('
  )
  const historyActorBWaitIndex = highDetailHistoryCase.indexOf(
    'await waitForConnectedCounts('
  )
  const historyActorBDeadlineIndex = highDetailHistoryCase.indexOf(
    'expect(evidence.creationConvergenceMs).toBeLessThanOrEqual('
  )
  const historyTotalDeadlineIndex = highDetailHistoryCase.indexOf(
    'expect(evidence.creationTotalDurationMs).toBeLessThanOrEqual('
  )
  const historyUndoStartIndex = highDetailHistoryCase.indexOf(
    'const undoStartedAt'
  )
  const historyUndoDeadlineIndex = highDetailHistoryCase.indexOf(
    'expect(evidence.undoConvergenceMs).toBeLessThanOrEqual('
  )
  const historyRedoStartIndex = highDetailHistoryCase.indexOf(
    'const redoStartedAt'
  )
  const historyRedoDeadlineIndex = highDetailHistoryCase.indexOf(
    'expect(evidence.redoConvergenceMs).toBeLessThanOrEqual('
  )

  assert.ok(
    historyActorADeadlineIndex >= 0 &&
      historyActorADeadlineIndex < historyActorBWaitIndex &&
      historyActorBWaitIndex < historyActorBDeadlineIndex &&
      historyActorBDeadlineIndex < historyTotalDeadlineIndex &&
      historyTotalDeadlineIndex < historyUndoStartIndex &&
      historyUndoStartIndex < historyUndoDeadlineIndex &&
      historyUndoDeadlineIndex < historyRedoStartIndex &&
      historyRedoStartIndex < historyRedoDeadlineIndex,
    'high-detail creation, Undo, and Redo gates must fail fast in owner order'
  )
  assert.match(
    recordingCase,
    /recordingOperationDeadlineMs - \(Date\.now\(\) - operationStartedAt\)[\s\S]*expectPeerSnapshot\(\s*actorA,\s*actorB,\s*remainingConvergenceMs\s*\)/
  )
  assert.ok(
    recordingCase.indexOf('prepareCompleteCatViewport(actorB)') <
      recordingCase.indexOf('startNativeScreenRecording('),
    'recording must begin only after both live clients are framed'
  )
  assert.ok(
    recordingCase.indexOf('startNativeScreenRecording(') <
      recordingCase.indexOf('await openAgent(actorA)'),
    'recording must still include the complete Agent interaction'
  )
  assert.match(
    recordingCase,
    /reportRecordingStage\('actor-b-rendered'\)[\s\S]*actorB\.waitForTimeout\(1000\)[\s\S]*nativeRecording\.stop\(\)/
  )
  assert.match(recordingCase, /ai-cat-crdt-progressive-side-by-side\.mp4/)
  assert.match(recordingCase, /contentType:\s*'video\/mp4'/)
  assert.doesNotMatch(
    recordingSource,
    /createSideBySideRecorder|recordVideo:|type:\s*'jpeg'|left\.toString\('base64'\)|right\.toString\('base64'\)/
  )
  assert.doesNotMatch(recordingCase, /beforeSendDelayMs/)
  assert.doesNotMatch(
    recordingCase,
    /make the whiskers blue|make the pupils red|observeProgressiveCreation/
  )
  assert.doesNotMatch(
    `${configSource}\n${recordingSource}`,
    /RUN_FORMAL_REPEATED_PERFORMANCE|recordRepeatedPerformanceSample|resolvePerformanceGateRun/,
    'the one-shot high-detail and recording routes must not add warm-up or repeat modes'
  )
})
