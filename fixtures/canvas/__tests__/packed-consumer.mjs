import { readJson, stageSdkPackage } from '../../../scripts/sdk-package.mjs'
import { installDesign } from './first-install.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { URL, fileURLToPath } from 'node:url'
import { build, createServer, preview } from 'vite'
import { chromium } from 'playwright'

const fixture = fileURLToPath(new URL('../', import.meta.url))
export const root = path.resolve(fixture, '../..')

export async function withConsumer(
  packages,
  entry,
  assertions,
  { development = false, firstInstall = false, prepare } = {}
) {
  const scratch = path.join(root, 'tmp/native-canvas')

  await mkdir(scratch, { recursive: true })
  const cwd = await mkdtemp(path.join(scratch, 'consumer-'))

  const npm = (args) =>
    execFileSync('npm', args, {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, npm_config_cache: path.join(scratch, 'npm-cache') }
    })

  const pack = (dir) => {
    let packSource = dir

    if (path.dirname(dir) === path.join(root, 'sdk')) {
      const manifest = readJson(path.join(dir, 'package.json'))
      const canvas = readJson(
        path.join(root, 'sdk/sdk-components/package.json')
      )

      packSource = path.join(cwd, 'stage', path.basename(dir))
      stageSdkPackage(dir, packSource, {
        [canvas.name]: canvas.version,
        [manifest.name]: manifest.version
      })
    }

    const [{ filename, files }] = JSON.parse(
      npm(['pack', packSource, '--ignore-scripts', '--json'])
    )

    if (dir === path.join(root, 'sdk/design')) {
      const paths = new Set(files.map((file) => file.path))

      for (const file of [
        'README.md',
        'LICENSE',
        'FEATURES.md',
        'UI.md',
        'RELEASE_NOTES.md'
      ]) {
        assert.ok(paths.has(file), 'Missing Design package file: ' + file)
      }

      for (const entry of [
        'index',
        'element',
        'react',
        'inspector-rows',
        'ui'
      ]) {
        assert.ok(paths.has('dist/' + entry + '.js'))
        assert.ok(paths.has('dist/' + entry + '.d.ts'))
      }

      for (const module of ['tool-drag', 'tool-layout']) {
        assert.ok(!paths.has('dist/' + module + '.js'))
        assert.ok(!paths.has('dist/' + module + '.d.ts'))
      }

      assert.ok(
        !paths.has('dist/vue.d.ts') && !paths.has('dist/design-board.vue')
      )
    }

    return './' + filename
  }

  await writeFile(
    path.join(cwd, 'package.json'),
    JSON.stringify({ private: true, type: 'module' })
  )
  const archives = packages.map((dir) => pack(path.join(root, dir)))

  npm([
    'install',
    '--offline',
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
    ...archives.filter(
      (_file, index) => !firstInstall || !packages[index].startsWith('sdk/')
    )
  ])
  if (firstInstall) {
    await installDesign(
      cwd,
      archives.filter((_file, index) => packages[index].startsWith('sdk/')),
      path.join(scratch, 'npm-cache')
    )
  }

  const { packages: installed } = JSON.parse(
    await readFile(path.join(cwd, 'package-lock.json'), 'utf8')
  )

  assert.deepEqual(
    Object.keys(installed).filter(Boolean).sort(),
    packages
      .map((dir) => {
        return dir.startsWith('sdk/')
          ? 'node_modules/@asyra/' + path.basename(dir)
          : dir
      })
      .sort()
  )
  const headless = entry === 'headless.js'
  const layoutDemo = entry === 'tool-layout.js'
  const firstBoard = entry === 'first-board.js'

  await cp(
    path.join(
      fixture,
      headless || layoutDemo || firstBoard
        ? entry.replace('.js', '.html')
        : 'index.html'
    ),
    path.join(cwd, 'index.html')
  )
  if (headless) {
    await cp(path.join(fixture, 'headless.css'), path.join(cwd, 'headless.css'))
  }

  if (
    firstBoard ||
    entry === 'react.js' ||
    entry === 'component-react.js' ||
    entry === 'provider-react.js' ||
    entry === 'composition-react.js' ||
    entry === 'ui-react.js' ||
    entry === 'common.js' ||
    entry === 'workspace.js' ||
    layoutDemo
  ) {
    await cp(path.join(fixture, 'examples'), path.join(cwd, 'examples'), {
      recursive: true
    })
  }

  const destination = path.join(cwd, headless || layoutDemo ? entry : 'main.js')

  if (entry.endsWith('/README.md')) {
    const readme = await readFile(path.join(cwd, 'node_modules', entry), 'utf8')
    const example = readme.match(/^```js\n([\s\S]*?)^```$/m)

    const markup = readme.match(/^```html\n([\s\S]*?)^```$/m)

    assert.ok(markup, 'Expected the quickstart host markup in ' + entry)
    assert.ok(example, 'Expected a JavaScript quickstart in ' + entry)
    await writeFile(
      path.join(cwd, 'index.html'),
      '<!doctype html>' +
        markup[1] +
        '<script type="module" src="./main.js"></script>'
    )
    await writeFile(destination, example[1])
  } else {
    await cp(path.join(fixture, entry), destination)
  }

  if (entry === 'hydrated-board.js') {
    const markup = execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
      import { createElement } from 'react'
      import { renderToString } from 'react-dom/server'
      import { Board } from './main.js'
      process.stdout.write(renderToString(createElement(Board)))
    `
      ],
      { cwd, encoding: 'utf8' }
    )

    await writeFile(
      path.join(cwd, 'index.html'),
      '<!doctype html><main>' +
        markup +
        '</main><script type="module" src="./main.js"></script>'
    )
  }

  await writeFile(
    path.join(cwd, 'consumer.ts'),
    [
      "import { createCanvas, type customize } from '@asyra/sdk-components'",
      'export type Customize = typeof customize',
      "export const surface = createCanvas(document.createElement('canvas'))",
      ...(packages.includes('sdk/simulation')
        ? [
            "import { attachSimulationTools } from '@asyra/simulation'",
            'const tools = await attachSimulationTools(surface)',
            'tools.play(0, 1, seconds => seconds.toFixed(2), () => tools.pause())'
          ]
        : [])
    ].join('\n')
  )
  const designTypeTests = packages.includes('sdk/design')
    ? ['design.ts', 'extensions.ts', 'property-catalog.ts']
    : []

  for (const file of designTypeTests) {
    await cp(path.join(fixture, 'types', file), path.join(cwd, file))
  }

  const jsxGuide = entry === 'composition-react.js'

  if (entry === 'custom-workspaces.js' || jsxGuide) {
    for (const name of ['design', 'whiteboard']) {
      const guide = await readFile(
        path.join(cwd, 'node_modules', '@asyra', name, 'README.md'),
        'utf8'
      )
      const example = guide
        .split(
          jsxGuide
            ? '## Compose a workspace with JSX'
            : '## Customize one workspace'
        )[1]
        ?.match(/^```tsx?\n([\s\S]*?)^```$/m)

      assert.ok(example, 'Missing workspace example in ' + name)
      const file = 'custom-' + name + (jsxGuide ? '.tsx' : '.ts')

      await writeFile(
        path.join(cwd, file),
        (jsxGuide ? '' : 'declare const container: HTMLDivElement\n') +
          example[1] +
          `\nexport type Customize = typeof import('@asyra/${name}').customize\n`
      )
      designTypeTests.push(file)
    }
  }

  await prepare?.(cwd)

  execFileSync(
    process.execPath,
    [
      path.join(root, 'node_modules/typescript/bin/tsc'),
      '--noEmit',
      '--strict',
      '--typeRoots',
      './node_modules/@types',
      '--target',
      'ES2022',
      '--module',
      'ESNext',
      '--moduleResolution',
      'bundler',
      ...(firstInstall ? [] : ['consumer.ts', ...designTypeTests]),
      ...(entry === 'composition-react.js'
        ? ['--jsx', 'react-jsx', 'examples/ReactComposition.tsx']
        : []),
      ...(entry === 'provider-react.js'
        ? ['--jsx', 'react-jsx', 'examples/ComparisonBoard.tsx']
        : []),
      ...(entry === 'component-react.js'
        ? ['--jsx', 'react-jsx', 'examples/CustomToolbar.tsx']
        : []),
      ...(entry === 'ui-react.js'
        ? ['--jsx', 'react-jsx', 'examples/PositionBoard.tsx']
        : []),
      ...(entry === 'react.js' ? ['examples/TicketScope.tsx'] : []),
      ...(entry === 'react.js' || firstBoard
        ? ['--jsx', 'react-jsx', 'examples/DesignBoard.tsx']
        : [])
    ],
    { cwd }
  )
  const result = await build({
    oxc: { jsx: { runtime: 'automatic' } },
    root: cwd,
    configFile: false,
    logLevel: 'error'
  })

  for (const chunk of result.output.filter((entry) => entry.type === 'chunk')) {
    for (const id of chunk.moduleIds) {
      if (path.isAbsolute(id)) {
        assert.ok(
          id.startsWith(cwd + path.sep),
          'Module escaped the clean consumer: ' + id
        )
      }
    }
  }

  // Vite's programmatic build sets NODE_ENV to production for the process.
  // Run the dev server with the same conditions as a fresh Vite CLI.
  const previousEnv = process.env.NODE_ENV

  if (development) {
    process.env.NODE_ENV = 'development'
  }

  const server = development
    ? await createServer({
        root: cwd,
        configFile: false,
        logLevel: 'error',
        oxc: { jsx: { runtime: 'automatic' } },
        server: { port: 0, host: '127.0.0.1' }
      })
    : await preview({
        root: cwd,
        configFile: false,
        preview: { port: 0, host: '127.0.0.1' }
      })
  let browser

  try {
    if (development) {
      await server.listen()
    }

    browser = await chromium.launch({
      channel:
        process.env.PLAYWRIGHT_CHANNEL ||
        (process.env.CI ? 'chrome' : undefined),
      args: ['--enable-unsafe-swiftshader']
    })
    const page = await browser.newPage({
      viewport: { width: 850, height: 1080 }
    })
    const errors = []

    page.on('pageerror', (error) => {
      errors.push(error.message)
    })
    await page.goto(server.resolvedUrls.local[0])
    await assertions(page, cwd)
    assert.deepEqual(errors, [])
  } finally {
    await browser?.close()
    if (development) {
      await server.close()
      if (previousEnv === undefined) {
        delete process.env.NODE_ENV
      } else {
        process.env.NODE_ENV = previousEnv
      }
    } else {
      await new Promise((resolve) => server.httpServer.close(resolve))
    }
  }
}
