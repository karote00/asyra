import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import test from 'node:test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

const readJSON = (relativePath) =>
  JSON.parse(fs.readFileSync(path.join(repositoryRoot, relativePath), 'utf8'))

const readText = (relativePath) =>
  fs.readFileSync(path.join(repositoryRoot, relativePath), 'utf8')

test('each shared Canvas consumer case belongs to exactly one SDK check', async () => {
  const { default: ts } = await import('typescript')
  const fixture = 'fixtures/canvas/__tests__/consumer.test.mjs'
  const cases = ts.createSourceFile(
    fixture,
    readText(fixture),
    ts.ScriptTarget.Latest
  )
  const filters = fs
    .globSync('sdk/*/package.json', { cwd: repositoryRoot })
    .flatMap((path) => {
      const command = readJSON(path).scripts?.['test:e2e:consumer'] ?? ''

      if (!command.includes(fixture)) {
        return []
      }

      const match = command.match(/--test-name-pattern="([^"]+)"/)

      assert.ok(match, path)

      return [new RegExp(match[1])]
    })

  assert.ok(filters.length)
  const titles = []

  const visit = (node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'test'
    ) {
      assert.ok(
        ts.isStringLiteralLike(node.arguments[0]),
        'Each SDK case needs a statically verifiable title'
      )
      titles.push(node.arguments[0].text)
    }

    ts.forEachChild(node, visit)
  }

  visit(cases)
  assert.ok(titles.length)
  assert.deepEqual(
    titles.filter(
      (title) => filters.filter((filter) => filter.test(title)).length !== 1
    ),
    []
  )
  for (const filter of filters) {
    assert.ok(titles.some((title) => filter.test(title)))
  }
})

test('filtered SDK commands reject a successful Node invocation with zero matched cases', () => {
  const checked = []

  for (const file of fs.globSync('sdk/*/package.json', {
    cwd: repositoryRoot
  })) {
    const command = readJSON(file).scripts?.['test:e2e:consumer'] ?? ''

    if (!command.includes('--test-name-pattern=')) {
      continue
    }

    const options = command
      .split(' ')
      .filter((s) => s.startsWith('--test-reporter'))
    const env = { ...process.env }

    delete env.NODE_TEST_CONTEXT
    const result = spawnSync(
      process.execPath,
      [
        '--test',
        ...options,
        '--test-name-pattern=^no such SDK proof$',
        '../../scripts/__tests__/fixtures/sibling-probe.mjs'
      ],
      {
        cwd: path.dirname(path.join(repositoryRoot, file)),
        env,
        encoding: 'utf8',
        timeout: 30000
      }
    )

    assert.equal(result.status, 1, file)
    assert.match(result.stderr, /No executed tests/)
    checked.push(file)
  }

  assert.ok(checked.length)
})

test('Asyra FieldScope E2E CI command supplies its portable local app URL', () => {
  const manifest = readJSON('apps/asyra-fieldscope/package.json')
  const example = readText('apps/asyra-fieldscope/.env.example')

  assert.match(
    manifest.scripts['test:e2e:ci'],
    /^APP_URL=http:\/\/127\.0\.0\.1:5178 node scripts\/run-e2e-ci\.mjs$/u
  )
  assert.match(example, /^APP_URL=http:\/\/127\.0\.0\.1:5178$/m)
})

test('root E2E commands name the app and separate local from CI runners', () => {
  const root = readJSON('package.json')

  assert.equal(root.scripts['test:e2e'], undefined)

  for (const app of [
    'asyra-design',
    'asyra-framework-site',
    'asyra-sim',
    'asyra-fieldscope',
    'starter-app'
  ]) {
    const manifest = readJSON(`apps/${app}/package.json`)

    assert.equal(
      root.scripts[`test:e2e:${app}`],
      `yarn workspace @asyra/${app} test:e2e`,
      `${app} local E2E command`
    )
    if (manifest.scripts['test:e2e:ci']) {
      assert.equal(
        root.scripts[`test:e2e:${app}:ci`],
        `yarn workspace @asyra/${app} test:e2e:ci`,
        `${app} CI E2E command`
      )
    }
  }
})

test('the Sim command forwards explicit Playwright arguments', () => {
  const simRunner = readText('apps/asyra-sim/scripts/run-e2e.mjs')

  assert.match(simRunner, /process\.argv\.length === 2/)
  assert.match(simRunner, /run-e2e-ci\.mjs/)
  assert.match(
    simRunner,
    /require\.resolve\('@playwright\/test\/cli'\),\s*'test',\s*\.\.\.process\.argv\.slice\(2\)/
  )
  assert.ok(
    fs
      .statSync(
        path.join(
          repositoryRoot,
          'apps/asyra-sim/scripts/__tests__/e2e-ci-groups.test.mjs'
        )
      )
      .isFile()
  )
})

test('the Pixi configuration matches exactly the registered browser probes', () => {
  const config = readText(
    'packages/render-engine-pixi/vitest.browser.config.ts'
  )
  const pattern = /include:\s*\[\s*['"]([^'"]+)['"]\s*\]/.exec(config)?.[1]

  assert.ok(pattern)
  const root = 'packages/render-engine-pixi/'
  const matches = fs
    .readdirSync(path.join(repositoryRoot, root, 'src'), { recursive: true })
    .map((file) => 'src/' + file)
    .filter((file) => path.matchesGlob(file, pattern))
    .map((file) => root + file)

  assert.deepEqual(
    matches.sort(),
    readJSON(
      'scripts/ci/test-cadence.json'
    ).workspaces.manual.HIERARCHY_PROBE_BROWSER.toSorted()
  )
})
