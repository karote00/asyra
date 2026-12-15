import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  checkoutCommands,
  installationKey,
  reusableTools
} from './installed-tools.cjs'
import {
  checkHistoryDigest,
  dependencyChecks,
  readGuardReceipts,
  runtime
} from './check-reuse.cjs'
import { collectChecks } from './check-receipts.cjs'
import { sourceChecks } from './ci-script-selection.cjs'
import { digestSelection } from './validation-parity.cjs'

const file = 'ci-scope-evidence.json'

export function runCheckout(scope, restored, execute) {
  const commands = checkoutCommands(scope)

  if (!commands || !restored || restored !== scope.checkHistory.tools.digest) {
    return
  }

  const reports = []
  const guards = {}
  const sources = sourceChecks(scope.relationshipMap.executionPlan)

  for (const id of commands) {
    const result = execute(id)

    if (Object.hasOwn(dependencyChecks, id)) {
      guards['CI_GUARD_' + dependencyChecks[id].toUpperCase()] = result
    } else if (sources.some((source) => source.id === id)) {
      reports.push(result)
    }
  }

  return {
    identity: scope.identity,
    tools: scope.checkHistory.tools,
    digest: scope.relationshipMapDigest,
    history: digestSelection(scope.checkHistory),
    commands,
    guards,
    reports
  }
}

function main(env) {
  const scope = JSON.parse(fs.readFileSync(file, 'utf8'))

  checkHistoryDigest(scope, env.CI_CHECK_HISTORY)
  if (!checkoutCommands(scope)) {
    return
  }

  const tools = reusableTools(
    scope.checkHistory,
    scope.identity,
    installationKey(),
    runtime()
  )

  if (
    !tools ||
    tools.digest !== env.CI_RESTORED_TOOLS ||
    scope.relationshipMapDigest !== env.CI_RELATIONSHIP_MAP_DIGEST
  ) {
    throw new Error('Unverified checkout installation')
  }

  const folder = fs.mkdtempSync('tmp/checkout-reports-')
  const options = { stdio: 'inherit' }
  const common = {
    ...env,
    ...Object.fromEntries(
      Object.entries(scope.identity).map(([key, value]) => [
        'CI_SCOPE_' + key.toUpperCase(),
        value
      ])
    ),
    CI_SCOPE_EVIDENCE_FILE: file
  }

  const sources = sourceChecks(scope.relationshipMap.executionPlan)

  const execute = (id) => {
    console.log('Running selected checkout command - ' + id)
    const source = sources.some((s) => s.id === id)
    const report = path.join(folder, id + '.json')
    const output = path.join(folder, id + '.txt')

    execFileSync(
      process.execPath,
      ['scripts/validation-checks.mjs', '--check', id],
      {
        ...options,
        env: {
          ...common,
          GITHUB_OUTPUT: output,
          ...(source
            ? {
                NODE_OPTIONS:
                  '--require="' +
                  path.resolve('scripts/ci/source-test-guard.cjs') +
                  '"',
                CI_CHECK_RESULTS_FILE: report
              }
            : {})
        }
      }
    )
    if (source) {
      return JSON.parse(fs.readFileSync(report, 'utf8'))
    }

    if (Object.hasOwn(dependencyChecks, id)) {
      const receipt = fs.readFileSync(output, 'utf8').trim()

      if (!receipt.startsWith('receipt=')) {
        throw new Error('Missing dependency receipt')
      }

      return receipt.slice('receipt='.length)
    }
  }

  const record = runCheckout(scope, env.CI_RESTORED_TOOLS, execute)

  readGuardReceipts(scope, record.guards, scope.identity)
  collectChecks(scope, scope.identity, record.reports)
  // Only publish after all selected child processes and their receipts pass.
  fs.writeFileSync(
    file,
    JSON.stringify({ ...scope, checkoutValidation: record })
  )
  fs.appendFileSync(
    env.GITHUB_OUTPUT,
    'digest=' + digestSelection(record) + '\n'
  )
  console.log(
    JSON.stringify({
      checkoutValidation: {
        origin: tools.origin.run,
        commands: record.commands,
        install: tools.install
      }
    })
  )
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main(process.env)
}
