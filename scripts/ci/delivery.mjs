import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {
  candidateScope,
  collectLocalInputs,
  readGit
} from '../local-validation-inputs.mjs'
import { validateExecutionPlan } from '../run-ci-checks.mjs'
import { validPullRequestPlan } from './pull-request-policy.cjs'
import { requireSourceBoundary } from './source-test-boundary.mjs'
import { routingRequired, routingFiles } from './routing-contract.cjs'
import {
  confirmDelivery,
  deliveryContracts,
  requirePushTip
} from './delivery-policy.mjs'

const root = process.cwd()

const git = (...args) => readGit(root, args).trim()

const hint = path.join(root, 'tmp/local-validation/delivery-run')
const [input, remote] = process.argv.slice(2)
const hook = input === '--pre-push'
const updates = hook ? fs.readFileSync(0, 'utf8') : undefined

function snapshot() {
  return {
    branch: git('symbolic-ref', 'HEAD'),
    head: git('rev-parse', 'HEAD'),
    target: git('rev-parse', 'refs/remotes/origin/main'),
    clean: !git('status', '--porcelain', '--untracked-files=all')
  }
}

function review({ head }) {
  const inputs = collectLocalInputs({ repositoryRoot: root })

  if (inputs.headRevision !== head || !inputs.clean) {
    throw new Error('Stale candidate')
  }

  const scope = candidateScope(root, inputs)
  const plan = scope.executionPlan

  if (scope.unknownPaths.length || !validPullRequestPlan(plan)) {
    throw new Error(
      'Unresolved or non-source PR scope - ' + scope.unknownPaths.join(', ')
    )
  }

  validateExecutionPlan(plan)
  requireSourceBoundary(scope)
  const guard = path.join(root, 'scripts/ci/source-test-guard.cjs')
  const options = {
    stdio: 'inherit',
    env: { ...process.env, NODE_OPTIONS: '--require="' + guard + '"' }
  }
  const contracts = deliveryContracts(scope.relationshipMap)

  if (contracts.length) {
    execFileSync(process.execPath, ['--test', ...contracts], options)
  }

  if (
    routingRequired(inputs.changedPaths) ||
    plan.checks.repositoryScripts.tests?.some((file) =>
      routingFiles.includes(file)
    )
  ) {
    execFileSync(
      process.execPath,
      ['scripts/run-repository-tests.mjs', 'routing'],
      options
    )
  }
}

try {
  let run
  const candidate = confirmDelivery({
    snapshot,

    verify({ head, branch }) {
      if (hook) {
        if (remote !== 'origin') {
          throw new Error('Delivery requires the fetched origin target')
        }

        requirePushTip(updates, branch, head)
      }

      run = hook
        ? (process.env.LOCAL_BROWSER_RUN_ID ??
          (fs.existsSync(hint) && fs.readFileSync(hint, 'utf8').trim()))
        : input
      if (!run || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(run)) {
        throw new Error('Run yarn validate:delivery <local-run-id> first')
      }

      execFileSync('yarn', ['validate:local', '--verify-e2e', run], {
        stdio: 'inherit'
      })
    },

    review
  })

  if (!hook) {
    // A run identifier is only a lookup hint. The hook reopens the original
    // evidence and independently checks the current tip and routing results.
    const next = hint + '-' + process.pid

    fs.writeFileSync(next, run, { mode: 0o600, flag: 'wx' })
    fs.renameSync(next, hint)
  }

  console.log('Delivery verified - ' + candidate.head)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
