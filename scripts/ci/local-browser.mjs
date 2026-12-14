import { isDeepStrictEqual } from 'node:util'
import { ARTIFACT_APPS } from '../production-artifact-targets.mjs'
import { nodeTestArgs } from '../run-repository-tests.mjs'
import { browserConsumers, browserTests } from './pull-request-policy.cjs'

// Reuse the supervised workspace adapter for its build, selection and receipts.
export function localBrowserCommands(plan, all) {
  const { e2e, repositoryScripts, productionArtifacts } =
    plan.executionPlan.checks
  const required = new Set()
  const producers = new Map()

  for (const id of productionArtifacts.apps) {
    const app = ARTIFACT_APPS.find((entry) => entry.id === id)

    if (!app) {
      throw new Error('Unknown production browser owner - ' + id)
    }

    const owner = plan.workspaceMatrix.find((w) => w.directory === app.root)

    if (!owner?.artifactId) {
      throw new Error('Missing browser build - ' + app.root)
    }

    producers.set(id, owner.artifactId)
    required.add(app.root)
  }

  if (e2e.selected.length) {
    required.add('apps/asyra-design')
  }

  if (e2e.bimBrowser.files.length || e2e.bimLandmarks.length) {
    required.add('apps/asyra-bim')
  }

  const builds = new Set()

  for (const w of plan.workspaceMatrix) {
    if (
      required.delete(w.directory) ||
      w.e2eSelection.mode !== 'not-selected' ||
      (browserConsumers.has(w.directory) &&
        w.testSelection.mode !== 'not-selected')
    ) {
      builds.add(w.name)
    }
  }

  if (required.size) {
    throw new Error('Missing browser build - ' + [...required].join(', '))
  }

  const commands = all.filter((c) =>
    c.evidence.type === 'workspace' ? builds.has(c.id) : c.id.startsWith('e2e-')
  )
  const tests =
    repositoryScripts.tests?.filter((file) => browserTests.has(file)) ?? []

  if (tests.length) {
    commands.push({
      id: 'e2e-discovery',
      executable: process.execPath,
      args: [...nodeTestArgs, ...tests],
      env: {},
      evidence: { type: 'exit' }
    })
  }

  for (const app of productionArtifacts.apps) {
    commands.push({
      id: 'e2e-production-' + producers.get(app),
      executable: process.execPath,
      args: ['scripts/production-artifact-verification.mjs', 'test'],
      env: {
        ARTIFACT_APPS: JSON.stringify([app]),
        ...(app === 'asyra-bim'
          ? { BIM_ARTIFACT: productionArtifacts.bim }
          : {})
      },
      evidence: { type: 'exit' }
    })
  }

  return commands
}

export function verifyLocalBrowserResult(plan, commands, record, result) {
  const keys = record?.browserKeys
  const previous = record?.commands

  if (
    !plan.e2eOnly ||
    record?.authority !== 'local' ||
    !record.e2eOnly ||
    !Array.isArray(keys) ||
    !Array.isArray(previous) ||
    previous.length !== keys.length ||
    new Set(previous.map((c) => c.id)).size !== previous.length ||
    !keys.every((k) => /^[a-f0-9]{64}$/.test(k)) ||
    !Array.isArray(plan.browserKeys) ||
    commands.length !== plan.browserKeys.length ||
    !commands.every((c, i) => {
      const j = previous.findIndex((old) => old.id === c.id)

      return (
        j >= 0 &&
        keys[j] === plan.browserKeys[i] &&
        c.executable === previous[j].executable &&
        isDeepStrictEqual(c.args, previous[j].args)
      )
    }) ||
    result?.authority !== 'local' ||
    result.sourceVerified !== true ||
    result.status !== (commands.length ? 'passed' : 'not-required') ||
    !Array.isArray(result.checks) ||
    result.checks.length !== previous.length ||
    !previous.every(({ id, executable, args }, i) => {
      const check = result.checks[i]

      return (
        check?.status === 'passed' &&
        check.exitCode === 0 &&
        !check.error &&
        !check.exitSignal &&
        check.id === id &&
        check.executable === executable &&
        isDeepStrictEqual(check.args, args)
      )
    })
  ) {
    throw new Error('Missing, failed or stale local E2E evidence')
  }

  return result.status
}
