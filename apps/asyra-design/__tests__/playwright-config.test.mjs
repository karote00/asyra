import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import process from 'node:process'
import test from 'node:test'
import { fileURLToPath, URL } from 'node:url'

import {
  appDirectory,
  listTests,
  endpointPerformanceEnvironment
} from './playwright-discovery.mjs'
import './playwright-recording.cases.mjs'
import './playwright-handoff.cases.mjs'
import './playwright-endpoint-discovery.cases.mjs'
import './playwright-endpoint-interactions.cases.mjs'
import './playwright-endpoint-setup.cases.mjs'

if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
  throw new Error('PRs cannot execute Playwright discovery')
}

test('ordinary and collaboration Playwright suites have separate discovery', () => {
  const ordinary = listTests('playwright.config.ts')
  const ordinaryWithEndpointGuard = listTests(
    'playwright.config.ts',
    endpointPerformanceEnvironment
  )
  const crdt7076 = listTests('playwright.config.ts', {
    E2E_CRDT_7076: 'true'
  })
  const collaboration = listTests('playwright.collaboration.config.ts', {
    RUN_HIGH_DETAIL_AI_CRDT: '0',
    RUN_HIGH_DETAIL_UNDO_REPRO: '0',
    RUN_AI_CRDT_VIDEO: '0'
  })
  const recording = listTests('playwright.collaboration.config.ts', {
    RUN_HIGH_DETAIL_AI_CRDT: '0',
    RUN_HIGH_DETAIL_UNDO_REPRO: '0',
    RUN_AI_CRDT_VIDEO: '1'
  })
  const statusToast = listTests('playwright.status-toast.config.ts')

  assert.doesNotMatch(ordinary, /collaboration\.spec\.ts/)
  assert.doesNotMatch(ordinary, /collaboration-ai-agent-video\.spec\.ts/)
  assert.doesNotMatch(ordinary, /crdt-7076-render\.spec\.ts/)
  assert.doesNotMatch(ordinary, /status-toast-visual\.spec\.ts/)
  assert.match(crdt7076, /crdt-7076-render\.spec\.ts/)
  assert.doesNotMatch(
    ordinaryWithEndpointGuard,
    /crdt-endpoint-performance\.spec\.ts/
  )
  assert.match(collaboration, /collaboration\.spec\.ts/)
  assert.doesNotMatch(collaboration, /collaboration-ai-agent-video\.spec\.ts/)
  assert.match(collaboration, /Total: [1-9]\d* tests? in 1 file\b/)
  assert.match(recording, /collaboration-ai-agent-video\.spec\.ts/)
  assert.match(recording, /Total: [1-9]\d* tests? in 2 files/)
  assert.match(statusToast, /status-toast-visual\.spec\.ts/)
})

test('Playwright suites use the installed Google Chrome', async () => {
  const [ordinarySource, ...functionalSources] = await Promise.all(
    [
      '../playwright.config.ts',
      '../playwright.collaboration.config.ts',
      '../playwright.status-toast.config.ts'
    ].map((configPath) =>
      readFile(new URL(configPath, import.meta.url), 'utf8')
    )
  )

  assert.doesNotMatch(ordinarySource, /E2E_RENDER_PERFORMANCE_BROWSER/)
  assert.match(ordinarySource, /channel:\s*'chrome'/)
  functionalSources.forEach((configSource) => {
    assert.match(
      configSource,
      /use:\s*\{\s*\.\.\.devices\['Desktop Chrome'\],\s*channel:\s*'chrome'\s*\}/
    )
  })
})

test('test-owned servers disable browser launch and reloads while normal startup opens the design', () => {
  for (const ownsServer of ['1', '0']) {
    const result = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
      import { loadConfigFromFile } from 'vite'
      import assert from 'node:assert/strict'
      const { config } = await loadConfigFromFile({ command: 'serve', mode: 'development' })
      const owned = process.env.E2E_OWN_SERVERS === '1'
      assert.equal(config.server.open, owned ? false : '/?fileId=my-design')
      assert.equal(config.server.hmr === false, owned)
      assert.notEqual(config.server.watch, null)
    `
      ],
      {
        cwd: appDirectory,
        encoding: 'utf8',
        env: { ...process.env, E2E_OWN_SERVERS: ownsServer }
      }
    )

    assert.equal(result.status, 0, result.stderr)
  }
})

test('ordinary Playwright starts the backend and always-on collaboration service before the App', async () => {
  const configSource = await readFile(
    new URL('../playwright.config.ts', import.meta.url),
    'utf8'
  )
  const backendStart = configSource.indexOf('npm run document:backend')
  const serverStart = configSource.indexOf('npm run collaboration:server')
  const appStart = configSource.indexOf('command: visualReviewWebServerCommand')

  assert.ok(backendStart >= 0, 'ordinary Playwright must start the backend')
  assert.ok(
    serverStart > backendStart,
    'collaboration must be declared after the backend'
  )
  assert.ok(appStart > serverStart, 'collaboration must be declared before App')
  assert.match(configSource, /documentBackendURL.*\/health/s)
  assert.match(configSource, /DOCUMENT_PERSISTENCE_BACKEND_URL/)
  assert.match(configSource, /collaborationHealthURL/)
  assert.match(
    configSource,
    /webServer:[\s\S]*\? undefined[\s\S]*: ordinaryWebServers/
  )
})

test('the offline 7076 render gate leaves the collaboration socket unavailable', async () => {
  const configSource = await readFile(
    new URL('../playwright.config.ts', import.meta.url),
    'utf8'
  )

  assert.match(
    configSource,
    /const runsCrdt7076 = process\.env\.E2E_CRDT_7076 === 'true'/
  )
  assert.match(
    configSource,
    /const ordinaryWebServers = \[[\s\S]*\.\.\.\(runsCrdt7076\s*\? \[\][\s\S]*npm run collaboration:server[\s\S]*command: visualReviewWebServerCommand/
  )
})

test('Playwright routes the formal backend through the same document-session flow', async () => {
  const [ordinaryConfig, collaborationConfig, viteConfig] = await Promise.all([
    readFile(new URL('../playwright.config.ts', import.meta.url), 'utf8'),
    readFile(
      new URL('../playwright.collaboration.config.ts', import.meta.url),
      'utf8'
    ),
    readFile(new URL('../vite.config.ts', import.meta.url), 'utf8')
  ])
  const ciScriptUrl = new URL('../../../scripts/run-e2e.sh', import.meta.url)
  const ciScript = existsSync(fileURLToPath(ciScriptUrl))
    ? await readFile(ciScriptUrl, 'utf8')
    : null

  assert.match(ordinaryConfig, /E2E_OWN_SERVERS=1 E2E_DOCUMENT_BACKEND_URL=/)
  assert.match(
    collaborationConfig,
    /E2E_OWN_SERVERS=1 E2E_DOCUMENT_BACKEND_URL=/
  )
  assert.match(ordinaryConfig, /process\.env\.E2E_DOCUMENT_BACKEND_URL/)
  assert.match(collaborationConfig, /process\.env\.E2E_DOCUMENT_BACKEND_URL/)
  assert.match(ordinaryConfig, /DOCUMENT_BACKEND_PORT=/)
  assert.match(collaborationConfig, /DOCUMENT_BACKEND_PORT=/)
  assert.match(
    ordinaryConfig,
    /VITE_COLLABORATION_WS_URL=\$\{collaborationWebSocketURL\}/,
    'ordinary E2E must point the App at the collaboration server it starts'
  )
  assert.match(
    collaborationConfig,
    /VITE_COLLABORATION_WS_URL=\$\{collaborationWebSocketURL\}/,
    'collaboration E2E must point the App at the collaboration server it starts'
  )
  if (ciScript !== null) {
    assert.match(
      ciScript,
      /E2E_DOCUMENT_BACKEND_URL="\$E2E_DOCUMENT_BACKEND_URL"/,
      'CI E2E must point the App at the document backend it starts'
    )
    assert.match(
      ciScript,
      /VITE_COLLABORATION_WS_URL="\$E2E_COLLABORATION_WEBSOCKET_URL"[\s\\]*yarn workspace @asyra\/asyra-design start/,
      'CI E2E must point the App at the collaboration server it starts'
    )
    assert.match(ciScript, /document:backend:start/)
    assert.match(ciScript, /DOCUMENT_PERSISTENCE_BACKEND_URL=/)
    assert.doesNotMatch(
      ciScript,
      /test:e2e:status-toast|status-toast-visual\.spec|playwright\.status-toast\.config/
    )
    const { scripts } = JSON.parse(
      await readFile(new URL('../package.json', import.meta.url), 'utf8')
    )

    assert.match(
      scripts['test:e2e:status-toast'],
      /playwright test --config playwright\.status-toast\.config\.ts/
    )
    const { browser } = JSON.parse(
      await readFile(
        new URL('../../../scripts/ci/test-cadence.json', import.meta.url),
        'utf8'
      )
    )

    for (const file of [
      'e2e/status-toast-visual.spec.ts',
      'e2e/collaboration-ai-agent-video.spec.ts'
    ]) {
      assert.ok(browser['apps/asyra-design'].manual.includes(file), file)
    }
  }

  assert.doesNotMatch(
    viteConfig,
    /['"]\/api\/documents['"]|DOCUMENT_PERSISTENCE_BACKEND_URL/,
    'the browser dev server must not expose the document backend Reset route'
  )
  assert.doesNotMatch(
    viteConfig,
    /E2E_DOCUMENT_DATABASE|document-database-middleware/
  )
})

test('only the explicit database configuration enables the mock middleware', () => {
  const result = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
      import { loadConfigFromFile } from 'vite'
      import assert from 'node:assert/strict'
      const env = { command: 'serve', mode: 'development' }
      const names = async file => {
        const { config } = await loadConfigFromFile(env, file)
        return config.plugins.flat().map(plugin => plugin.name)
      }
      assert.ok(!(await names()).includes('e2e-document-database'))
      assert.ok((await names('e2e/vite-document-database.config.ts')).includes('e2e-document-database'))
    `
    ],
    {
      cwd: appDirectory,
      encoding: 'utf8',
      env: { ...process.env, E2E_DOCUMENT_DATABASE: '1' }
    }
  )

  assert.equal(result.status, 0, result.stderr)
})

test('CI can exclude the isolated render performance gate from the functional suite', () => {
  const ordinary = listTests('playwright.config.ts')
  const functional = listTests('playwright.config.ts', {
    E2E_SKIP_PERFORMANCE: 'true'
  })

  assert.match(ordinary, /render-delta-performance\.spec\.ts/)
  assert.doesNotMatch(functional, /render-delta-performance\.spec\.ts/)
})

test('the one 7076 URL uses an HTTP action-batch interceptor on both offline and CRDT gates', async () => {
  const [offlineSource, collaborationSource, packageJson] = await Promise.all([
    readFile(
      new URL('../e2e/crdt-7076-render.spec.ts', import.meta.url),
      'utf8'
    ),
    readFile(
      new URL('../e2e/collaboration-ai-agent-video.spec.ts', import.meta.url),
      'utf8'
    ),
    readFile(new URL('../package.json', import.meta.url), 'utf8')
  ])

  assert.match(offlineSource, /SAMPLE_FILE_ID = 'crdt-7076-sample'/)
  assert.match(
    offlineSource,
    /installGeneratedActionBatchInterceptor\([\s\S]*itemCount: 7_075/
  )
  assert.match(offlineSource, /ACTION_BATCH_ENDPOINT/)
  assert.match(offlineSource, /getByRole\('button', \{ name: 'Send' \}\)/)
  assert.match(offlineSource, /directDocumentRequestCount\)\.toBe\(0\)/)
  assert.doesNotMatch(offlineSource, /createInitialDocumentForFile/)
  assert.match(
    collaborationSource,
    /CRDT_7076_SAMPLE_FILE_ID = 'crdt-7076-sample'/
  )
  assert.equal(
    collaborationSource.match(/const fileId = CRDT_7076_SAMPLE_FILE_ID/g)
      ?.length,
    2
  )
  assert.match(
    collaborationSource,
    /getPerformanceProfileCounterTotal[\s\S]*readCounterTotal/
  )
  assert.doesNotMatch(collaborationSource, /const sumProfileCounter/)
  assert.doesNotMatch(
    collaborationSource,
    /make the whiskers blue|make the pupils red/
  )
  assert.match(
    packageJson,
    /VITE_COLLABORATION_WS_URL=ws:\/\/127\.0\.0\.1:4199/
  )
})

test('ordinary AI profiling stays low-load while high detail remains guarded', async () => {
  const [ordinary, configSource, endpointSource, specSource] =
    await Promise.all([
      Promise.resolve(listTests('playwright.config.ts')),
      readFile(new URL('../playwright.config.ts', import.meta.url), 'utf8'),
      readFile(
        new URL('../e2e/crdt-endpoint-performance.spec.ts', import.meta.url),
        'utf8'
      ),
      readFile(
        new URL('../e2e/ai-drawing-performance.spec.ts', import.meta.url),
        'utf8'
      )
    ])

  assert.match(ordinary, /16-item product span/)
  assert.doesNotMatch(ordinary, /high-detail interactive drawing/)
  assert.match(specSource, /RUN_AI_DRAWING_PERFORMANCE/)
  assert.match(specSource, /test\.skip\(!RUN_PROFILE/)
  assert.doesNotMatch(specSource, /RUN_HIGH_DETAIL|7_075|7076/)
  assert.doesNotMatch(specSource, /production 16-item/)
  assert.match(
    specSource,
    /releaseEvidenceEligible\)\.toBe\(\s*result\.snapshot\.runtime === 'production'/
  )
  assert.match(endpointSource, /creation-only high-detail endpoint proof/)
  assert.match(endpointSource, /ai-drawing-progress-indicator/)
  assert.match(endpointSource, /'pan-changed'/)
  assert.match(endpointSource, /'zoom-changed'/)
  assert.match(endpointSource, /const CPU_PROFILE_ROTATION_MS = 100/)
  assert.match(endpointSource, /await delay\(CPU_PROFILE_ROTATION_MS\)/)
  assert.match(
    specSource,
    /createTestDocumentIdentity\(['"]aiPerformance=profile['"]\)/
  )
  assert.doesNotMatch(
    `${configSource}\n${specSource}`,
    /RUN_BALANCED_AI_CORRECTNESS|aiDelivery|aiPerformanceContents/
  )
})

test('ordinary Playwright runtime policy is local-friendly and CI fail-fast', async () => {
  const { resolveOrdinaryPlaywrightRuntimePolicy } =
    await import('../playwright-runtime-policy.mjs')

  assert.deepEqual(resolveOrdinaryPlaywrightRuntimePolicy({}), {
    maxFailures: undefined,
    reporter: 'html',
    retries: 0,
    workers: undefined
  })
  assert.deepEqual(
    resolveOrdinaryPlaywrightRuntimePolicy({
      CI: 'true',
      GITHUB_EVENT_NAME: 'pull_request'
    }),
    {
      maxFailures: 1,
      reporter: 'line',
      retries: 0,
      workers: 1
    }
  )
  assert.deepEqual(
    resolveOrdinaryPlaywrightRuntimePolicy({
      CI: 'true',
      GITHUB_EVENT_NAME: 'schedule'
    }),
    {
      maxFailures: undefined,
      reporter: 'line',
      retries: 1,
      workers: 1
    }
  )
})

test('continuous navigation measurement stays outside CI and ordinary discovery', () => {
  const ordinary = listTests('playwright.config.ts', { CI: 'true' })

  assert.doesNotMatch(ordinary, /continuous-navigation\.local\.spec\.ts/)
  const local = listTests('playwright.navigation-local.config.ts', { CI: '' })

  assert.match(local, /continuous-navigation\.local\.spec\.ts/)
  assert.match(local, /chromium-dpr-1/)
  assert.match(local, /chromium-dpr-2/)
  assert.match(local, /Total: 2 tests in 1 file/)
  const rejected = spawnSync(
    'yarn',
    [
      'playwright',
      'test',
      '--list',
      '--config',
      'playwright.navigation-local.config.ts'
    ],
    {
      cwd: appDirectory,
      encoding: 'utf8',
      env: { ...process.env, CI: 'true' }
    }
  )

  assert.notEqual(rejected.status, 0)
  assert.match(
    rejected.stderr,
    /Continuous navigation measurements are local-only/
  )
})

test('personal recording scenarios stay outside ordinary CI discovery', () => {
  const ordinary = listTests('playwright.config.ts', { CI: 'true' })
  const personal = ordinary
    .split('\n')
    .filter(
      (line) =>
        /local-ai-provider\.spec\.ts/.test(line) &&
        /recording|local subscription draws the upper two Taipei/.test(line)
    )

  assert.deepEqual(
    personal,
    [],
    'Personal acceptance recording is not a product regression suite'
  )
  assert.match(
    ordinary,
    /canonical fill reference edits and plural record patches/
  )
  assert.match(ordinary, /plural AI visibility uses one Undo/)
  assert.match(ordinary, /ready design parts continue in an existing container/)
  assert.match(ordinary, /cancellation leaves the canvas unchanged/)
  assert.doesNotMatch(ordinary, /personal-ai-recording\.local\.spec\.ts/)
})

test('personal automation and duplicate document bytes remain outside Git', () => {
  for (const file of [
    'tmp/personal-recording.config.ts',
    'tmp/personal-recording/recording.spec.ts',
    'e2e/fixtures/large-document/document.json.gz'
  ]) {
    const ignored = spawnSync('git', ['check-ignore', '--no-index', file], {
      cwd: appDirectory,
      encoding: 'utf8'
    })

    assert.equal(ignored.status, 0, `${file} must stay local`)
  }

  const archive = 'e2e/fixtures/large-document/Taipei-101-full-document.zip'
  const included = spawnSync('git', ['check-ignore', '--no-index', archive], {
    cwd: appDirectory,
    encoding: 'utf8'
  })

  assert.equal(
    included.status,
    1,
    'The user-approved original ZIP must remain uploadable'
  )
})

test('high-detail endpoint observes active tool switching without destructive history probes', async () => {
  const source = await readFile(
    new URL('../e2e/crdt-endpoint-performance.spec.ts', import.meta.url),
    'utf8'
  )
  const body = source.slice(
    source.indexOf("test('creation-only high-detail endpoint proof'")
  )

  assert.equal(
    /blockedActionAttempts|deleteKeyBlocked|historyShortcutBlocked|documentEventPreventions/.test(
      source
    ),
    false
  )
  assert.equal(/keyboard\.press\('(?:Delete|Meta\+z)'\)/.test(body), false)
  assert.match(body, /duringCreation/)
  assert.match(body, /keyboardActiveState/)
  assert.match(body, /pointerActiveState/)
})

test('the CI shell rejects an absent suite or an implicit all before setup', () => {
  for (const suite of ['', 'all']) {
    const result = spawnSync(
      '/bin/bash',
      [fileURLToPath(new URL('../../../scripts/run-e2e.sh', import.meta.url))],
      {
        encoding: 'utf8',
        env: { CI: 'true', E2E_SUITE: suite, PATH: '' }
      }
    )

    assert.equal(result.status, 2)
    assert.match(result.stderr, /explicit CI suite/)
    assert.doesNotMatch(result.stdout, /Building project/)
  }
})
