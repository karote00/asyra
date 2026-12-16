import { createHash } from 'node:crypto'
import path from 'node:path'
import { functionalFilters, testCadence as policy } from '../ci-cadence.mjs'
import { designArgs } from './browser-evidence.mjs'
import { localBrowserCommands } from './local-browser.mjs'

export function browserPlan(evidence) {
  const map = evidence.relationshipMap
  const digest = createHash('sha256').update(JSON.stringify(map)).digest('hex')

  if (digest !== evidence.relationshipMapDigest) {
    throw new Error('Validation relationship digest does not match')
  }

  const selection = map.executionPlan.checks.e2e
  const e2eSuites = selection.selected.map((id) => {
    const command =
      policy.e2eSuites.find((suite) => suite.id === id)?.localCommand ?? null

    if (command && id === 'functional') {
      const files = functionalFilters(
        JSON.stringify(selection.functionalFiles),
        selection.functionalMode
      )

      return {
        id,
        command: {
          ...command,
          args: [
            ...command.args,
            ...designArgs(files, selection.functionalCases),
            ...files
          ],
          cases: selection.functionalCases,
          files,
          env: { ...command.env, E2E_SKIP_PERFORMANCE: 'true' }
        }
      }
    }

    return { id, command }
  })

  return {
    relationshipMap: map,
    relationshipMapDigest: digest,
    executionPlan: map.executionPlan,
    workspaceMatrix: map.workspaceMatrix,
    e2eSuites,
    unresolved: [
      ...map.executionPlan.unknownRelations,
      ...e2eSuites
        .filter(({ command }) => !command)
        .map(({ id }) => `No local E2E command contract: ${id}`)
    ]
  }
}

export function browserCommands(plan, outputDirectory, executionIdentity) {
  if (
    !plan.e2eOnly ||
    executionIdentity.repository !== 'local' ||
    !plan.executionPlan.localOnly ||
    plan.unresolved.length
  ) {
    throw Error('Invalid local browser work - ' + plan.unresolved.join(', '))
  }

  const checks = plan.executionPlan.checks
  const commands = []

  const add = (id, executable, args, env = {}, evidence = { type: 'exit' }) =>
    commands.push({ id, executable, args, env, evidence })

  const identity = {
    ...Object.fromEntries(
      Object.entries(executionIdentity).map(([key, value]) => [
        `CI_SCOPE_${key.toUpperCase()}`,
        value
      ])
    ),
    ...(executionIdentity.repository === 'local'
      ? { CI_CADENCE: plan.executionPlan.cadence }
      : {}),
    CI_RELATIONSHIP_MAP_DIGEST: plan.relationshipMapDigest
  }

  for (const workspace of plan.workspaceMatrix) {
    const directory = path.join(outputDirectory, 'workspaces')

    add(
      workspace.name,
      process.execPath,
      ['scripts/ci/run-browser-workspace.mjs'],
      {
        ...identity,
        CI_SCOPE_EVIDENCE_FILE: path.join(
          outputDirectory,
          'scope-evidence.json'
        ),
        CI_WORKSPACE_MATRIX_ITEM: JSON.stringify(workspace),
        WORKSPACE_CHECK_RESULTS_DIRECTORY: directory
      },
      {
        type: 'workspace',
        path: path.join(directory, `${workspace.artifactId}.json`),
        workspace: workspace.name
      }
    )
  }

  const browser = checks.e2e.bimBrowser

  if (browser.files.length) {
    const id = 'e2e-bim-browser'
    const reportPath = path.join(outputDirectory, id + '.json')

    add(
      id,
      'yarn',
      ['workspace', '@asyra/asyra-bim', 'test:e2e:ci', ...browser.files],
      { PLAYWRIGHT_JSON_OUTPUT_FILE: reportPath },
      {
        type: 'playwright',
        path: reportPath,
        files: browser.files,
        directory: 'apps/asyra-bim'
      }
    )
  }

  for (const model of checks.e2e.bimLandmarks) {
    const id = 'e2e-bim-landmark-' + model
    const reportPath = path.join(outputDirectory, id + '.json')

    add(
      id,
      'yarn',
      ['workspace', '@asyra/asyra-bim', 'test:e2e:ci', '--landmark', model],
      { PLAYWRIGHT_JSON_OUTPUT_FILE: reportPath },
      { type: 'playwright', path: reportPath }
    )
  }

  for (const { id, command } of plan.e2eSuites) {
    const reportPath = path.join(outputDirectory, `${id}.json`)

    add(
      `e2e-${id}`,
      command.executable,
      command.args,
      {
        ...command.env,
        ...(command.evidence === 'playwright'
          ? { PLAYWRIGHT_JSON_OUTPUT_FILE: reportPath }
          : {})
      },
      {
        type: command.evidence,
        path: reportPath,
        ...(command.files?.length
          ? { files: command.files, cases: command.cases }
          : {})
      }
    )
  }

  return localBrowserCommands(plan, commands)
}
