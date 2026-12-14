/* eslint-disable @typescript-eslint/no-require-imports */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const yaml = require('js-yaml')
const root = path.resolve(__dirname, '../..')

test('every workflow has an entry, resolves its called workflows and keeps deployments explicit', () => {
  const folder = path.join(root, '.github/workflows')
  const names = fs.readdirSync(folder).filter((n) => /\.ya?ml$/.test(n))
  const routes = new Map(
    names.map((n) => [
      n,
      yaml.load(fs.readFileSync(path.join(folder, n), 'utf8'))
    ])
  )

  for (const [name, w] of routes) {
    assert.ok(Object.keys(w.on).length, name)
    if (name.includes('cloudflare')) {
      assert.ok(!('pull_request' in w.on) && !('push' in w.on), name)
    }

    for (const job of Object.values(w.jobs)) {
      if (job.uses?.startsWith('./.github/workflows/')) {
        const target = routes.get(path.basename(job.uses))

        assert.ok(target && Object.hasOwn(target.on, 'workflow_call'), name)
      }
    }
  }

  const main = routes.get('main.yml')

  for (const cadence of ['daily', 'weekly']) {
    const { jobs } = routes.get(cadence + '.yml')

    assert.equal(jobs.validate.with.cadence, cadence)
    assert.equal(jobs.validate.uses, './.github/workflows/main.yml')
  }

  const integration = routes.get('main-integration.yml')

  assert.deepEqual(integration.on, { push: { branches: ['main'] } })
  assert.equal(main.on.push, undefined)
  assert.ok(main.on.pull_request.types.includes('synchronize'))
  assert.ok(
    main.on.workflow_dispatch.inputs.cadence.options.includes('release')
  )
  assert.equal(integration.jobs.scope.permissions.actions, 'read')
  const collect = main.jobs.validate.steps.find(
    (step) => step.env?.CI_DIFF_BASE
  )

  assert.match(collect.env.CI_DIFF_BASE, /github.event.pull_request.base.sha/)
  assert.match(collect.env.CI_PULL_REQUEST, /github.event.pull_request.number/)
  assert.equal(collect.run, 'node scripts/ci/workflow-results.cjs aggregate')
})

test('scheduled validation covers all assigned product workspaces', async () => {
  const { classifyChanges, readWorkspaceManifests } =
    await import('../ci-scope.mjs')
  const manifests = readWorkspaceManifests(root)

  for (const cadence of ['daily', 'weekly', 'release', 'full']) {
    const { relationshipMap, workspaceMatrix } = classifyChanges(
      [],
      manifests,
      manifests,
      new Map(),
      new Map(),
      undefined,
      undefined,
      { cadence }
    )

    assert.ok(workspaceMatrix.length > 0)
    assert.deepEqual(
      workspaceMatrix.map((w) => w.directory).sort(),
      relationshipMap.workspaceGraph
        .filter(
          (w) =>
            !w.contentOnly &&
            (cadence !== 'daily' ||
              /^(apps|sdk)\//.test(w.directory) ||
              w.directory === 'packages/preset')
        )
        .map((w) => w.directory)
        .sort()
    )
  }
})

test('actual plan selections are repeatable for the same PR source, with transitive consumers', async () => {
  const { classifyChanges, readWorkspaceManifests } =
    await import('../ci-scope.mjs')
  const {
    validationRecord,
    compareValidation
  } = require('../ci/validation-parity.cjs')
  const manifests = readWorkspaceManifests(root)

  const record = (paths, run) => {
    const scope = classifyChanges(paths, manifests)

    assert.deepEqual(scope.unknownPaths, [])

    return validationRecord(
      {
        ...scope,
        identity: { run },
        source: {
          base: 'a',
          tree: 'b'
        }
      },
      { status: 'passed', blockers: [] }
    )
  }

  const paths = ['packages/core/src/index.ts', '.github/workflows/main.yml']
  const pr = record(paths, '1')

  assert.equal(compareValidation(pr, record(paths, '2')).reason, 'equivalent')
  assert.ok(Object.keys(pr.selection).some((n) => n.startsWith('apps/')))
  assert.equal(
    compareValidation(pr, record(['.github/workflows/main.yml'], '3')).reason,
    'selection-drift'
  )
})
