import { verifyLocalBrowserResult } from './ci/local-browser.mjs'
import { browserKeys } from './ci/browser-freshness.mjs'
import {
  assertCurrentAttempts,
  readBrowserRun,
  reusableBrowserChecks
} from './ci/browser-receipts.mjs'
import { isDeepStrictEqual } from 'node:util'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { runLocalChecks } from './local-validation-runner.mjs'
import { collectLocalInputs } from './local-validation-inputs.mjs'
import fs from 'node:fs'
import { browserCandidate } from './ci/browser-candidate.mjs'
import { browserCommands } from './ci/browser-commands.mjs'

function localExecutionIdentity(plan, outputDirectory) {
  return {
    repository: 'local',
    base: plan.inputs.baseRevision,
    head: plan.inputs.headRevision,
    integration: plan.inputs.headRevision,
    run: path.basename(outputDirectory),
    attempt: '1'
  }
}

export function writeLocalValidationEvidence(plan, commands, outputDirectory) {
  fs.mkdirSync(outputDirectory, { recursive: true, mode: 0o700 })
  fs.writeFileSync(
    path.join(outputDirectory, 'plan.json'),
    JSON.stringify({ ...plan, commands }, null, 2) + '\n',
    { mode: 0o600 }
  )
  fs.writeFileSync(
    path.join(outputDirectory, 'scope-evidence.json'),
    JSON.stringify(
      {
        version: 3,
        identity: localExecutionIdentity(plan, outputDirectory),
        relationshipMapDigest: plan.relationshipMapDigest,
        relationshipMap: plan.relationshipMap,
        executionPlan: plan.executionPlan
      },
      null,
      2
    ) + '\n',
    { mode: 0o600 }
  )
}

export function localCheckCommands(plan, outputDirectory) {
  return browserCommands(
    plan,
    outputDirectory,
    localExecutionIdentity(plan, outputDirectory)
  )
}

export async function localBrowser(options, inputs, repositoryRoot) {
  if (options.full) {
    throw Error('Cannot combine --full and --e2e')
  }

  if (
    ['pull_request', 'pull_request_target', 'merge_group'].includes(
      process.env.GITHUB_EVENT_NAME
    )
  ) {
    throw Error('Only explicit local browser execution is permitted')
  }

  const plan = browserCandidate(repositoryRoot, inputs)
  const outputDirectory = path.join(
    repositoryRoot,
    'tmp/local-validation',
    options.verify ?? randomUUID()
  )
  const commands = localCheckCommands(plan, outputDirectory, repositoryRoot)

  if (options.run || options.verify) {
    plan.browserKeys = browserKeys(plan, commands, repositoryRoot)
  }

  const verify = () => {
    const { plan: record, result } = readBrowserRun(outputDirectory)

    assertCurrentAttempts(outputDirectory, plan, commands)

    return verifyLocalBrowserResult(plan, commands, record, result)
  }

  if (options.verify) {
    const { plan: record, result } = readBrowserRun(outputDirectory)

    assertCurrentAttempts(outputDirectory, plan, commands)
    const status = verifyLocalBrowserResult(plan, commands, record, result)

    console.log('Local E2E ' + status + ' - ' + inputs.headRevision)

    return { status, keys: plan.browserKeys, digest: result.digest }
  }

  if (options.json) {
    console.log(JSON.stringify({ ...plan, commands }, null, 2))
  } else {
    console.log(
      `Local validation - ${inputs.changedPaths.length} changed paths, ${plan.workspaceMatrix.length} workspaces, ${commands.length} checks`
    )
    for (const command of commands) {
      console.log(
        `  ${command.id}: ${command.executable} ${command.args.join(' ')}`
      )
    }

    for (const owner of plan.e2eOwners) {
      if (owner.status !== 'related') {
        continue
      }

      console.log(`  ${owner.workspace} E2E: ${owner.status}`)
    }

    for (const w of plan.workspaceMatrix) {
      if (w.e2eSelection.inputs.length) {
        console.log('  ' + w.e2eSelection.inputs.join(', '))
      }
    }

    if (plan.executionPlan.checks.productionArtifacts.apps.length) {
      console.log(
        '  Production - ' +
          plan.executionPlan.checks.productionArtifacts.apps.join(', ')
      )
    }

    if (!commands.length) {
      console.log(
        'No automatic E2E selected. Review task-specific scenarios before handoff.'
      )
    }

    console.log(
      'Local evidence only. Remote CI, release and publication evidence remain separate.'
    )
  }

  if (!options.run) {
    return
  }

  const reuse = options.reuse
    ? reusableBrowserChecks(
        plan,
        commands,
        readBrowserRun(path.join(path.dirname(outputDirectory), options.reuse))
      )
    : undefined

  writeLocalValidationEvidence(plan, commands, outputDirectory)
  const controller = new globalThis.AbortController()

  const cancel = () => controller.abort()

  process.on('SIGINT', cancel)
  process.on('SIGTERM', cancel)
  let result

  try {
    result = await runLocalChecks({
      repositoryRoot,
      outputDirectory,
      commands,
      emptyIsNotRequired: true,
      discoverBrowserCases: (await import('./ci/discover-browser-cases.mjs'))
        .discoverBrowserCases,
      reuse,
      signal: controller.signal,

      onProgress: (message) => console.log(message),

      verifyInputs: () => {
        const end = collectLocalInputs({
          repositoryRoot,
          base: inputs.baseRevision
        })

        const current = browserCandidate(repositoryRoot, end)

        return isDeepStrictEqual(
          plan.browserKeys,
          browserKeys(
            current,
            localCheckCommands(current, outputDirectory, repositoryRoot),
            repositoryRoot
          )
        )
      }
    })
  } finally {
    process.off('SIGINT', cancel)
    process.off('SIGTERM', cancel)
  }

  console.log(`Local validation ${result.status}. Evidence: ${outputDirectory}`)
  if (['passed', 'not-required'].includes(result.status)) {
    verify()
    console.log(
      'Local E2E ' +
        result.status +
        ' - ' +
        inputs.headRevision +
        ' - ' +
        path.basename(outputDirectory)
    )

    return
  }

  if (result.status !== 'passed') {
    process.exitCode = result.status === 'cancelled' ? 130 : 1
  }
}
