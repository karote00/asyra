import { createHash } from 'node:crypto'
import { ARTIFACT_APPS } from '../production-artifact-targets.mjs'
import { testCadence, bimArtifact } from '../ci-cadence.mjs'
import { browserPlanner, selectLocalSmoke } from './browser-routing.mjs'
import { browserOwners } from './browser-owners.mjs'
import { browserPlan } from './browser-commands.mjs'
import {
  browserConsumers,
  discoveryEntry,
  discoveryRunner,
  matchesPattern
} from './browser-inputs.mjs'
import { selectUpstreamBrowserProofs } from './browser-dependencies.mjs'

const hash = (text) => createHash('sha256').update(text).digest('hex')

const none = () => ({ mode: 'not-selected', inputs: [] })

export function browserCandidate(root, inputs) {
  const { changedPaths } = inputs
  const {
    head,
    base,
    files,
    gone,
    inputs: paths,
    shared,
    direct,
    isRuntime
  } = browserOwners(root, inputs)
  const unknownPaths = []
  const cadence = 'change'
  const selector = browserPlanner({
    root,
    head,
    base,
    isRuntime,
    cadence,
    unknownPaths,
    matchesPattern,
    changedPaths,
    deletedPaths: gone
  })
  const matrix = []
  const apps = []
  const graph = []

  for (const owner of head.values()) {
    const { name, directory, buildTask, dependencies, sourceExports, scripts } =
      owner

    graph.push({ name, directory, buildTask, dependencies, sourceExports })
    const consumer = browserConsumers.has(directory)

    if (!paths.has(name) || (!testCadence.browser[directory] && !consumer)) {
      continue
    }

    const inputPaths = [...paths.get(name)].sort()
    const e2eTask = scripts['test:e2e:ci'] ? 'test:e2e:ci' : null
    const testTask = consumer ? 'test:e2e:consumer' : null

    if (consumer && !scripts[testTask]) {
      throw Error('Missing SDK consumer - ' + name)
    }

    const toolchain = shared.has(name)
    let isolated

    if (testCadence.isolatedBrowserProofs[directory]) {
      const sources = inputPaths.filter(
        (file) =>
          file.includes('/src/') &&
          isRuntime(file) &&
          /\.[cm]?[jt]sx?$/.test(file) &&
          selector.needsIsolatedProofs(file) &&
          files.has(file)
      )

      isolated = selectUpstreamBrowserProofs(
        directory,
        sources,
        files,
        root,
        selector.inventory(directory)
      )
    }

    const e2eSelection = consumer
      ? none()
      : selector.workspace(directory, inputPaths, e2eTask, toolchain, isolated)

    matrix.push({
      name,
      directory,
      buildTask,
      inputPaths,
      e2eTask,
      testTask,
      e2eSelection,
      testSelection: consumer ? { mode: 'full', inputs: [] } : none(),
      lintSelection: none(),
      artifactId: hash(name).slice(0, 16)
    })
    const product = ARTIFACT_APPS.find((app) => app.root === directory)

    if (product && (direct.has(name) || toolchain)) {
      apps.push(product.id)
    }
  }

  const bimBrowser = { files: [] }
  const bimLandmarks = []

  selectLocalSmoke(matrix, bimBrowser, bimLandmarks, isRuntime)
  const discovery = Object.entries(testCadence.browserCadence.discovery)
    .filter(([test, rule]) =>
      changedPaths.some(
        (file) =>
          file === test ||
          file === discoveryEntry ||
          file === discoveryRunner(test).input ||
          rule.patterns.some((pattern) => matchesPattern(file, pattern).matched)
      )
    )
    .map(([test]) => test)
    .sort()
  const e2e = {
    ...selector.designPlan(),
    discovery,
    bimLandmarks,
    bimBrowser,
    decisions: selector.decisions
  }
  const checks = {
    e2e,
    productionArtifacts: { apps, bim: bimArtifact(apps, cadence) }
  }
  const executionPlan = {
    cadence,
    localOnly: true,
    checks,
    unknownRelations: unknownPaths
  }
  const map = { workspaceGraph: graph, workspaceMatrix: matrix, executionPlan }
  const selected = browserPlan({
    relationshipMap: map,
    relationshipMapDigest: hash(JSON.stringify(map))
  })

  return {
    ...selected,
    inputs,
    e2eOnly: true,
    authority: 'local',
    version: 3,
    e2eOwners: matrix.map((row) => ({
      workspace: row.name,
      status: row.e2eSelection.mode
    }))
  }
}
