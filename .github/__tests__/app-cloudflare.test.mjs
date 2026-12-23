import { currentRevision } from './workflow-programs.mjs'
import { blocking, condition, admission } from './workflow-values.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import {
  DEPLOYMENT_APPS,
  writeMatrix
} from '../../scripts/cloudflare-targets.mjs'
import { URL } from 'node:url'

const temporaryRoot = path.resolve(import.meta.dirname, '../../tmp')

mkdirSync(temporaryRoot, { recursive: true })
const require = createRequire(import.meta.url)
const { load } = require('js-yaml')
const source = readFileSync(
  new URL('../workflows/cloudflare-app-delivery.yml', import.meta.url),
  'utf8'
)
const workflow = load(source)

test('deployment tooling resolves its own npm root instead of the Yarn repository', () => {
  const root = mkdtempSync(path.join(temporaryRoot, 'cloudflare-cli-test-'))

  try {
    writeFileSync(path.join(root, 'package.json'), '{"private":true}')
    mkdirSync(path.join(root, 'bin'))
    writeFileSync(path.join(root, 'bin/gh'), '#!/bin/sh\nprintf test-sha', {
      mode: 0o755
    })
    const prepare = workflow.jobs.publish.steps.find(
      (step) => step.id === 'current'
    )

    assert.ok(currentRevision(prepare.run))
    execFileSync('bash', ['-c', prepare.run], {
      cwd: root,
      env: {
        ...process.env,
        PATH: `${path.join(root, 'bin')}${path.delimiter}${process.env.PATH}`,
        GH_REPO: 'fixture/site',
        SOURCE_SHA: 'test-sha',
        GITHUB_OUTPUT: path.join(root, 'output'),
        GITHUB_STEP_SUMMARY: path.join(root, 'summary')
      }
    })
    const deploy = workflow.jobs.publish.steps.find(
      (step) => step.id === 'deploy'
    )
    const toolRoot = path.join(root, deploy.with.workingDirectory)

    assert.equal(
      execFileSync('npm', ['prefix'], {
        cwd: toolRoot,
        encoding: 'utf8'
      }).trim(),
      toolRoot
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('production admission allows only explicit manual dispatch on upstream main', () => {
  const evaluate = admission(workflow.jobs.build.if)

  const valid = {
    repository_id: '893098287',
    ref: 'refs/heads/main',
    event_name: 'workflow_dispatch',
    event: {}
  }

  assert.equal(evaluate(valid), true)
  assert.equal(evaluate({ ...valid, event_name: 'workflow_dispatch' }), true)
  assert.equal(evaluate({ ...valid, repository_id: '1' }), false)
  assert.equal(evaluate({ ...valid, ref: 'refs/heads/feature' }), false)
  for (const event_name of [
    'push',
    'schedule',
    'pull_request',
    'pull_request_target',
    'workflow_run',
    'repository_dispatch'
  ]) {
    assert.equal(evaluate({ ...valid, event_name }), false)
  }

  assert.deepEqual(Object.keys(workflow.on), ['workflow_call'])
  assert.deepEqual(workflow.on.workflow_call.inputs, {
    target: { required: true, type: 'string' }
  })
  assert.equal(workflow.jobs.build.env.TARGET, '${{ inputs.target }}')
  assert.equal(workflow.env.SOURCE_SHA, '${{ github.sha }}')
})

test('only tested static artifacts reach selected main-only publication jobs', () => {
  const build = workflow.jobs.build
  const publish = workflow.jobs.publish

  assert.equal(publish.needs, 'build')
  assert.equal(publish.environment.name, 'website-production')
  assert.equal(workflow.concurrency['cancel-in-progress'], false)
  assert.doesNotMatch(JSON.stringify(build), /secrets\.|environment/)
  assert.equal(workflow.env.VITE_COLLABORATION_WS_URL, '')
  const upload = build.steps.find((step) =>
    step.uses?.startsWith('actions/upload-artifact@')
  )
  const download = publish.steps.find((step) =>
    step.uses?.startsWith('actions/download-artifact@')
  )

  assert.equal(upload.with.name, download.with.name)
  assert.equal(upload.with.path, 'tmp/cloudflare-apps/')
  assert.equal(download.with['run-id'], undefined)
  const prepare = build.steps.findIndex((step) =>
    step.run?.includes('app-cloudflare.mjs prepare')
  )
  const browser = build.steps.findIndex((step) =>
    step.run?.includes('app-cloudflare.mjs test')
  )

  assert.ok(prepare > 0 && browser > prepare)
  const deploy = publish.steps.find((step) => step.id === 'deploy')

  assert.equal(condition(deploy.if), "steps.current.outputs.publish == 'true'")
  assert.equal(deploy.with.wranglerVersion, '4.149.0')
  assert.match(deploy.with.command, /--branch=main --commit-hash=/)
  assert.equal(
    publish.strategy.matrix,
    '${{ fromJSON(needs.build.outputs.matrix) }}'
  )
  assert.equal(build.outputs.matrix, '${{ steps.plan.outputs.matrix }}')
  assert.equal(publish.environment.url, '${{ matrix.origin }}')
  assert.deepEqual(
    build.steps
      .filter((step) => step.run?.startsWith('node scripts/app-cloudflare.mjs'))
      .map((step) => step.run),
    ['matrix', 'build', 'prepare', 'test'].map(
      (mode) => 'node scripts/app-cloudflare.mjs ' + mode + ' "$TARGET"'
    )
  )
  assert.ok(
    publish.steps.some((step) =>
      step.run?.includes('app-cloudflare.mjs verify')
    )
  )
  for (const job of Object.values(workflow.jobs)) {
    for (const step of job.steps) {
      if (step.uses) {
        assert.match(step.uses, /@[a-f0-9]{40}$/)
      }

      if (step.uses?.startsWith('actions/checkout@')) {
        assert.equal(step.with.ref, '${{ env.SOURCE_SHA }}')
        assert.equal(step.with['persist-credentials'], false)
      }
    }
  }
})

test('publication waits for its own successful validation and keeps dependency auditing', () => {
  assert.equal(workflow.jobs.publish.needs, 'build')
  assert.equal(workflow.jobs.publish.if, undefined)
  blocking(workflow.jobs.build, 'build')
  for (const step of workflow.jobs.build.steps) {
    blocking(step, 'build step')
  }

  assert.ok(
    workflow.jobs.build.steps.some((step) =>
      step.run?.includes('yarn security:audit')
    )
  )
})

test('an obsolete source cannot enable upload or create a deployment tool directory', () => {
  const root = mkdtempSync(
    path.join(temporaryRoot, 'cloudflare-obsolete-test-')
  )

  try {
    mkdirSync(path.join(root, 'bin'))
    writeFileSync(path.join(root, 'bin/gh'), '#!/bin/sh\nprintf newer-main', {
      mode: 0o755
    })
    const prepare = workflow.jobs.publish.steps.find(
      (step) => step.id === 'current'
    )

    assert.ok(currentRevision(prepare.run))
    execFileSync('bash', ['-c', prepare.run], {
      cwd: root,
      env: {
        ...process.env,
        PATH: `${path.join(root, 'bin')}${path.delimiter}${process.env.PATH}`,
        GH_REPO: 'fixture/site',
        SOURCE_SHA: 'older-main',
        GITHUB_OUTPUT: path.join(root, 'output'),
        GITHUB_STEP_SUMMARY: path.join(root, 'summary')
      }
    })
    assert.match(
      readFileSync(path.join(root, 'summary'), 'utf8'),
      /Skipped: main advanced/
    )
    assert.throws(() => readFileSync(path.join(root, 'output')), {
      code: 'ENOENT'
    })
    assert.throws(
      () => readFileSync(path.join(root, 'tmp/cloudflare-cli/package.json')),
      { code: 'ENOENT' }
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('release guidance binds the downloaded candidate before Cloudflare mutation', () => {
  const steps = workflow.jobs.publish.steps
  const download = steps.findIndex((step) =>
    step.uses?.startsWith('actions/download-artifact@')
  )
  const prepare = steps.findIndex((step) =>
    step.run?.includes('cloudflare-release-guidance.mjs prepare')
  )
  const admission = steps.findIndex((step) =>
    step.run?.includes('cloudflare-release-guidance.mjs check')
  )
  const deploy = steps.findIndex((step) => step.id === 'deploy')

  assert.ok(
    download >= 0 &&
      prepare > download &&
      admission > prepare &&
      deploy > admission
  )
  assert.equal(
    condition(steps[admission].if),
    "steps.current.outputs.publish == 'true'"
  )
  const result = steps.find((step) =>
    step.run?.includes('cloudflare-release-guidance.mjs record')
  )

  assert.ok(condition(result.if).startsWith('always()'))
  assert.equal(result.env.VERIFY_OUTCOME, '${{ steps.verify.outcome }}')
  assert.ok(
    steps.some((step) => step.with?.path?.endsWith('.json.result.json.*.json'))
  )
  assert.ok(
    workflow.jobs.build.steps.every(
      (step) => !JSON.stringify(step).includes('secrets.CLOUDFLARE')
    )
  )
})

test('Cloudflare retries restore a frozen candidate and retain it before mutation', () => {
  const steps = workflow.jobs.publish.steps
  const restore = steps.findIndex((step) =>
    step.run?.includes('cloudflare-release-guidance.mjs restore')
  )
  const prepare = steps.findIndex((step) =>
    step.run?.includes('cloudflare-release-guidance.mjs prepare')
  )
  const checkpoint = steps.findIndex(
    (step) => step.id === 'guidance-checkpoint'
  )
  const mutation = steps.findIndex(
    (step) => step.run?.includes('ensure-project') || step.id === 'deploy'
  )

  assert.ok(
    restore >= 0 &&
      prepare > restore &&
      checkpoint > prepare &&
      mutation > checkpoint
  )
  const inputs = steps[checkpoint].with

  if (Object.hasOwn(inputs, 'overwrite')) {
    assert.ok(inputs.overwrite === false || inputs.overwrite === 'false')
  }

  for (const step of steps.filter((step) =>
    step.with?.name?.startsWith('release-guidance-')
  )) {
    assert.equal(step.with['retention-days'], undefined)
  }

  assert.equal(steps[checkpoint].with['if-no-files-found'], 'error')
  assert.ok(
    condition(steps[checkpoint].if).includes(
      "steps.guidance-restore.outputs.candidate-retained != 'true'"
    )
  )
  assert.equal(steps[restore].id, 'guidance-restore')
  assert.equal(steps[restore].env.GH_TOKEN, '${{ github.token }}')
  assert.equal(workflow.jobs.publish.permissions.actions, 'read')

  assert.ok(
    steps.some((step) =>
      step.with?.name?.includes('-result-${{ github.run_attempt }}')
    )
  )
})

test('manual Pages entry points pin exactly one target or explicitly select all hosted Apps', async () => {
  for (const [name, target] of [
    ['app', 'all'],
    ['design', 'asyra-design'],
    ['fieldscope', 'asyra-fieldscope'],
    ['sim', 'asyra-sim'],
    ['bim', 'asyra-bim']
  ]) {
    const file = new URL(
      '../workflows/' + name + '-cloudflare.yml',
      import.meta.url
    )
    const entry = load(readFileSync(file, 'utf8'))

    assert.deepEqual(entry.on, { workflow_dispatch: null })
    assert.deepEqual(Object.keys(entry.jobs), ['delivery'])
    const caller = entry.jobs.delivery

    assert.equal(caller.uses, './.github/workflows/cloudflare-app-delivery.yml')
    assert.deepEqual(caller.with, { target })
    const expected = DEPLOYMENT_APPS.filter(
      (app) => target === 'all' || app.id === target
    )

    if (target !== 'all') {
      assert.equal(expected.length, 1)
      assert.equal(expected[0].workflow, name + '-cloudflare.yml')
    }

    const directory = mkdtempSync(
      path.join(temporaryRoot, 'cloudflare-matrix-')
    )
    const output = path.join(directory, 'output')

    try {
      await writeMatrix(caller.with.target, output)
      const matrix = readFileSync(output, 'utf8').trim()

      assert.ok(matrix.startsWith('matrix='))
      assert.deepEqual(JSON.parse(matrix.slice(7)), {
        include: expected.map(({ id, project, origin }) => ({
          app: id,
          project,
          origin
        }))
      })
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }

    assert.deepEqual(Object.keys(caller.secrets), ['CLOUDFLARE_API_TOKEN'])
    assert.deepEqual(entry.permissions, { contents: 'read', actions: 'read' })
  }
})
