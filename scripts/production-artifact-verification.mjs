import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { ARTIFACT_APPS } from './production-artifact-targets.mjs'

// Verification owns build tasks and browser cases; public IDs belong to the artifact registry.
const verification = {
  'asyra-bim': { task: '@asyra/asyra-bim#build:asyra-bim', title: 'BIM' },
  'asyra-sim': {
    task: '@asyra/asyra-sim#react:build',
    title: 'Sim',
    cases: 2
  },
  'asyra-design': {
    task: '@asyra/asyra-design#react:build',
    title: 'Design'
  },
  'asyra-fieldscope': {
    task: '@asyra/asyra-fieldscope#react:build',
    title: 'Asyra FieldScope'
  },
  'asyra-framework': {
    task: '@asyra/asyra-framework-site#build:asyra-framework-site',
    title: 'Website'
  }
}

// A developer .env can define the live socket. Supply a nonempty value so
// build tools preserve the override. Design trims it to an offline endpoint.
export function artifactBuildEnvironment(tasks, env = process.env) {
  return tasks.includes(verification['asyra-design'].task)
    ? { ...env, VITE_COLLABORATION_WS_URL: ' ' }
    : env
}

export function expectedArtifactCases(ids) {
  assert.ok(
    Array.isArray(ids) && ids.length && new Set(ids).size === ids.length
  )

  return new Map(
    ids.map((id) => {
      assert.ok(Object.hasOwn(verification, id), 'Unknown artifact owner')
      const { title, cases = 1 } = verification[id]

      return [title, cases]
    })
  )
}

export function runVerification(
  mode,
  input,
  execute = spawnSync,
  { checkGraph = false, integration = false } = {}
) {
  assert.ok(input, 'Expected selected Apps')
  assert.ok(['build', 'test'].includes(mode), 'Unknown verification mode')
  const apps = JSON.parse(input)

  assert.ok(Array.isArray(apps) && apps.length > 0, 'Expected selected Apps')
  assert.equal(new Set(apps).size, apps.length, 'Duplicate App selection')
  for (const id of apps) {
    assert.ok(
      ARTIFACT_APPS.some((app) => app.id === id),
      'Unknown App selection'
    )
  }

  // Canonical order makes one Turbo graph share dependency work across Apps.
  const selected = ARTIFACT_APPS.filter((app) => apps.includes(app.id))

  // A scoped workflow delegates graph validation to the shared plan.
  runArtifactTasks(mode, selected, execute, { checkGraph, integration })
}

// The CI selector and Pages publication have separate admission registries.
export function runArtifactTasks(
  mode,
  selected,
  execute = spawnSync,
  { checkGraph = true, integration = false } = {}
) {
  assert.ok(['build', 'test'].includes(mode), 'Unknown verification mode')
  assert.ok(
    selected.length &&
      selected.every(({ id }) => Object.hasOwn(verification, id)),
    'Missing artifact verification contract'
  )
  const commands =
    mode === 'build'
      ? [
          ...(checkGraph ? [['yarn', ['gen:turbo:check']]] : []),
          [
            'yarn',
            [
              'turbo',
              'run',
              ...selected.map((app) => verification[app.id].task),
              '--concurrency=2'
            ]
          ],
          ...(!integration && selected.some(({ id }) => id === 'asyra-design')
            ? [['yarn', ['workspace', '@asyra/asyra-design', 'typecheck']]]
            : [])
        ]
      : [
          [
            process.execPath,
            [
              '--test',
              '--test-concurrency=1',
              '--test-reporter=spec',
              '--test-reporter-destination=stdout',
              '--test-reporter=./scripts/production-artifact-reporter.mjs',
              '--test-reporter-destination=stderr',
              `--test-name-pattern=^(${selected.map((app) => verification[app.id].title).join('|')}) production `,
              'scripts/__tests__/production-artifacts.browser.test.mjs'
            ]
          ]
        ]

  for (const [command, args] of commands) {
    const options = { stdio: 'inherit' }

    if (mode === 'build' && args[0] === 'turbo') {
      options.env = artifactBuildEnvironment(args)
    }

    if (mode === 'test') {
      options.env = {
        ...process.env,
        ARTIFACT_APPS: JSON.stringify(selected.map(({ id }) => id))
      }
    }

    const result = execute(command, args, options)

    assert.equal(
      result.status,
      0,
      `Verification failed: ${command} ${args.join(' ')} (${result.signal || result.error?.message || result.status})`
    )
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
    throw new Error('Pull requests cannot execute browser checks')
  }

  if (process.env.GITHUB_EVENT_NAME === 'push') {
    assert.equal(
      process.env.BIM_ARTIFACT,
      'smoke',
      'Main integration requires smoke mode'
    )
  }

  runVerification(process.argv[2], process.env.ARTIFACT_APPS, spawnSync, {
    integration: process.env.GITHUB_EVENT_NAME === 'push',
    checkGraph: process.env.GITHUB_ACTIONS !== 'true'
  })
}
