import assert from 'node:assert/strict'
import { checkpoint, runContext } from './workflow-values.mjs'

// Plain diagnostics cannot redirect commands or replace a selected check.
// Summary lines may only interpolate the declared publication fields.
function diagnostic(step, role) {
  const run = step.run.trim()

  if (/^echo [\w .-]+$/.test(run)) {
    return true
  }

  return (
    role.publication &&
    /^printf '[^'\n]*'(?: "\$(?:SOURCE_SHA|DEPLOYMENT_ID|DEPLOYED_ORIGIN)")+ >> "\$GITHUB_STEP_SUMMARY"$/.test(
      run
    )
  )
}

export function checkExecution(workflow, job, role, context) {
  const { steps } = job
  const verified = workflow.commands
  // Transfer and consumer checks have already claimed the work. Preparation
  // must finish before the first of those programs starts.
  const work = steps.findIndex((step) => verified.has(step))

  const position = (rule, edge) =>
    checkpoint(workflow, job, rule, context, edge)

  let ready = -1

  if (!role.checkpoint) {
    const checkout = steps.findIndex((s) =>
      s.uses?.startsWith('actions/checkout@')
    )

    if (role.guard) {
      assert.ok(
        position(role.guard) < checkout,
        context + ' - upstream admission'
      )
    }

    ready = role.bootstrap
      ? position('bash scripts/ci/hosted/node-runtime.sh')
      : steps.findIndex((s) => s.uses?.startsWith('actions/setup-node@'))
    if (role.beforeSetup) {
      const before = position(role.beforeSetup)

      assert.ok(
        checkout < before && before < ready,
        context + ' - tool preparation'
      )
    }
  }

  let previous = ready

  for (const rule of role.prepare ?? []) {
    const { start, end } = position(rule, 'span')

    assert.ok(start > previous, context + ' - prerequisite order')
    previous = end
  }

  assert.ok(work > previous, context + ' - preparation before execution')
  for (const step of steps) {
    if (!step.run || verified.has(step)) {
      continue
    }

    const effective = runContext(workflow, job, step)

    assert.ok(
      !effective.shell && diagnostic(step, role),
      context + ' - unreviewed command'
    )
  }
}
