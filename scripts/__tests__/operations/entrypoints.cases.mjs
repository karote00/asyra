import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileLinks } from '../../ci/operations/syntax.mjs'

const root = 'apps/asyra-bim/'
const { scripts } = JSON.parse(readFileSync(root + 'package.json', 'utf8'))

test('creation checks do not chain source, browser and performance suites', () => {
  assert.doesNotMatch(scripts['verify:creation'], /&&|playwright|e2e|\.spec\./)
  assert.equal(
    scripts['verify:creation']
      .split(' ')
      .filter((arg) => arg.endsWith('.test.ts')).length,
    11
  )
  assert.match(scripts['test:e2e:catalog'], /catalog/)
  assert.match(
    scripts['test:e2e:creation-performance'],
    /playwright test e2e\/creation-performance\.spec\.ts/
  )
})
test('BIM verification commands cannot start the other runner through their helpers', () => {
  for (const task of [
    'verify:app',
    'verify:catalog',
    'verify:framework',
    'test:e2e:all-modeling',
    'test:e2e:catalog'
  ]) {
    const [, file] = scripts[task].split(' ')
    const browser = task.startsWith('test:e2e:')
    const queue = new Set([file])
    let runner = false

    for (const item of queue) {
      const text = readFileSync(root + item, 'utf8')

      if (browser) {
        assert.doesNotMatch(
          text,
          /vitest|verify-app|verify-creation|verify-framework/
        )
      } else {
        assert.doesNotMatch(text, /playwright|['"]e2e(?:\/|['"])|\.spec\.ts/)
      }

      runner ||= text.includes(
        browser ? '@playwright/test/cli' : 'vitest/vitest.mjs'
      )
      for (const name of fileLinks(root + item, text).modules) {
        if (name.startsWith('./')) {
          queue.add('scripts/' + name.slice(2))
        }
      }
    }

    assert.ok(runner, task)
  }
})
test('framework proofs reject a substituted file even when every required result is present', async () => {
  const { inspectFramework } =
    await import('../../../apps/asyra-bim/scripts/framework-cases.mjs')
  const group = { name: 'example', directory: 'owner', files: ['a.test.ts'] }

  const result = (name) => ({
    name: '/workspace/owner/' + name,
    status: 'passed',
    assertionResults: [{ title: 'a', fullName: 'a', status: 'passed' }]
  })

  function verify(files) {
    return inspectFramework(
      group,
      {
        testResults: files.map(result),
        numTotalTests: files.length,
        numPassedTests: files.length,
        success: true
      },
      0,
      '/workspace'
    ).passed
  }

  assert.ok(verify(['a.test.ts']))
  assert.equal(verify(['a.test.ts', 'b.test.ts']), false)
})

test('modeling selects only registered suites and literal paths before collection', async () => {
  const { modelingFiles, exactFiles } =
    await import('../../../apps/asyra-bim/scripts/modeling-selection.mjs')
  const files = modelingFiles()

  assert.ok(files.includes('e2e/instance-editing.spec.ts'))
  assert.ok(
    !files.some((f) =>
      /recording|drag-preview|temporal-sampling|spatial-sampling/.test(f)
    )
  )
  const [selector] = exactFiles(['e2e/component-creation.spec.ts'])
  const pattern = new RegExp(selector)

  assert.ok(pattern.test('/app/e2e/component-creation.spec.ts'))
  assert.ok(!pattern.test('/app/e2e/component-creationXspec.ts'))
  assert.ok(!pattern.test('/app/e2e/component-creation.spec.ts.bak'))
  assert.throws(() => exactFiles([]))
})

test('local BIM software rendering requests WebGPU and keeps native runs independent', () => {
  const config = readFileSync(root + 'playwright.config.ts', 'utf8')

  assert.match(config, /softwareOptions\(/)
  assert.match(config, /MODEL_HARDWARE_RENDER === '1'\s*\?\s*\[\]/)
})

test('release registry installation and private Git ignore policy require dedicated commands', () => {
  const read = (file) => readFileSync(file, 'utf8')

  const schedule = JSON.parse(read('scripts/ci/test-cadence.json')).repository
  const release = 'scripts/__tests__/release-knowledge.test.mjs'

  assert.ok(schedule.release.includes(release))

  assert.doesNotMatch(
    read('scripts/__tests__/release-automation.test.mjs'),
    /['"]check-ignore['"]/
  )
  assert.ok(!read('scripts/release-knowledge.mjs').includes("'--test'"))
})

test('Skill distribution checks cannot acquire a real installer through an environment flag', () => {
  const ordinary = 'scripts/__tests__/developer-agent-bundle.test.mjs'
  const installer = 'scripts/__tests__/developer-agent-installers.test.mjs'
  const source = readFileSync(ordinary, 'utf8')

  assert.doesNotMatch(
    source,
    /RUN_SKILL_INSTALLER_TESTS|INSTALLER_BASE_REF|skill-installers|publicHead/
  )
  const candidate = readFileSync(installer, 'utf8')

  assert.match(candidate, /INSTALLER_BASE_REF/)
  assert.doesNotMatch(candidate, /RUN_SKILL_INSTALLER_TESTS/)
  const policy = JSON.parse(
    readFileSync('scripts/ci/test-cadence.json', 'utf8')
  )

  assert.ok(policy.repository.ownerOnly.includes(installer))
  assert.ok(!policy.repository.ownerOnly.includes(ordinary))
})

test('the site commands select ordinary Node tests without opt-in or browser data even when enabled locally', async () => {
  const owner = 'apps/asyra-framework-site'
  const pkg = JSON.parse(readFileSync(owner + '/package.json', 'utf8'))

  for (const task of ['test:local', 'test:ci']) {
    assert.equal(pkg.scripts[task], 'node ../../scripts/ci/workspace-node.mjs')
  }

  const { nodeEntries } = await import('../../ci/workspace-node.mjs')
  const files = nodeEntries(owner)

  assert.ok(files.includes('__tests__/production-smoke.test.mjs'))
  assert.ok(files.includes('__tests__/architecture-story.test.mjs'))
  assert.ok(
    !files.some((f) => f.includes('e2e') || f.includes('visual-output-paths'))
  )
  const policy = JSON.parse(
    readFileSync('scripts/ci/test-cadence.json', 'utf8')
  )
  const excluded = Object.values(policy.workspaces.manual).flat()

  assert.ok(!files.some((file) => excluded.includes(owner + '/' + file)))
  assert.throws(() => nodeEntries('../elsewhere'))
})
