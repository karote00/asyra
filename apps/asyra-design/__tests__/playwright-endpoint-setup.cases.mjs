import assert from 'node:assert/strict'
import test from 'node:test'
import {
  specSource,
  highDetailSource,
  guardSource,
  manifest
} from './playwright-endpoint-sources.mjs'

test('endpoint bootstrap orders actor setup and preserves guard cleanup and build inputs', () => {
  const stagedBootstrapSource = specSource.slice(
    specSource.indexOf('const prepareEndpointActorsSequentially = async ('),
    specSource.indexOf("test('empty-document two-Actor endpoint connectivity'")
  )
  const actorACreateIndex = stagedBootstrapSource.indexOf(
    'const actorA = await createActor'
  )
  const actorACollaborationReadyIndex = stagedBootstrapSource.indexOf(
    "'actor-a-collaboration-ready'"
  )
  const actorBCreateIndex = stagedBootstrapSource.indexOf(
    'const actorB = await createActor'
  )
  const actorBBrowserLaunchIndex = stagedBootstrapSource.indexOf(
    'actorBBrowser = await launchTrackedActorBBrowser()'
  )
  const preparedActorsIndex = highDetailSource.indexOf(
    'await prepareEndpointActorsSequentially'
  )
  const referenceReadyIndex = highDetailSource.indexOf(
    "waitForConnectivityCpuSample('reference-ready'"
  )
  const guardReadyIndex = highDetailSource.indexOf(
    "waitForGuardReady(createConnectivityHeartbeat('request-ready'))"
  )
  const highDetailCreationIndex = highDetailSource.indexOf(
    "heartbeat.startPhase('creation')"
  )
  const actorANavigationIndex = stagedBootstrapSource.indexOf(
    "'actor-a-navigation'"
  )
  const actorBNavigationIndex = stagedBootstrapSource.indexOf(
    "'actor-b-navigation'"
  )

  assert.ok(actorACreateIndex >= 0)
  assert.ok(actorBBrowserLaunchIndex > actorACollaborationReadyIndex)
  assert.ok(actorBCreateIndex > actorBBrowserLaunchIndex)
  assert.ok(actorBCreateIndex > actorACreateIndex)
  assert.match(
    stagedBootstrapSource,
    /const actorB = await createActor\(actorBBrowser,\s*baseURL\)/
  )
  assert.doesNotMatch(
    stagedBootstrapSource,
    /const actorB = await createActor\(browser,\s*baseURL\)/
  )
  assert.ok(actorANavigationIndex > actorACreateIndex)
  assert.ok(actorACollaborationReadyIndex > actorANavigationIndex)
  assert.ok(actorBNavigationIndex > actorACollaborationReadyIndex)
  assert.ok(preparedActorsIndex >= 0)
  assert.ok(referenceReadyIndex > preparedActorsIndex)
  assert.ok(guardReadyIndex > referenceReadyIndex)
  assert.ok(highDetailCreationIndex > preparedActorsIndex)
  assert.doesNotMatch(
    stagedBootstrapSource,
    /Promise\.all\(\[\s*actorA\.goto\([\s\S]*actorB\.goto\(/
  )
  const createActorSource = specSource.slice(
    specSource.indexOf('const createActor = async ('),
    specSource.indexOf('const prepareEndpointActorsSequentially = async (')
  )

  assert.match(
    createActorSource,
    /const context = await browser\.newContext[\s\S]*try\s*{[\s\S]*await context\.newPage\(\)[\s\S]*catch[\s\S]*await context\.close\(\)/
  )
  assert.match(guardSource, /child\.once\(['"]close['"]/)
  assert.doesNotMatch(guardSource, /child\.once\(['"]exit['"]/)
  assert.match(guardSource, /child-close-timeout/)
  assert.match(
    guardSource,
    /request\.url === PHASE_BOUNDARY_PATH[\s\S]{0,5000}recordResourceSampleFailure[\s\S]{0,1000}phase-boundary-sample-failed/
  )
  assert.match(
    specSource,
    /const RESOURCE_GUARD_PHASE_BOUNDARY_TIMEOUT_MS\s*=\s*7_000/
  )
  const phaseBoundarySource = specSource.slice(
    specSource.indexOf('const postPhaseBoundary'),
    specSource.indexOf('const waitForGuardReady')
  )

  assert.match(
    phaseBoundarySource,
    /AbortSignal\.timeout\(RESOURCE_GUARD_PHASE_BOUNDARY_TIMEOUT_MS\)/
  )
  assert.doesNotMatch(phaseBoundarySource, /CRDT_FLOW_TIMEOUT_MS/)
  const initialHeartbeatIndex = highDetailSource.indexOf(
    'const initialHeartbeat = await heartbeat.sample()'
  )

  assert.ok(initialHeartbeatIndex >= 0)
  assert.ok(initialHeartbeatIndex < guardReadyIndex)
  assert.match(specSource, /browserErrors/)
  assert.match(
    specSource,
    /waitForGuardReady\(\s*createConnectivityHeartbeat\(['"]browser-launched['"]\)/
  )
  assert.match(
    specSource,
    /browser-launched[\s\S]*single-a-ordinary-blank-idle[\s\S]*single-a-ordinary-navigation[\s\S]*single-a-ordinary-app-ready[\s\S]*single-a-ordinary-collaboration-ready[\s\S]*single-a-ordinary-idle[\s\S]*single-a-profiled-blank-idle[\s\S]*single-a-profiled-navigation[\s\S]*single-a-profiled-app-ready[\s\S]*single-a-profiled-collaboration-ready[\s\S]*single-a-profiled-idle[\s\S]*actor-a-blank-idle[\s\S]*actor-a-navigation[\s\S]*actor-a-app-ready[\s\S]*actor-a-collaboration-ready[\s\S]*actor-b-blank-idle[\s\S]*actor-b-navigation[\s\S]*actor-b-app-ready[\s\S]*actor-b-collaboration-ready[\s\S]*connected/
  )
  assert.match(specSource, /const waitForConnectivityCpuSample/)
  assert.doesNotMatch(specSource, /\bindexedDB\b|\bscreenshot\(|\bvideo\(/)
  assert.doesNotMatch(specSource, /\bundo\(|testInfo\.attach\(/)

  const actorSampleSource = specSource.slice(
    specSource.indexOf('const readActorSample'),
    specSource.indexOf('const delay')
  )

  assert.match(
    actorSampleSource,
    /requestRuntimeDiagnostic\(page,\s*['"]profile:read-actor-sample['"]\)/
  )
  assert.doesNotMatch(
    actorSampleSource,
    /getRuntimeEvidence|readCanonicalElements|snapshot\(|readCounterTotal/
  )
  assert.match(
    specSource,
    /requestSubmissionClickCount[\s\S]*data-endpoint-prepared-ai-submit/
  )
  assert.match(
    specSource,
    /nonSuccessfulTurnCount\s*>\s*0[\s\S]*settled without success/
  )
  assert.match(
    specSource,
    /actorASample\.failed\s*\+\s*actorBSample\.failed\s*>\s*0[\s\S]*Collaboration publication failed/
  )
  assert.match(
    specSource,
    /failureOwnerEvidence[\s\S]*readFinalDiagnostics\(actorA[\s\S]*readFinalDiagnostics\(actorB/
  )
  assert.match(
    specSource,
    /failureTimeEvidence\?:\s*LocalInteractionProbeSnapshot\s*\|\s*null/
  )
  assert.match(
    specSource,
    /error\?:\s*EndpointHeartbeatFailure[\s\S]*response\.json[\s\S]*!response\.ok\s*\|\|\s*result\.accepted\s*!==\s*true[\s\S]*result\.reason\s*\?\?\s*response\.status/
  )
  assert.match(
    specSource,
    /preparedSend\.addEventListener\([\s\S]*once:\s*true/
  )
  assert.doesNotMatch(
    specSource,
    /closest\(['"]\[data-endpoint-prepared-ai-submit/
  )
  assert.match(
    manifest.scripts['test:e2e:crdt-endpoint-performance'],
    /performance-resource-guard\.mjs/
  )
  assert.match(
    manifest.scripts['test:e2e:crdt-endpoint-performance'],
    /ENDPOINT_OWNER/
  )
  assert.match(
    manifest.scripts['prepare:e2e:endpoint-performance'],
    /react:build.*prepare-server-response-preview\.mjs/
  )
  assert.match(
    manifest.scripts['prepare:e2e:endpoint-performance'],
    /VITE_COLLABORATION_WS_URL=ws:\/\/127\.0\.0\.1:4121\/collaboration yarn react:build/
  )
  const endpointPreparation =
    manifest.scripts['prepare:e2e:endpoint-performance']
  const clientBuildIndex = endpointPreparation.indexOf('yarn react:build')
  const collaborationBuildIndex = endpointPreparation.indexOf(
    'yarn build:collaboration-server'
  )
  const documentBackendBuildIndex = endpointPreparation.indexOf(
    'yarn build:document-backend'
  )
  const responseOverlayIndex = endpointPreparation.indexOf(
    'node e2e/prepare-server-response-preview.mjs'
  )

  assert.ok(clientBuildIndex >= 0)
  assert.ok(
    collaborationBuildIndex > clientBuildIndex,
    'standalone client build must finish before its app-local server bundles'
  )
  assert.ok(documentBackendBuildIndex > collaborationBuildIndex)
  assert.ok(responseOverlayIndex > documentBackendBuildIndex)
  ;[
    ['test:e2e:ai-attribution:16', '16'],
    ['test:e2e:ai-attribution:16-reduced-motion', '16-reduced-motion'],
    ['test:e2e:ai-attribution:1280', '1280'],
    ['test:e2e:ai-attribution:maximum', '27471-maximum'],
    ['test:e2e:ai-crdt-activity:16', '16-two-actor-activity'],
    ['test:e2e:ai-crdt-attribution:1280', '1280-two-actor-attribution'],
    ['test:e2e:ai-crdt-attribution:320', '320-two-actor-attribution']
  ].forEach(([script, attributionCase]) => {
    assert.match(
      manifest.scripts[script],
      new RegExp(`ENDPOINT_ATTRIBUTION_CASE=${attributionCase}`)
    )
    assert.match(manifest.scripts[script], /performance-resource-guard\.mjs/)
  })
  assert.match(specSource, /MAXIMUM_DETAIL_TIMEOUT_MS\s*=\s*300_000/)
  assert.match(
    specSource,
    /endpointAttributionCase\s*===\s*['"]27471-maximum['"][\s\S]{0,80}requestedItems\s*=\s*27_471/
  )
  for (const task of ['test:local', 'test:ci', 'test:contracts']) {
    assert.doesNotMatch(
      manifest.scripts[task],
      /performance-resource-guard\.test\.mjs/,
      task + ' must leave the performance guard to browser discovery'
    )
  }
})
