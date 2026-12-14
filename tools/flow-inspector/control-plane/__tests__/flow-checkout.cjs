/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { execFileSync, spawnSync } = require('node:child_process')
const {
  document,
  directory
} = require('../../flow-files/__tests__/fixtures.cjs')
const { admitProject, criterionBinding } = require('../../flow-files/api.cjs')
const cli = path.resolve(__dirname, '../current-flows.cjs')
const file = 'apps/shop/flows/checkout.flow.json'

function checkout(t, prepare, beforeCommit) {
  const root = directory(t)

  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.invalid',
        ...args
      ],
      { cwd: root, encoding: 'utf8' }
    ).trim()

  const write = (name, value) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
    fs.writeFileSync(path.join(root, name), JSON.stringify(value))
  }

  const doc = document()
  const node = doc.definition.nodes[0]

  node.implementationRefs = ['src/cart/**']
  node.specRefs = ['order.md#checkout']
  node.criteria.unshift({ id: 'proof', title: 'Cart proof', kind: 'automated' })

  function record(
    doc,
    run,
    nodeId = 'review',
    documents = [doc],
    directory = path.dirname(file)
  ) {
    const { checkoutInputs } = require('../../flow-files/source-inputs.cjs')
    const inputs = checkoutInputs(root).inputs(directory, documents)
    const node = doc.definition.nodes.find((n) => n.id === nodeId)

    const observation = (criterion) => ({
      criterionId: criterion.id,
      nodeId,
      kind: criterion.kind,
      status: criterion.kind === 'manual' ? 'accepted' : 'passed',
      binding: criterionBinding(
        admitProject(documents, inputs),
        doc.flowId,
        nodeId,
        criterion.id
      ),
      actor: 'reviewer',
      summary: 'Confirmed checkout',
      at: '2026-10-17T00:00:0' + run + 'Z',
      ...(criterion.kind === 'manual'
        ? {}
        : { executionId: 'run-' + run, caseId: criterion.id })
    })

    doc.current.observations = doc.current.observations.filter(
      (o) => o.nodeId !== nodeId
    )
    for (const criterion of node.criteria) {
      doc.current.observations.push(observation(criterion))
    }

    doc.revision++
  }

  write(file, doc)
  write('apps/shop/flow-inspector.config.json', {
    schemaVersion: 1,
    projectId: 'example',
    flows: 'flows'
  })
  write('apps/shop/src/cart/price.ts', 1)
  write('apps/shop/order.md', 1)
  git('init', '-q')
  prepare?.(write, record)
  record(doc, 1)
  beforeCommit?.(doc, write, root)
  write(file, doc)
  git('add', '.')
  const base = git(
    'commit-tree',
    git('write-tree'),
    '-m',
    'Before checkout changes'
  )

  git('update-ref', 'HEAD', base)

  function run(inspect, plan = {}) {
    git(
      'add',
      'apps',
      ...['docs', 'tools', 'package.json'].filter((name) =>
        fs.existsSync(path.join(root, name))
      )
    )
    const integration = git(
      'commit-tree',
      git('write-tree'),
      '-p',
      base,
      '-m',
      'Candidate'
    )

    git('update-ref', 'HEAD', integration)
    const changedPaths = git('diff', '--name-only', base, integration)
      .split('\n')
      .filter(Boolean)

    const scope = {
      identity: { integration },
      relationshipMap: {
        executionPlan: {
          cadence: 'change',
          mode: 'incremental',
          changedPaths,
          ...plan
        },
        workspaceMatrix: [{ directory: 'apps/shop' }]
      }
    }

    write('ci-scope-evidence.json', scope)
    if (inspect) {
      return inspect(root, scope, base)
    }

    return spawnSync(process.execPath, [cli], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, CI_SCOPE_DIFF_BASE: base }
    })
  }

  return { root, doc, node, run, write, record }
}

const repairPlan =
  'docs/ai/tools/flow-inspector/plans/flow-inspector-owner-repair-plan.md'
const collector = 'tools/flow-inspector/control-plane/current-flows.cjs'

function collectHandoff(root, scope, base) {
  const output = path.join(root, 'out')

  fs.writeFileSync(output, '')
  const child = spawnSync(process.execPath, [cli, '--collect'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, CI_SCOPE_DIFF_BASE: base, GITHUB_OUTPUT: output }
  })

  assert.equal(child.status, 0, child.stderr)

  return fs.readFileSync(output, 'utf8').trim()
}

module.exports = { cli, file, checkout, collectHandoff, repairPlan, collector }
