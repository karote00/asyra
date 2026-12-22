import { condition } from '../../../.github/__tests__/workflow-values.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, statSync } from 'node:fs'
import yaml from 'js-yaml'
import { visualReviewExamples } from '../../visual-review-examples.mjs'
import { runVerification } from '../../production-artifact-verification.mjs'

const workflow = (name) =>
  yaml.load(readFileSync('.github/workflows/' + name + '.yml', 'utf8'))

test('visual review skill examples point to real specs without starting a browser', () => {
  const guide = readFileSync(
    '.agents/skills/app-visual-review-sync/SKILL.md',
    'utf8'
  )

  for (const { workspace, spec } of visualReviewExamples(guide)) {
    const app = workspace.slice('@asyra/'.length)
    const manifest = JSON.parse(
      readFileSync(`apps/${app}/package.json`, 'utf8')
    )

    assert.equal(manifest.name, `@asyra/${app}`)
    assert.ok(statSync(`apps/${app}/${spec}`).isFile(), spec)
  }
})

test('main cannot enter change CI, scheduled CI or any PR forwarder', () => {
  const ci = workflow('main')

  assert.equal(ci.on.push, undefined)
  assert.equal(ci.jobs['post-merge-integration'], undefined)
  const main = workflow('main-integration')

  assert.deepEqual(main.on, { push: { branches: ['main'] } })
  assert.equal(main.concurrency['cancel-in-progress'], false)
  assert.deepEqual(Object.keys(main.jobs), [
    'scope',
    'post-merge-integration',
    'checkpoint'
  ])
  const { scope, 'post-merge-integration': post } = main.jobs

  assert.deepEqual(
    scope.steps.filter((step) => step.run).map((step) => step.run),
    ['node scripts/ci/main-integration.mjs']
  )
  assert.deepEqual(
    scope.steps
      .filter((step) => step.uses)
      .map((step) => step.uses.split('@')[0]),
    ['actions/checkout', 'actions/setup-node', 'actions/upload-artifact']
  )
  const upload = scope.steps.at(-1)

  assert.equal(upload.with.name, 'source-main-${{ github.run_attempt }}')
  assert.equal(upload.with.path, 'tmp/integration/materials.gz')
  assert.equal(upload.with['if-no-files-found'], 'error')

  const version = scope.steps.find((step) =>
    step.uses?.startsWith('actions/setup-node@')
  ).with['node-version']

  assert.match(version, /^24\.\d+\.\d+$/)
  assert.equal(version, ci.env.SOURCE_NODE)
  assert.equal(post.uses, './.github/workflows/production-artifacts.yml')
  assert.equal(post.with.bim_artifact, 'smoke')
  assert.match(condition(post.if), /post_merge_apps != '\[\]'/)
  assert.match(post.with.apps, /needs.scope.outputs.post_merge_apps/)
  assert.deepEqual(main.jobs.checkpoint.needs, [
    'scope',
    'post-merge-integration'
  ])
  assert.match(main.jobs.checkpoint.if, /!cancelled\(\)/)
  const artifact = workflow('production-artifacts')

  assert.deepEqual(Object.keys(artifact.jobs), ['production-artifact-tests'])
  const steps = artifact.jobs['production-artifact-tests'].steps

  assert.deepEqual(
    steps
      .filter(
        (step) => !condition(step.if)?.includes("github.event_name != 'push'")
      )
      .flatMap((s) => s.run ?? []),
    [
      'corepack enable && yarn set version 4.3.1',
      'yarn install --immutable',
      'node scripts/production-artifact-verification.mjs build',
      'node scripts/production-artifact-verification.mjs test'
    ]
  )
})

test('a post-merge build never repeats graph checks or Design typecheck', () => {
  const commands = []

  for (const mode of ['build', 'test']) {
    runVerification(
      mode,
      '["asyra-design"]',
      (command, args) => {
        commands.push([command, ...args])

        return { status: 0 }
      },
      { integration: true }
    )
  }

  assert.equal(commands.length, 2)
  assert.deepEqual(commands[0], [
    'yarn',
    'turbo',
    'run',
    '@asyra/asyra-design#react:build',
    '--concurrency=2'
  ])
  assert.ok(commands[1].includes('--test-name-pattern=^(Design) production '))
})

test('only the static Design build overrides the developer collaboration endpoint', () => {
  const key = 'VITE_COLLABORATION_WS_URL'
  const original = process.env.VITE_COLLABORATION_WS_URL
  const developer = 'ws://localhost:4210/collaboration'

  try {
    process.env.VITE_COLLABORATION_WS_URL = developer
    for (const apps of [
      ['asyra-design'],
      ['asyra-sim'],
      ['asyra-design', 'asyra-bim']
    ]) {
      const calls = []

      runVerification(
        'build',
        JSON.stringify(apps),
        (command, args, options) => {
          const value = (options.env ?? process.env)[key]

          calls.push([command, args[0], value])

          return { status: 0 }
        }
      )
      assert.equal(calls[0][1], 'turbo')
      assert.equal(
        calls[0][2].trim(),
        apps.includes('asyra-design') ? '' : developer
      )
      assert.ok(calls.slice(1).every((row) => row[2] === developer))
      assert.equal(process.env.VITE_COLLABORATION_WS_URL, developer)
    }
  } finally {
    if (original === undefined) {
      delete process.env.VITE_COLLABORATION_WS_URL
    } else {
      process.env.VITE_COLLABORATION_WS_URL = original
    }
  }
})
