import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { FRAMEWORK_RELEASE_PACKAGE_NAMES } from '../framework-release-packages.js'

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

const printed = new Map()

const readPlan = (script, args = []) => {
  const id = JSON.stringify([script, args])

  if (printed.has(id)) {
    return printed.get(id)
  }

  const result = spawnSync(process.execPath, [script, ...args, '--plan'], {
    cwd: repositoryRoot,
    encoding: 'utf8'
  })

  assert.equal(result.status, 0, result.stderr || result.stdout)

  printed.set(id, JSON.parse(result.stdout))

  return printed.get(id)
}

test('development and release artifact checks have separate entrypoints', () => {
  const { scripts } = JSON.parse(
    readFileSync(path.join(repositoryRoot, 'package.json'), 'utf8')
  )

  assert.equal(
    scripts['test:release-artifacts'],
    'node --test scripts/__tests__/release-template-artifacts.test.mjs'
  )
  const schedule = JSON.parse(
    readFileSync(
      path.join(repositoryRoot, 'scripts/ci/test-cadence.json'),
      'utf8'
    )
  )

  assert.ok(
    schedule.repository.release.includes(
      'scripts/__tests__/release-template-artifacts.test.mjs'
    )
  )
  const plan = readPlan('scripts/release-validate.js', ['--prod=asyra-design'])

  assert.ok(plan.includes('yarn test:release-artifacts'))
  assert.ok(
    plan.indexOf('yarn test:release-artifacts') >
      plan.indexOf('yarn release:app:check --prod=asyra-design')
  )
})

test('full release keeps Framework and create-app publication in ordered stages', () => {
  const plan = readPlan('scripts/release-full.js', ['--prod=asyra-design'])

  assert.deepEqual(plan, {
    framework: ['yarn release:framework'],
    createApp: ['yarn release:create-app --prod=asyra-design']
  })
})

test('Framework release publishes only validated Framework package artifacts', () => {
  const plan = readPlan('scripts/release-framework.js')

  assert.deepEqual(plan, {
    prepare: [
      'yarn release:validate --framework --preserve',
      'node scripts/framework-release-artifacts.js --prepare'
    ],
    publish: [
      'node scripts/publish-framework-release.js --validation=tmp/framework-release-validation.json'
    ],
    verify: [
      'yarn release:consumer:registry',
      'node scripts/framework-release-artifacts.js --record',
      'node scripts/framework-release-artifacts.js --cleanup'
    ]
  })
})

test('create-app release verifies the Framework registry and publishes only its CLI', () => {
  const plan = readPlan('scripts/release-create-app.js', [
    '--prod=asyra-design'
  ])

  assert.deepEqual(plan, {
    prepare: [
      'yarn release:consumer:registry',
      'yarn release:app --prod=asyra-design',
      'yarn release:validate --prod=asyra-design',
      'node scripts/create-app-release-artifacts.mjs --prod=asyra-design'
    ],
    publish: ['node scripts/publish-create-app.js --prod=asyra-design']
  })
})

test('release validation covers build, tests, dependencies, collaboration, and generated template', () => {
  const plan = readPlan('scripts/release-validate.js', ['--prod=asyra-design'])

  assert.deepEqual(plan, [
    'yarn install --immutable',
    'yarn security:audit',
    'yarn gen:turbo:check',
    'yarn clean',
    'yarn react:build',
    'yarn lint',
    'node --test scripts/__tests__/app-delivery.test.mjs',
    'yarn turbo run test:ci --filter=@asyra/asyra-design... --concurrency=1',
    'yarn deps:validate',
    'yarn workspace @asyra/asyra-design test:e2e:collaboration',
    'yarn release:app:check --prod=asyra-design',
    'yarn test:release-artifacts',
    'yarn release:app:build --prod=asyra-design --prebuilt'
  ])
})

test('Framework release validation runs the full allowlist without App or SDK workspaces', () => {
  const plan = readPlan('scripts/release-validate.js', ['--framework'])
  const names = FRAMEWORK_RELEASE_PACKAGE_NAMES
  const dirs = names.map((name) => 'packages/' + name.split('/')[1])
  const commands = plan.filter((command) =>
    command.startsWith('yarn turbo run ')
  )

  assert.deepEqual(
    commands.map((command) => command.split(' ').slice(3, -1)),
    [
      names.map((name) => name + '#clean'),
      names.map((name) => name + '#build:' + name.split('/')[1]),
      names.map((name) => name + '#test:ci')
    ]
  )
  assert.ok(commands.every((command) => command.endsWith('--concurrency=2')))
  assert.ok(plan.includes('yarn eslint ' + dirs.join(' ')))
  for (const shared of [
    'yarn install --immutable',
    'yarn security:audit',
    'yarn gen:turbo:check',
    'yarn deps:validate',
    'yarn release:records'
  ]) {
    assert.ok(plan.includes(shared), shared)
  }

  assert.doesNotMatch(
    plan.join('\n'),
    /yarn (?:clean|react:build|lint|test:workspaces:ci|release:sdk|release:app)|sdk\/|apps\//u
  )
  assert.deepEqual(
    readPlan('scripts/release-validate.js', ['--framework', '--preserve']),
    plan
  )
})

test('public release uses the shared direct-dependency security gate', () => {
  const manifest = JSON.parse(
    readFileSync(path.join(repositoryRoot, 'package.json'), 'utf8')
  )
  const plan = readPlan('scripts/release-validate.js', ['--framework'])

  assert.equal(
    manifest.scripts['security:audit'],
    'node scripts/security-audit.mjs'
  )
  assert.equal(plan.filter((step) => step === 'yarn security:audit').length, 1)
})
