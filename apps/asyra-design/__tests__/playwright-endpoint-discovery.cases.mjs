import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import process from 'node:process'
import {
  appDirectory,
  listTests,
  endpointPerformanceEnvironment
} from './playwright-discovery.mjs'
import {
  configSource,
  specSource,
  actionBatchInterceptorSource
} from './playwright-endpoint-sources.mjs'

test('endpoint performance discovery is isolated, guarded, and resource-bounded', () => {
  const connectivityCpuSampleSource = specSource.slice(
    specSource.indexOf('const waitForConnectivityCpuSample'),
    specSource.indexOf('const createConnectivityHeartbeat')
  )
  const unguarded = spawnSync(
    'yarn',
    [
      'playwright',
      'test',
      '--list',
      '--config',
      'playwright.endpoint-performance.config.ts'
    ],
    {
      cwd: appDirectory,
      encoding: 'utf8',
      env: {
        ...process.env,
        ENDPOINT_GUARD_TOKEN: '',
        ENDPOINT_GUARD_URL: '',
        ENDPOINT_OWNER: ''
      }
    }
  )
  const invalidResponseAttestation = spawnSync(
    'yarn',
    [
      'playwright',
      'test',
      '--list',
      '--config',
      'playwright.endpoint-performance.config.ts'
    ],
    {
      cwd: appDirectory,
      encoding: 'utf8',
      env: {
        ...process.env,
        ...endpointPerformanceEnvironment,
        ENDPOINT_RESPONSE_ARTIFACT_ATTESTED: 'not-a-digest'
      }
    }
  )
  const guarded = listTests(
    'playwright.endpoint-performance.config.ts',
    endpointPerformanceEnvironment
  )
  const longPreviewOutDir =
    `/project/${'generated-consumer-segment-'.repeat(8)}` +
    'tmp/endpoint-preview/current'
  const guardedWithLongArtifactPaths = listTests(
    'playwright.endpoint-performance.config.ts',
    {
      ...endpointPerformanceEnvironment,
      ENDPOINT_PREVIEW_OUT_DIR: longPreviewOutDir,
      ENDPOINT_RESPONSE_MANIFEST_PATH: `${longPreviewOutDir}/__endpoint-test__/server-responses/manifest.json`
    }
  )

  assert.notEqual(unguarded.status, 0)
  assert.match(
    `${unguarded.stdout}\n${unguarded.stderr}`,
    /endpoint performance resource guard/i
  )
  assert.notEqual(invalidResponseAttestation.status, 0)
  assert.match(
    `${invalidResponseAttestation.stdout}\n${invalidResponseAttestation.stderr}`,
    /response artifact attestation must be one SHA-256 digest/i
  )
  assert.match(guarded, /crdt-endpoint-performance\.spec\.ts/)
  assert.match(
    guardedWithLongArtifactPaths,
    /crdt-endpoint-performance\.spec\.ts/
  )
  assert.doesNotMatch(
    actionBatchInterceptorSource,
    /MAXIMUM_COMPRESSED_RESPONSE_BYTES|maximumCompressedBytes/,
    'the attested response must not gain an arbitrary payload ceiling'
  )
  assert.match(guarded, /empty-document two-Actor endpoint connectivity/)
  assert.match(guarded, /single-Actor local attribution/)
  assert.match(guarded, /two-Actor operation and idle attribution/)
  assert.match(guarded, /creation-only high-detail endpoint proof/)
  assert.match(guarded, /Total: 4 tests in 1 file/)

  assert.match(
    configSource,
    /testMatch:\s*['"]crdt-endpoint-performance\.spec\.ts['"]/
  )
  assert.match(configSource, /fullyParallel:\s*false/)
  assert.match(configSource, /repeatEach:\s*1/)
  assert.match(configSource, /retries:\s*0/)
  assert.match(configSource, /workers:\s*1/)
  assert.match(configSource, /timeout:\s*120_000/)
  assert.match(configSource, /reporter:\s*['"]line['"]/)
  assert.match(configSource, /trace:\s*['"]off['"]/)
  assert.match(configSource, /screenshot:\s*['"]off['"]/)
  assert.match(configSource, /video:\s*['"]off['"]/)
  assert.match(configSource, /headless:\s*true/)
  assert.doesNotMatch(
    configSource,
    /renderer-process-limit|single-process|disable-gpu|disable-software-rasterizer|max-old-space|memory-pressure|num-raster-threads/
  )
  assert.match(configSource, /reuseExistingServer:\s*false/g)
  assert.match(
    configSource,
    /trackedServerCommand\(\s*['"]websocket-server['"]/
  )
  assert.match(
    configSource,
    /trackedServerCommand\(\s*['"]document-backend['"]/
  )
  assert.match(configSource, /yarn document:backend:start/)
  assert.match(configSource, /DOCUMENT_PERSISTENCE_BACKEND_URL/)
  assert.match(configSource, /E2E_DOCUMENT_BACKEND_URL/)
  const websocketServerSource = configSource.slice(
    configSource.indexOf("trackedServerCommand(\n      'websocket-server'"),
    configSource.indexOf("trackedServerCommand(\n      'app-server'")
  )
  const appServerSource = configSource.slice(
    configSource.indexOf("trackedServerCommand(\n      'app-server'")
  )

  assert.match(websocketServerSource, /stdout:\s*['"]pipe['"]/)
  assert.doesNotMatch(appServerSource, /stdout:\s*['"]pipe['"]/)
  assert.doesNotMatch(configSource, /endpointLocalOnly|ENDPOINT_LOCAL_ONLY/)
  assert.match(configSource, /yarn collaboration:server:start/)
  assert.match(configSource, /APP_URL:\s*appURL/)
  assert.doesNotMatch(
    configSource,
    /yarn collaboration:server(?!:start)|yarn react:build/
  )
  assert.match(configSource, /trackedServerCommand\(\s*['"]app-server['"]/)
  assert.match(configSource, /yarn preview/)
  assert.match(
    configSource,
    /--outDir \$\{JSON\.stringify\(responsePreviewOutDir\)\}/
  )
  assert.match(configSource, /ENDPOINT_PREVIEW_OUT_DIR/)
  assert.match(configSource, /ENDPOINT_RESPONSE_MANIFEST_PATH/)
  assert.match(configSource, /ENDPOINT_RESPONSE_ARTIFACT_ATTESTED/)
  assert.match(configSource, /ENDPOINT_ARTIFACT_ATTESTED/)
  assert.match(configSource, /launchOptions/)
  assert.match(configSource, /client-a-browser/)
  assert.doesNotMatch(configSource, /client-b-browser/)
  assert.match(
    configSource,
    /endpointBrowserChannel[\s\S]{0,200}['"]27471-maximum['"][\s\S]{0,200}['"]chrome['"]/
  )
  assert.match(
    configSource,
    /TRACKED_EXECUTABLE:\s*resolveEndpointBrowserExecutablePath\(/
  )

  assert.match(specSource, /ENDPOINT_GUARD_URL/)
  assert.match(specSource, /ENDPOINT_GUARD_TOKEN/)
  assert.match(specSource, /ENDPOINT_OWNER/)
  assert.match(specSource, /ENDPOINT_ATTRIBUTION_CASE/)
  assert.match(specSource, /TRACKED_ROLE:\s*['"]client-b-browser/)
  assert.match(specSource, /\/resource-status/)
  assert.match(specSource, /previousSettledSampleAtMs/)
  assert.doesNotMatch(connectivityCpuSampleSource, /await delay\(750\)/)
  assert.match(
    specSource,
    /chromium\.launch\([\s\S]{0,500}executablePath:\s*guardLauncherPath/
  )
  assert.match(
    specSource,
    /chromium\.launch\(\{[\s\S]{0,500}headless:\s*true[\s\S]{0,500}executablePath:\s*guardLauncherPath/
  )
  assert.match(
    specSource,
    /chromium\.launch\(\{[\s\S]{0,700}channel:\s*['"]chrome['"][\s\S]{0,700}TRACKED_EXECUTABLE:\s*resolveEndpointBrowserExecutablePath\(/
  )
  assert.match(specSource, /postPhaseBoundary/)
  assert.match(specSource, /proofKind:\s*['"]local-attribution['"]/)
  assert.match(specSource, /actorB:\s*null/)
  assert.match(specSource, /phaseTimeline/)
  assert.match(specSource, /actionBatchInterceptor/)
  assert.ok(
    specSource.indexOf('installPreparedActionBatchInterceptor') <
      specSource.indexOf("'profile:reset'")
  )
  assert.match(
    specSource,
    /case 'loading-at-zero':[\s\S]{0,300}stableLoadingFrames >= 1/,
    'loading-at-zero must accept the one paint opportunity guaranteed by the product contract'
  )
  assert.match(
    specSource,
    /case 'first-visible':[\s\S]{0,300}stableLoadingFrames >= 2/,
    'first-visible progressive evidence remains stable across two frames'
  )
  assert.match(
    specSource,
    /cooperativeYieldCount\)\.toBeGreaterThan\(0\)/,
    'cooperative yields prove responsiveness independently of publication batching'
  )
  assert.doesNotMatch(
    specSource,
    /cooperativeYieldCount\)\.toBe\(\s*completed\.publications\.actorALocalSent/,
    'cooperative slices and transport publications are different owner units'
  )
  assert.match(specSource, /drawingProgress/)
  assert.doesNotMatch(specSource, /counterTimeline/)
  assert.match(specSource, /postHeartbeat\(['"]ready['"]/)
  assert.match(specSource, /postHeartbeat\(['"]progress['"]/)
  assert.match(specSource, /postHeartbeat\(['"]complete['"]/)
  assert.match(specSource, /postHeartbeat\(['"]failed['"]/)
  assert.match(specSource, /const ACTOR_A_CREATION_TIMEOUT_MS = 15_000/)
  assert.match(specSource, /const ACTOR_B_CREATION_TIMEOUT_MS = 30_000/)
  assert.match(specSource, /const TOTAL_CREATION_FLOW_TIMEOUT_MS = 45_000/)
  assert.doesNotMatch(specSource, /const CRDT_FLOW_TIMEOUT_MS/)
  assert.doesNotMatch(specSource, /waitFor(?:ActorA|Both)?Complete\(120_000\)/)
  assert.match(
    specSource,
    /waitForActorAComplete\(\s*remainingActorACreationTimeoutMs\(creationStartedAtMs\)\s*\)/
  )
  assert.match(
    specSource,
    /waitForBothComplete\(\s*remainingActorBCreationTimeoutMs\(creationStartedAtMs\)\s*\)/
  )
  assert.match(
    specSource,
    /totalCreationFlowMs\)\.toBeLessThanOrEqual\(\s*TOTAL_CREATION_FLOW_TIMEOUT_MS\s*\)/
  )
  assert.match(specSource, /canonicalWorkUnitCount\)\.toBeGreaterThan\(0\)/)
  assert.doesNotMatch(
    specSource,
    /canonicalWorkUnitCount\)\.toBe\(\s*drawingProgress\.visibleElementSampleCount/
  )
  assert.match(specSource, /accepted/)
  assert.match(specSource, /aiPerformance=profile/)
  assert.doesNotMatch(specSource, /aiDelivery|aiPerformanceContents/)
})
