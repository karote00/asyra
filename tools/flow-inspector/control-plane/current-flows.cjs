/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const {
  openProject,
  resolveProject,
  gateSummary
} = require('../flow-files/api.cjs')
const { selector } = require('../flow-files/adapters.cjs')
const { safePath } = require('./snapshot.cjs')

function projects(root, files) {
  const directories = new Map()

  for (const file of files) {
    if (file.endsWith('.flow.json')) {
      directories.set(path.dirname(file), { root })
    }
  }

  for (const file of files.filter((name) =>
    name.endsWith('flow-inspector.config.json')
  )) {
    const project = resolveProject(safePath(root, file))
    const dir = path.relative(root, project.directory)

    if (!directories.has(dir)) {
      throw new Error(file + ': No tracked flow documents')
    }

    directories.set(dir, project)
  }

  return directories
}

function inputIndex(changes) {
  const paths = new Set()

  for (const file of changes) {
    let current = file

    while (current !== '.' && !paths.has(current)) {
      paths.add(current)
      current = path.posix.dirname(current)
    }
  }

  return paths
}

function declaredInputs(node, project) {
  const refs = [
    ...node.specRefs,
    ...node.implementationRefs,
    ...node.actions.flatMap((action) => action.inputs ?? [])
  ]

  for (const criterion of node.criteria) {
    const test = selector(project.root, criterion.selector)

    if (test) {
      refs.push(test.file, test.config)
    }
  }

  return [
    ...new Set(
      refs
        .map((ref) => ref.split('#')[0].replace(/\/(?:\*\*)?$/, ''))
        .filter(Boolean)
        .map((pattern) => path.posix.join(project.prefix, pattern))
    )
  ]
}

function matches(inputs, pattern) {
  if (inputs.has(pattern)) {
    return true
  }

  if (!['*', '?', '{', '['].some((token) => pattern.includes(token))) {
    return false
  }

  return inputs.values().some((file) => path.posix.matchesGlob(file, pattern))
}

// Old results can disqualify a replay. They can never supply acceptance.
function checkEvidence(flow, previous, touched, blockers) {
  const prior = new Map(
    previous?.current.observations.map((o) => [
      o.nodeId + '/' + o.criterionId,
      o
    ])
  )

  for (const node of [...flow.nodes, flow.integration]) {
    if (node.status === 'excluded') {
      continue
    }

    for (const criterion of node.criteria) {
      const key = node.id + '/' + criterion.id
      const label = flow.id + '/' + key
      const old = prior.get(key)

      if (!criterion.satisfied) {
        if (flow.status !== 'done') {
          blockers.push(label + ' - ' + criterion.status)
        }

        continue
      }

      if (
        !old ||
        (!touched.has(node.id) && old.binding === criterion.binding)
      ) {
        continue
      }

      const result = criterion.observation
      const reused =
        result.kind === 'automated'
          ? old.executionId === result.executionId
          : !(Date.parse(result.at) > Date.parse(old.at))

      if (reused) {
        blockers.push(label + ' - reused evidence after input change')
      }
    }
  }
}

function unsubmitted(current) {
  return (
    !current.observations.length &&
    !current.progress.length &&
    !current.warnings.length &&
    !current.sources.length
  )
}

function checkProject(snapshot, project, directory, inputs, previous, result) {
  const gate = gateSummary(snapshot)
  const selected = new Map()
  const references = new Map()

  for (const doc of snapshot.documents) {
    const file = path.join(directory, snapshot.files[doc.flowId])
    const touched = new Set()
    let scheduled = inputs.full || inputs.inWorkspace(file)

    for (const node of doc.definition.nodes) {
      const refs = declaredInputs(node, project)

      references.set(node, refs)
      // Scheduling a regression does not itself invalidate a recorded observation.
      scheduled ||= refs.some(inputs.inWorkspace)
      if (refs.some((pattern) => matches(inputs.changed, pattern))) {
        touched.add(node.id)
      }
    }

    if (
      scheduled ||
      inputs.changed.has(file) ||
      touched.size ||
      inputs.changed.has(project.config)
    ) {
      selected.set(doc.flowId, touched)
    }
  }

  // Include consumers in this directory even if their own JSON did not change.
  for (const id of selected.keys()) {
    for (const doc of snapshot.documents) {
      if (
        !selected.has(doc.flowId) &&
        doc.definition.nodes.some((n) =>
          n.dependsOn.some((ref) => ref.flowId === id)
        )
      ) {
        selected.set(doc.flowId, new Set())
      }
    }
  }

  for (const [id, touched] of selected) {
    const file = path.join(directory, snapshot.files[id])
    const doc = snapshot.documents.find((d) => d.flowId === id)
    const flow = snapshot.evaluation.flows.find((f) => f.id === id)
    const prior = previous(file)
    const status = gate.flows.find((f) => f.id === id).status

    // A design with no submitted observations has no acceptance to carry forward.
    if (
      unsubmitted(doc.current) &&
      (!prior || unsubmitted(prior.current)) &&
      (!touched.size ||
        [...doc.definition.nodes, doc.definition].every((n) =>
          n.criteria.every((c) => c.kind === 'manual')
        ))
    ) {
      result.planned.push(file)
      continue
    }

    if (status !== 'done') {
      result.blockers.push(file + ' - ' + status)
    }

    const start = result.blockers.length

    for (const node of doc.definition.nodes) {
      if (node.applicable === false) {
        continue
      }

      for (const ref of references.get(node)) {
        if (!matches(inputs.tracked, ref)) {
          result.blockers.push(id + '/' + node.id + ' - missing input ' + ref)
        }
      }
    }

    checkEvidence(flow, prior, touched, result.blockers)
    result.checked.push({
      file,
      id,
      status:
        status === 'done' && result.blockers.length > start ? 'stale' : status
    })
  }
}

function assessCurrentFlows(root, scope, base, onWork) {
  const git = (...args) =>
    execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024
    })

  const { executionPlan, workspaceMatrix } = scope.relationshipMap
  const { changedPaths: changes, cadence, mode } = executionPlan

  if (
    !['incremental', 'full'].includes(mode) ||
    !Array.isArray(changes) ||
    changes.some(
      (file) =>
        typeof file !== 'string' ||
        !file ||
        path.isAbsolute(file) ||
        file.split('/').includes('..')
    ) ||
    !/^[a-f0-9]{40}$/.test(base) ||
    scope.identity.integration !== git('rev-parse', 'HEAD').trim()
  ) {
    throw new Error('Invalid flow CI scope or checkout')
  }

  const tracked = git('ls-files', '-z').split('\0').filter(Boolean)
  const files = tracked.filter(
    (file) =>
      (file.endsWith('.flow.json') ||
        file.endsWith('flow-inspector.config.json')) &&
      !file.startsWith('tools/flow-inspector/flow-files/examples/') &&
      !/^create-app\/[^/]+\/template\//.test(file)
  )

  const previous = (file) => {
    if (scope.identity.integration === base && !changes.length) {
      return null
    }

    if (!git('ls-tree', '-z', '--name-only', base, '--', file)) {
      return null
    }

    return JSON.parse(git('cat-file', 'blob', base + ':' + file))
  }

  const result = { checked: [], planned: [], blockers: [] }
  const owners =
    cadence === 'daily' ? workspaceMatrix.map(({ directory }) => directory) : []
  const inputs = {
    changed: inputIndex(changes),
    tracked: inputIndex(tracked),
    full: mode === 'full',

    inWorkspace: (file) =>
      owners.some(
        (directory) => file === directory || file.startsWith(directory + '/')
      )
  }

  for (const [directory, project] of projects(root, files)) {
    const snapshot = openProject(
      directory === '.' ? root : safePath(root, directory),
      { onWork }
    ).snapshot()

    if (
      project.projectId &&
      project.projectId !== snapshot.evaluation.projectId
    ) {
      throw new Error(directory + ': Wrong project identity')
    }

    const prefix = path.relative(root, project.root)
    const config = project.config && path.relative(root, project.config)

    checkProject(
      snapshot,
      { ...project, prefix, config },
      directory,
      inputs,
      previous,
      result
    )
  }

  return result
}

if (require.main === module) {
  const scope = JSON.parse(fs.readFileSync('ci-scope-evidence.json', 'utf8'))
  const result = assessCurrentFlows(
    process.cwd(),
    scope,
    process.env.CI_SCOPE_DIFF_BASE
  )

  console.log(JSON.stringify(result, null, 2))
  if (process.argv[2] === '--collect') {
    // Keep the test producers runnable. The required aggregate enforces this outcome.
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      'result=' + (result.blockers.length ? 'failure' : 'success') + '\n'
    )
  } else if (result.blockers.length) {
    process.exitCode = 1
  }
}

module.exports = { assessCurrentFlows }
