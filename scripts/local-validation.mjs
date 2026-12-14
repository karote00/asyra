import { sourceChecksOnly } from './ci/pull-request-policy.cjs'
import {
  localBrowserCommands,
  verifyLocalBrowserResult
} from './ci/local-browser.mjs'
import { browserKeys } from './ci/browser-freshness.mjs'
import {
  assertCurrentAttempts,
  readBrowserRun,
  reusableBrowserChecks
} from './ci/browser-receipts.mjs'
import { isDeepStrictEqual } from 'node:util'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { runLocalChecks } from './local-validation-runner.mjs'
import { validationCheckCommands } from './validation-checks.mjs'
import {
  checkTarget,
  collectLocalInputs,
  readGit,
  selectLocalValidation
} from './local-validation-inputs.mjs'
export { checkTarget, collectLocalInputs, selectLocalValidation }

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
        version: 2,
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

export function localCheckCommands(
  plan,
  outputDirectory,
  repositoryRoot = process.cwd()
) {
  if (!plan.e2eOnly && !sourceChecksOnly(plan.executionPlan)) {
    throw new Error('Browser work requires explicit local E2E selection')
  }

  const commands = validationCheckCommands(
    plan,
    outputDirectory,
    repositoryRoot,
    localExecutionIdentity(plan, outputDirectory)
  )

  return plan.e2eOnly ? localBrowserCommands(plan, commands) : commands
}

async function main() {
  const options = {
    e2e: false,
    run: false,
    full: false,
    json: false,
    base: undefined
  }
  const args = process.argv.slice(2)

  for (let index = 0; index < args.length; index++) {
    const argument = args[index]

    if (argument === '--help') {
      console.log(
        'yarn validate:local [--base <ref>] [--full | --e2e [--reuse <run-id>] | --verify-e2e <run-id> | --check-target] [--target <ref>] [--json] [--run]\nPreview local affected checks; --run executes them and records evidence under tmp/local-validation/.'
      )

      return
    }

    if (argument === '--verify-e2e' || argument === '--reuse') {
      const id = args[++index]

      if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)) {
        throw new Error('Expected a local E2E run ID')
      }

      if (argument === '--reuse') {
        options.reuse = id
      } else {
        options.verify = id
        options.e2e = true
      }
    } else if (argument === '--check-target') {
      options.checkTarget = true
    } else if (
      argument === '--target' &&
      args[index + 1] &&
      !args[index + 1].startsWith('--')
    ) {
      options.target = args[++index]
    } else if (['--run', '--full', '--json', '--e2e'].includes(argument)) {
      options[argument.slice(2)] = true
    } else if (
      argument === '--base' &&
      args[index + 1] &&
      !args[index + 1].startsWith('--')
    ) {
      options.base = args[++index]
    } else {
      throw new Error(`Unknown or incomplete argument: ${argument}`)
    }
  }

  const repositoryRoot = process.cwd()

  if (options.reuse && (!options.e2e || !options.run || options.verify)) {
    throw new Error('--reuse requires --e2e --run')
  }

  if (options.target && options.base) {
    throw new Error('Choose --target or --base')
  }

  if (options.target && (options.verify || options.checkTarget)) {
    const ref = readGit(repositoryRoot, [
      'rev-parse',
      '--symbolic-full-name',
      '--verify',
      '--end-of-options',
      options.target
    ]).trim()

    if (!ref.startsWith('refs/remotes/')) {
      throw new Error('Use a fetched remote target branch')
    }
  }

  const base = options.target
    ? readGit(repositoryRoot, [
        'merge-base',
        'HEAD',
        readGit(repositoryRoot, [
          'rev-parse',
          '--verify',
          '--end-of-options',
          options.target + '^{commit}'
        ]).trim()
      ]).trim()
    : options.base
  const inputs = collectLocalInputs({ repositoryRoot, base })

  if (options.verify || options.checkTarget) {
    if (!inputs.clean) {
      throw new Error(
        'Dirty candidate has stale E2E evidence. Commit and recheck it.'
      )
    }

    if (options.verify && options.run) {
      throw new Error('Cannot run while verifying E2E evidence')
    }

    if (
      options.checkTarget &&
      (options.run || options.e2e || options.full || options.base)
    ) {
      throw new Error('Use --check-target with only an optional --target')
    }

    if (
      options.base &&
      inputs.baseRevision !==
        readGit(repositoryRoot, [
          'merge-base',
          inputs.headRevision,
          'refs/remotes/origin/main'
        ]).trim()
    ) {
      throw new Error(
        'Verification requires the fetched target merge base. Use --target for a different branch.'
      )
    }

    checkTarget(repositoryRoot, inputs, options.target)
    if (options.checkTarget) {
      console.log('No overlapping target changes - ' + inputs.headRevision)

      return
    }
  }

  const plan = selectLocalValidation({
    repositoryRoot,
    inputs,
    e2e: options.e2e,
    full: options.full
  })
  const outputDirectory = path.join(
    repositoryRoot,
    'tmp/local-validation',
    options.verify ?? randomUUID()
  )
  const commands = localCheckCommands(plan, outputDirectory, repositoryRoot)

  if (options.e2e && (options.run || options.verify)) {
    plan.browserKeys = browserKeys(plan, commands, repositoryRoot)
  }

  const verify = () => {
    const { plan: record, result } = readBrowserRun(outputDirectory)

    assertCurrentAttempts(outputDirectory, plan, commands)

    return verifyLocalBrowserResult(plan, commands, record, result)
  }

  if (options.verify) {
    console.log('Local E2E ' + verify() + ' - ' + inputs.headRevision)

    return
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
      if (options.e2e && owner.status !== 'related') {
        continue
      }

      console.log(`  ${owner.workspace} E2E: ${owner.status}`)
    }

    if (options.e2e) {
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
    }

    console.log(
      'Local evidence only. Remote CI, release and publication evidence remain separate.'
    )
  }

  if (!options.run) {
    return
  }

  if (
    process.env.GITHUB_EVENT_NAME === 'pull_request' &&
    commands.some(
      (c) => c.id.startsWith('e2e-') || c.evidence.type === 'workspace'
    )
  ) {
    throw new Error('PR workflows cannot run local browser checks')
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
      emptyIsNotRequired: options.e2e,
      reuse,
      signal: controller.signal,

      onProgress: (message) => console.log(message),

      verifyInputs: () => {
        const end = collectLocalInputs({
          repositoryRoot,
          base: inputs.baseRevision
        })

        if (!options.e2e) {
          return end.identity === inputs.identity
        }

        const current = selectLocalValidation({
          repositoryRoot,
          inputs: end,
          e2e: true
        })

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
  if (options.e2e && ['passed', 'not-required'].includes(result.status)) {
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

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
) {
  main().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
