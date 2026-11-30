import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { URL, fileURLToPath } from 'node:url'
import { build, createServer, preview } from 'vite'
import { chromium } from 'playwright'
import { stageSdkPackage } from '../../../scripts/sdk-package.mjs'

export const root = fileURLToPath(new URL('../../../', import.meta.url))
const fixtures = path.join(root, 'fixtures/whiteboard')
const scratch = path.join(root, 'tmp/whiteboard/consumers')
let archive
let auxiliary
let browser
export const evidence = []

function npm(cwd, args) {
  return execFileSync('npm', args, {
    cwd,
    encoding: 'utf8',
    timeout: 60000,
    env: { ...process.env, npm_config_cache: path.join(scratch, 'npm-cache') },
    stdio: ['ignore', 'pipe', 'pipe']
  })
}

export async function prepare() {
  await mkdir(scratch, { recursive: true })
  const directory = await mkdtemp(path.join(scratch, 'archive-'))
  const staging = path.join(directory, 'stage')

  stageSdkPackage(path.join(root, 'sdk/whiteboard'), staging, {
    '@asyra/whiteboard': '0.1.0'
  })
  const [packed] = JSON.parse(
    npm(directory, ['pack', staging, '--ignore-scripts', '--json'])
  )
  const files = new Set(packed.files.map((file) => file.path))

  for (const file of [
    'README.md',
    'LICENSE',
    'llms.txt',
    'examples/AI_BRIEF.md',
    'dist/index.js',
    'dist/react.js',
    'dist/runtime.d.ts',
    'dist/workspace/workspace.js',
    'dist/THIRD_PARTY_NOTICES.txt'
  ]) {
    assert.ok(files.has(file), 'Missing packed public artifact: ' + file)
  }

  assert.ok(
    ![...files].some(
      (file) => file.includes('node_modules') || file.startsWith('src/')
    )
  )
  archive = path.join(directory, packed.filename)
  auxiliary = []
  for (const name of [
    'react',
    'react-dom',
    'scheduler',
    '@types/react',
    'csstype'
  ]) {
    const [dependency] = JSON.parse(
      npm(directory, [
        'pack',
        path.join(root, 'node_modules', name),
        '--ignore-scripts',
        '--json'
      ])
    )

    auxiliary.push(path.join(directory, dependency.filename))
  }

  const browserChannel =
    process.env.PLAYWRIGHT_CHANNEL || (process.env.CI ? 'chrome' : undefined)

  browser = await chromium.launch({
    channel: browserChannel,
    headless: true,
    args: ['--enable-unsafe-swiftshader']
  })
  await writeFile(
    path.join(directory, 'processes.json'),
    JSON.stringify(
      {
        runner: process.pid,
        archive,
        browserChannel: browserChannel ?? 'chromium'
      },
      null,
      2
    )
  )
}

export async function finish() {
  await browser?.close()
  await writeFile(
    path.join(scratch, 'results.json'),
    JSON.stringify(evidence, null, 2)
  )
}

export async function withConsumer(
  entry,
  run,
  { development = false, react = false, prepare: prepareConsumer } = {}
) {
  const cwd = await mkdtemp(path.join(scratch, 'consumer-'))

  await writeFile(
    path.join(cwd, 'package.json'),
    JSON.stringify({
      name: 'whiteboard-installed-consumer',
      private: true,
      type: 'module'
    })
  )
  npm(cwd, [
    'install',
    '--offline',
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
    archive,
    ...(react ? auxiliary : [])
  ])
  const manifest = JSON.parse(
    await readFile(
      path.join(cwd, 'node_modules/@asyra/whiteboard/package.json'),
      'utf8'
    )
  )

  assert.equal(manifest.version, '0.1.0')
  assert.equal(manifest.devDependencies, undefined)
  assert.equal(manifest.dependencies, undefined)
  if (!react) {
    execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        "import { createBoard } from '@asyra/whiteboard'; if (typeof createBoard !== 'function') throw Error('Missing public mount')"
      ],
      { cwd, timeout: 10000, stdio: 'pipe' }
    )
  }

  const installed = JSON.parse(
    await readFile(path.join(cwd, 'package-lock.json'), 'utf8')
  )

  assert.deepEqual(
    Object.keys(installed.packages).filter((name) =>
      name.startsWith('node_modules/@asyra/')
    ),
    ['node_modules/@asyra/whiteboard']
  )
  const declaration = await readFile(
    path.join(cwd, 'node_modules/@asyra/whiteboard/dist/runtime.d.ts'),
    'utf8'
  )

  assert.doesNotMatch(declaration, /from ['"]@asyra\//)
  await writeFile(
    path.join(cwd, 'index.html'),
    '<!doctype html><html lang="en"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Whiteboard consumer</title><style>body{margin:0;font:14px system-ui}#board{height:640px}#second{height:400px}button,input{font:inherit}</style><div id="board"></div><div id="second"></div><script type="module" src="/main.js"></script></html>'
  )
  if (entry === 'readme') {
    const readme = await readFile(
      path.join(cwd, 'node_modules/@asyra/whiteboard/README.md'),
      'utf8'
    )
    const script = readme.match(/^```js\n([\s\S]*?)^```$/m)?.[1]

    assert.ok(script, 'Documented JavaScript quickstart must exist')
    await writeFile(
      path.join(cwd, 'main.js'),
      script + '\nglobalThis.fixture = { editor, createBoard }\n'
    )
  } else if (entry === 'example') {
    await cp(
      path.join(cwd, 'node_modules/@asyra/whiteboard/examples/index.html'),
      path.join(cwd, 'index.html')
    )
    await cp(
      path.join(cwd, 'node_modules/@asyra/whiteboard/examples/main.js'),
      path.join(cwd, 'main.js')
    )
  } else if (entry.endsWith('.ts')) {
    await cp(path.join(fixtures, entry), path.join(cwd, 'scenario.ts'))
    await writeFile(
      path.join(cwd, 'main.js'),
      "import * as scenario from './scenario.ts'; globalThis.fixture = scenario\n"
    )
  } else {
    await cp(path.join(fixtures, entry), path.join(cwd, 'main.js'))
  }

  await prepareConsumer?.(cwd)
  const config = {
    root: cwd,
    configFile: false,
    envFile: false,
    publicDir: false,
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 0 },
    preview: { host: '127.0.0.1', port: 0 },
    build: { target: 'es2022' }
  }
  const previousEnvironment = process.env.NODE_ENV

  process.env.NODE_ENV = development ? 'development' : 'production'
  let server
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 }
  })
  const page = await context.newPage()
  const errors = []

  page.on('pageerror', (error) => errors.push(error.message))
  try {
    if (development) {
      server = await createServer(config)
      await server.listen()
    } else {
      const output = await build({
        ...config,
        build: { ...config.build, write: true }
      })

      for (const result of Array.isArray(output) ? output : [output]) {
        for (const chunk of result.output.filter(
          (item) => item.type === 'chunk'
        )) {
          for (const id of chunk.moduleIds) {
            if (path.isAbsolute(id)) {
              assert.ok(
                id.startsWith(cwd + path.sep),
                'Module escaped installed consumer: ' + id
              )
            }
          }
        }
      }

      server = await preview(config)
    }

    const address = server.httpServer.address()
    const url = 'http://127.0.0.1:' + address.port

    await page.goto(url)
    await run(page, { cwd, url })
    assert.deepEqual(
      errors,
      [],
      'Consumer must not leak unhandled browser errors'
    )
    const screenshot = path.join(cwd, 'review.png')

    await page.screenshot({ path: screenshot })
    evidence.push({
      entry,
      development,
      cwd,
      url,
      viewport: page.viewportSize(),
      screenshot,
      status: 'passed'
    })
  } catch (error) {
    const screenshot = path.join(cwd, 'failure.png')

    await page.screenshot({ path: screenshot }).catch(() => undefined)
    evidence.push({
      entry,
      development,
      cwd,
      screenshot,
      status: 'failed',
      message: error.message,
      errors
    })
    throw error
  } finally {
    await context.close()
    await server?.close()
    if (previousEnvironment === undefined) {
      delete process.env.NODE_ENV
    } else {
      process.env.NODE_ENV = previousEnvironment
    }
  }
}
