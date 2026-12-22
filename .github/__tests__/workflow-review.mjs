import assert from 'node:assert/strict'
import { checkExecution } from './workflow-execution.mjs'
import { checkSourceTree } from './workflow-requirements.mjs'
import { checkEntry } from './workflow-entry.mjs'
import { workflowRoles } from './workflow-roles.mjs'
import { checkPublication } from './workflow-publication.mjs'
import {
  blocking,
  checkpoint,
  condition,
  expression as ref,
  requireValues
} from './workflow-values.mjs'

function members(actual, expected, context) {
  assert.deepEqual(
    Object.keys(actual ?? {}).sort(),
    [...expected].sort(),
    context
  )
}

function interfaceFor(workflow, rule, file) {
  members(workflow.on, rule.on, file + ' - events')
  assert.deepEqual(
    workflow.permissions,
    rule.permissions,
    file + ' - permissions'
  )
  requireValues(workflow.env, rule.env, file)
  members(
    workflow.jobs,
    Object.keys(rule.jobs),
    file + ' - missing or unreviewed job'
  )
  checkEntry(workflow, rule, file)
  if (!rule.on.includes('workflow_call')) {
    return
  }

  const api = workflow.on.workflow_call

  assert.ok(api, file + ' - missing callable interface')
  members(
    api.inputs,
    [...rule.inputs, ...Object.keys(rule.optional ?? {})],
    file
  )
  for (const [name, input] of Object.entries(api.inputs)) {
    assert.equal(input.type, 'string', file)
    assert.equal(
      input.required ?? false,
      rule.inputs.includes(name),
      file + ' - ' + name
    )
    assert.equal(
      input.default,
      rule.optional?.[name],
      file + ' - input default'
    )
  }

  members(api.secrets, rule.secrets ?? [], file)
  for (const secret of Object.values(api.secrets ?? {})) {
    assert.equal(secret.required, true, file)
  }

  members(api.outputs, Object.keys(rule.results ?? {}), file)
  for (const [name, job] of Object.entries(rule.results ?? {})) {
    assert.equal(api.outputs[name].value, ref('jobs.' + job + '.result'), file)
  }
}

function checkCall(definitions, job, role, permissions, context) {
  assert.equal(
    job.uses,
    './.github/workflows/' + role.target,
    context + ' - call target'
  )
  const callee = definitions.get(role.target)

  assert.ok(callee?.on?.workflow_call, context + ' - callable target')
  assert.deepEqual(job.with, role.inputs, context + ' - call inputs')
  assert.deepEqual(job.secrets, role.secrets, context + ' - forwarded secrets')
  assert.deepEqual(
    job.strategy?.matrix,
    role.matrix,
    context + ' - call expansion'
  )
  assert.equal(condition(job.if), condition(role.when), context + ' - dispatch')
  for (const key of ['steps', 'environment', 'runs-on', 'env', 'defaults']) {
    assert.equal(job[key], undefined, context)
  }

  for (const child of Object.values(callee.jobs)) {
    requireValues(
      permissions,
      child.permissions ?? callee.permissions,
      context + ' - caller permission ceiling'
    )
  }
}

function credentials(value, context) {
  if (!value) {
    return
  }

  if (typeof value === 'object') {
    for (const [key, part] of Object.entries(value)) {
      credentials(key, context)
      credentials(part, context)
    }
  } else if (typeof value === 'string') {
    // The whole github context includes the token. Only explicit public
    // fields can be exported. Computed property selection needs review.
    for (const [, body] of value.matchAll(/\$\{\{([\s\S]*?)\}\}/g)) {
      assert.doesNotMatch(
        body,
        /\bsecrets\b|\bgithub\b(?!\s*\.\s*(?!token\b)\w+)/i,
        context + ' - misplaced credential'
      )
    }
  }
}

function checkStepAuthority(step, role, authorized, context) {
  const { env = {}, with: inputs, ...other } = step
  const { GH_TOKEN, CLOUDFLARE_API_TOKEN, ...rest } = env

  credentials(other, context)
  credentials(rest, context)
  const owner = role.github?.some(
    (binding) => binding === step.id || binding === step.run?.trim()
  )

  assert.equal(
    GH_TOKEN,
    owner ? ref('github.token') : undefined,
    context + ' - GitHub credential role'
  )
  assert.equal(
    CLOUDFLARE_API_TOKEN,
    authorized ? ref('secrets.CLOUDFLARE_API_TOKEN') : undefined,
    context + ' - provider credential role'
  )
  if (!role.publication || step.id !== 'deploy') {
    credentials(inputs, context)
  }
}

function checkEnvironment(env, protectedValues, context) {
  for (const [key, value] of Object.entries(env ?? {})) {
    assert.doesNotMatch(
      key,
      /^(?:INPUT_|FORCE_JAVASCRIPT_ACTIONS_TO_NODE24$|ACTIONS_ALLOW_USE_UNSECURE_NODE_VERSION$)/i,
      context
    )
    if (Object.hasOwn(protectedValues, key)) {
      assert.equal(value, protectedValues[key], context + ' - shadowed ' + key)
    }
  }
}

function checkSetup(job, role, context) {
  const expected = role.checkpoint ? [] : ['actions/checkout']

  if (!role.bootstrap && !role.checkpoint) {
    expected.push('actions/setup-node')
  }

  if (role.publication) {
    expected.push('cloudflare/wrangler-action')
  }

  const actions = job.steps.filter(
    (s) => s.uses && !s.uses.split('@')[0].endsWith('-artifact')
  )

  assert.deepEqual(
    actions.map((s) => s.uses.split('@')[0]),
    expected,
    context + ' - action roles'
  )
  if (role.checkpoint) {
    return
  }

  const [checkout, setup] = actions

  assert.equal(checkout.if, undefined, context)
  const settings = checkout.with

  assert.equal(
    settings?.['persist-credentials'],
    false,
    context + ' - checkout credentials'
  )
  assert.equal(settings.ref, role.ref, context + ' - checkout revision')
  assert.equal(
    settings['fetch-depth'] ?? 1,
    role.depth ?? 1,
    context + ' - history'
  )
  const keys = ['persist-credentials', 'ref', 'fetch-depth']

  if (role.sourceTree) {
    checkSourceTree(settings, context)
    keys.push('sparse-checkout', 'sparse-checkout-cone-mode')
  }

  for (const key of Object.keys(settings)) {
    assert.ok(keys.includes(key), context + ' - checkout option ' + key)
  }

  if (setup) {
    assert.equal(setup.if, undefined, context)
    const { 'node-version': version, ...options } = setup.with

    assert.equal(String(version), role.node ?? '24', context + ' - runtime')
    const cache = role.cache ? { cache: role.cache } : {}

    assert.deepEqual(
      options,
      role.cache === false ? { 'package-manager-cache': false } : cache,
      context + ' - setup'
    )
  }

  const ready =
    setup ??
    job.steps.find((s) => s.run === 'bash scripts/ci/hosted/node-runtime.sh')
  const start = job.steps.indexOf(checkout)
  const end = job.steps.indexOf(ready)

  assert.ok(end > start, context + ' - checkout before runtime')
  for (const s of job.steps.slice(0, end)) {
    assert.ok(
      s === checkout ||
        (!s.uses &&
          !/^(?:node|yarn|npm|python3|exec|bash)\s/.test(s.run.trim())),
      context + ' - premature use'
    )
  }
}

function checkRunner(workflow, job, role, context) {
  assert.equal(job.uses, undefined, context)
  assert.equal(job.container, undefined, context)
  assert.equal(job.services, undefined, context)
  const authorized = role.publication
    ? checkPublication(workflow, job, role.publication, context)
    : new Set()
  const protectedValues = workflow.env ?? {}

  checkEnvironment(job.env, protectedValues, context)
  assert.deepEqual(job['runs-on'], role.runner ?? 'ubuntu-latest', context)

  if (!role.publication) {
    assert.equal(job.environment, undefined, context)
  }

  if (role.when) {
    assert.equal(condition(job.if), condition(role.when), context)
  }

  if (role.command) {
    checkpoint(workflow, job, role.command, context)
  }

  let prior = -1

  for (const stage of role.stages ?? []) {
    const rule = typeof stage === 'string' ? { run: stage } : stage
    const position = checkpoint(
      workflow,
      job,
      { ...rule, env: role.env },
      context
    )

    assert.ok(position > prior, context + ' - stage order')
    prior = position
  }

  requireValues(job.outputs, role.outputs, context)
  requireValues(job.env, role.env, context)
  const { steps, ...meta } = job

  credentials(meta, context)
  const ids = new Set()

  for (const [index, step] of steps.entries()) {
    assert.notEqual(
      Object.hasOwn(step, 'uses'),
      Object.hasOwn(step, 'run'),
      context
    )
    if (step.id) {
      assert.ok(!ids.has(step.id), context + ' - duplicate step ID')
      assert.match(step.id, /^[A-Za-z_][A-Za-z0-9_-]*$/, context)
      ids.add(step.id)
    }

    blocking(step, context)
    checkEnvironment(step.env, { ...protectedValues, ...job.env }, context)
    checkStepAuthority(step, role, authorized.has(index), context)
  }

  checkSetup(job, role, context)
  checkExecution(workflow, job, role, context)
}

export function reviewRoles(definitions) {
  for (const name of workflowRoles.keys()) {
    assert.ok(definitions.has(name), 'Missing workflow - ' + name)
  }

  for (const [file, workflow] of definitions) {
    const rule = workflowRoles.get(file)

    assert.ok(rule, 'Unreviewed workflow - ' + file)
    interfaceFor(workflow, rule, file)
    checkEnvironment(workflow.env, {}, file)
    const { jobs, ...meta } = workflow

    // A callable secret declaration is an interface, not a credential use.
    credentials(meta, file)
    for (const [id, job] of Object.entries(jobs)) {
      const role = rule.jobs[id]
      const context = file + ' - ' + id
      const permissions = job.permissions ?? workflow.permissions

      assert.deepEqual(
        permissions,
        role.permissions ?? rule.permissions,
        context + ' - job permissions'
      )
      assert.deepEqual(
        [job.needs ?? []].flat().sort(),
        [role.needs ?? []].flat().sort(),
        context + ' - dependencies'
      )
      blocking(job, context)
      assert.equal(
        job.strategy?.['max-parallel'],
        role.parallel,
        context + ' - parallelism'
      )
      assert.equal(
        job.concurrency,
        undefined,
        context + ' - unexpected job lock'
      )
      if (!role.target) {
        // Artifact roles also check the full matrix at the transfer.
        if (!job.steps?.some((s) => s.uses?.includes('-artifact@'))) {
          assert.equal(job.strategy?.matrix, undefined, context)
        }
      }

      if (job.strategy?.matrix) {
        assert.equal(job.strategy['fail-fast'], false, context)
      }

      if (role.target) {
        const settings = { ...job }

        delete settings.secrets
        credentials(settings, context)
        checkCall(definitions, job, role, permissions, context)
      } else {
        checkRunner(workflow, job, role, context)
      }
    }
  }
}
