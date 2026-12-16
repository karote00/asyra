/* eslint-disable @typescript-eslint/no-require-imports -- Also runs before installation and in the sparse collector. */
const { installationKey } = require('./installation-inputs.cjs')
const { isDeepStrictEqual: same } = require('node:util')
const { projectInput } = require('./project-inputs.cjs')
const { registeredScriptTests } = require('../ci-relationships.json')
const { digestSelection } = require('./validation-parity.cjs')
const { runtime, reuseProof, dependencyChecks } = require('./check-reuse.cjs')
const {
  checkInstall,
  sourceChecks,
  toolWorkspaces,
  validFiles
} = require('./ci-script-selection.cjs')
const { workspaceDispatch } = require('./workspace-reuse.cjs')
const { identityKeys, isSameRunEvidence } = require('./browser-results.cjs')

const sha = (value) => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)

function installation(plan, archives) {
  const mode = archives.length ? 'project' : checkInstall(plan)

  return mode === 'tools' ? { mode, owners: toolWorkspaces(plan) } : { mode }
}

function issuedTools(scope, env, identity) {
  const plan = scope.relationshipMap.executionPlan
  const archives = scope.relationshipMap.createAppPackages
  const install = installation(plan, archives)

  if (
    plan.cadence !== 'change' ||
    plan.localOnly ||
    identity.repository === 'local' ||
    install.mode === 'none' ||
    (archives.length && env.CI_CREATE_APP_READINESS_RESULT !== 'success') ||
    plan.checks.frameworkDeclarations.mode !== 'not-selected' ||
    !sourceChecks(plan).some((owner) => owner.tools) ||
    !sha(env.CI_TOOL_DIGEST) ||
    !sha(env.CI_TOOL_INPUTS) ||
    !sha(env.CI_TOOL_ENVIRONMENT) ||
    env.CI_TOOL_ATTEMPT !== identity.attempt ||
    env.CI_DEPENDENCY_JOB_RESULT !== 'success' ||
    env.CI_SOURCE_CHECKS_RESULT !== 'success'
  ) {
    return
  }

  return {
    origin: identity,
    ...(archives.length ? { archives } : {}),
    digest: env.CI_TOOL_DIGEST,
    inputs: env.CI_TOOL_INPUTS,
    environment: env.CI_TOOL_ENVIRONMENT,
    install
  }
}

// Keep a single immutable origin even if several revisions reuse the archive.
function admittedTools(previous) {
  const tools = previous.jobs?.toolchain
  const checkout = previous.jobs?.checkoutValidation

  if (
    !tools?.origin ||
    (tools.archives?.length &&
      previous.producerResults?.createAppReadiness !== 'success')
  ) {
    return
  }

  if (checkout) {
    if (
      same(checkout.identity, previous.identity) &&
      same(checkout.origin, tools.origin)
    ) {
      return tools
    }
  } else if (same(previous.identity, tools.origin)) {
    return tools
  }
}

// Inspect the installed inputs only in scope. Subsequent stages verify the
// same checkout, tool record and raw delta via the authenticated handoff.
function installationDecision(history, identity, environment) {
  // The probe starts with the event, while scope starts with the merge tree.
  // Bind every identity field without binding object insertion order.
  const ordered = (id) =>
    Object.fromEntries(identityKeys.map((key) => [key, id[key]]))

  return digestSelection([
    ordered(identity),
    ordered(history.identity),
    environment,
    history.environment,
    history.tools,
    history.changes
  ])
}

function plannedInstallation(history, identity, environment) {
  if (
    environment &&
    history?.installation &&
    history.installation ===
      installationDecision(history, identity, environment)
  ) {
    return history.tools
  }
}

function selectInstallation(
  history,
  identity,
  environment,
  readKey = installationKey
) {
  if (!history.tools || !validFiles(history.changes)) {
    return
  }

  const inputs = readKey()

  if (reusableTools(history, identity, inputs, environment)) {
    return installationDecision(history, identity, environment)
  }
}

function reusableTools(history, identity, inputs, environment) {
  const tools = history?.tools
  const origin = tools?.origin
  const prior = history?.identity

  if (
    !origin ||
    !prior ||
    !sha(environment) ||
    history.environment !== environment ||
    tools.environment !== environment ||
    !sha(inputs) ||
    tools.inputs !== inputs ||
    !sha(tools.digest) ||
    !['project', 'tools'].includes(tools.install?.mode) ||
    identity.repository === 'local' ||
    ![origin, prior].every(
      (id) =>
        id.repository === identity.repository &&
        id.base === identity.base &&
        id.head !== identity.head &&
        id.run !== identity.run &&
        /^[1-9]\d*$/.test(id.run) &&
        /^[1-9]\d*$/.test(id.attempt)
    )
  ) {
    return
  }

  return tools
}

function restoreTools(tools, hash, extract) {
  if (!tools || !sha(tools.digest) || hash() !== tools.digest) {
    return false
  }

  // Do not fall through to an install on top of a partial extraction.
  extract()

  return true
}

// Only ordinary source producers may share the current integrated checkout.
// A changed plan or missing proof retains the independent jobs.
function checkoutCommands(scope) {
  const { checkHistory: h, identity, relationshipMap: map } = scope
  const plan = map.executionPlan
  const checks = plan.checks
  const tools = plannedInstallation(h, identity, h?.environment)
  const pending = workspaceDispatch(scope)
  const tests = new Set()

  for (const row of pending.map.workspaceMatrix) {
    const group = pending.groups[row.name]

    if (!group || !same(group.from, h.identity)) {
      return
    }

    for (const input of group.selection.inputs) {
      const file =
        group.selection.mode === 'related' ? input : row.directory + '/' + input

      if (
        /\.test\.[cm]?[jt]sx?$/.test(file) &&
        file.startsWith(row.directory + '/')
      ) {
        tests.add(file)
      }
    }
  }

  if (
    !tools ||
    plan.localOnly ||
    plan.cadence !== 'change' ||
    scope.unknownPaths?.length ||
    plan.unknownRelations?.length ||
    checks.frameworkDeclarations.mode !== 'not-selected' ||
    checks.e2e.selected.length ||
    checks.productionArtifacts.apps.length ||
    map.fieldscopeProfileFiles?.length ||
    !same(map.createAppPackages, tools.archives ?? []) ||
    (map.createAppPackages.length &&
      !h.changes.every(
        (file) =>
          registeredScriptTests.includes(file) ||
          tests.has(file) ||
          !projectInput(file)
      )) ||
    !same(installation(plan, map.createAppPackages), tools.install)
  ) {
    return
  }

  const sources = sourceChecks(plan)

  if (
    !sources.some((s) => s.tools) ||
    sources.some(
      (s) =>
        (s.name === 'repositoryScripts' || checks[s.name].mode === 'full') &&
        !reuseProof(scope, s.name, tools.environment)
    )
  ) {
    return
  }

  return [
    ...(checks.securityAudit.mode === 'full' ? ['security-audit'] : []),
    ...Object.keys(dependencyChecks).filter(
      (id) => checks[dependencyChecks[id]].mode !== 'not-selected'
    ),
    ...sources.map((s) => s.id)
  ]
}

function readCheckout(scope, identity, env) {
  const record = scope?.checkoutValidation

  if (!record && !env.CI_CHECKOUT_VALIDATION) {
    return
  }

  const expected = checkoutCommands(scope)

  if (
    !expected ||
    !record ||
    env.CI_CHECKOUT_VALIDATION !== digestSelection(record) ||
    env.CI_CHECKOUT_OUTCOME !== 'success' ||
    env.CI_SCOPE_RESULT !== 'success' ||
    env.CI_DEPENDENCY_JOB_RESULT !== 'skipped' ||
    env.CI_SOURCE_CHECKS_RESULT !== 'skipped' ||
    env.CI_TOOL_DIGEST ||
    env.CI_SECURITY_AUDIT_RESULT ||
    env.CI_CREATE_APP_READINESS_RESULT ||
    env.CI_FRAMEWORK_DECLARATION_RESULT ||
    env.CI_TURBO_VALIDATION_RESULT ||
    env.CI_DEPENDENCY_VALIDATION_RESULT ||
    env.CI_GUARD_DEPENDENCYVALIDATION ||
    env.CI_GUARD_TURBOVALIDATION ||
    !isSameRunEvidence(record.identity, identity) ||
    !same(record.identity, scope.identity) ||
    !same(record.tools, scope.checkHistory.tools) ||
    record.digest !== scope.relationshipMapDigest ||
    record.history !== digestSelection(scope.checkHistory) ||
    !same(record.commands, expected) ||
    !Array.isArray(record.reports) ||
    record.reports.length !==
      sourceChecks(scope.relationshipMap.executionPlan).length ||
    !same(
      Object.keys(record.guards ?? {}).sort(),
      Object.entries(dependencyChecks)
        .filter(([id]) => expected.includes(id))
        .map(([, name]) => 'CI_GUARD_' + name.toUpperCase())
        .sort()
    )
  ) {
    throw new Error('Incomplete or unexpected shared checkout results')
  }

  return record
}

if (require.main === module) {
  const lines = [
    'inputs=' + (process.env.CI_INSTALL_INPUTS ?? ''),
    'environment=' + (runtime() ?? ''),
    'attempt=' + process.env.GITHUB_RUN_ATTEMPT
  ]

  process.stdout.write(lines.join('\n') + '\n')
}

module.exports = {
  installationKey,
  issuedTools,
  admittedTools,
  selectInstallation,
  plannedInstallation,
  restoreTools,
  checkoutCommands,
  readCheckout
}
