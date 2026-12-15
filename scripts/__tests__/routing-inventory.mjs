import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { repositoryFiles } from '../ci/cadence-inventory.mjs'
import {
  relationshipPolicy,
  readCreateAppManifests,
  readDocumentationDirectories,
  classifyChanges,
  workflowScheduling
} from '../ci-scope.mjs'
import { validPullRequestPlan } from '../ci/pull-request-policy.cjs'
import { validateExecutionPlan } from '../run-ci-checks.mjs'
import { validationDeclarations } from '../ci/validation-inventory.mjs'

// Start from repository paths and manifest keys. Never use the classifier to
// construct its own expected test files, package commands or workflow list.
function verifyCoverage(files, inventory) {
  const commands = new Set(inventory.commands.map((row) => row.id))
  const packages = new Set(inventory.packages.map((row) => row.directory))
  const sources = new Map(inventory.sources.map((row) => [row.file, row]))
  const workflows = new Set(
    inventory.workflows.filter((w) => w.jobs.length).map((w) => w.file)
  )

  for (const file of files) {
    if (path.basename(file) === 'package.json') {
      const directory = path.dirname(file)

      assert.ok(packages.has(directory), file)
      const { scripts } = JSON.parse(fs.readFileSync(file, 'utf8'))

      for (const key of Object.keys(scripts ?? {})) {
        const task = directory + '#' + key

        assert.ok(commands.has(task), task)
      }
    }

    if (/^\.github\/workflows\/[^/]+\.ya?ml$/.test(file)) {
      assert.ok(workflows.has(file), file)
    }

    if (
      /\.(test|spec)\.[cm]?[tj]sx?$/.test(file) ||
      /^(assets|fixtures)\/.*\/test[-_].+\.py$/.test(file)
    ) {
      const row = sources.get(file)

      assert.ok(
        row?.roles.includes('test') &&
          row.owner &&
          row.cadence &&
          row.pullRequest,
        file
      )
    }

    if (
      /(?:^|\/)(?:scripts|tools|bin)\/.*\.(?:[cm]?[jt]sx?|py|sh|ya?ml)$/.test(
        file
      )
    ) {
      assert.ok(sources.get(file)?.roles.includes('tool'), file)
    }

    if (
      /(?:^|\/)(?:tsconfig[^/]*\.json|[^/]+\.config\.[cm]?[tj]s)$/.test(file)
    ) {
      assert.ok(sources.get(file)?.roles.includes('configuration'), file)
    }
  }

  for (const row of sources.values()) {
    if (row.analysis) {
      assert.equal(row.analysis.parseErrors, 0, row.file)
    }
  }

  return sources
}

// A selected sibling, an unrelated shared check or a successful build cannot
// account for a directly edited test.
export function coversEdit(row, plan) {
  const { file, via } = row
  const checks = plan.executionPlan.checks

  if (checks.repositoryScripts.tests?.includes(via ?? file)) {
    return true
  }

  if (via) {
    return false
  }

  if (
    checks.naming.mode === 'full' &&
    [
      'scripts/__tests__/brand-neutral-code.test.mjs',
      'scripts/__tests__/display-name-separators.test.mjs'
    ].includes(file)
  ) {
    return true
  }

  for (const w of plan.workspaceMatrix) {
    if (!file.startsWith(w.directory + '/')) {
      continue
    }

    const relative = file.slice(w.directory.length + 1)
    const selection = w.testSelection

    if (w.profileSelection?.files.includes(relative)) {
      return true
    }

    if (
      selection.inputs.includes(relative) ||
      selection.inputs.includes(file) ||
      selection.additional?.includes(relative)
    ) {
      return true
    }

    if (selection.runner?.files?.includes(relative)) {
      return true
    }

    if (selection.mode === 'full' && row.owner === 'Workspace test:ci') {
      return true
    }

    if (selection.runner?.command === 'suites') {
      const { scripts } = JSON.parse(
        fs.readFileSync(w.directory + '/package.json', 'utf8')
      )

      if (
        selection.inputs.some((task) =>
          scripts[task].split(/\s+/).includes(relative)
        )
      ) {
        return true
      }
    }
  }

  return false
}

export function replayRouting(t, workspaces) {
  const files = repositoryFiles()
  const inventory = validationDeclarations(files)
  const sources = verifyCoverage(files, inventory)
  const excluded = new Set(
    [...sources.values()]
      .filter((row) => row.pullRequest === 'none')
      .map((row) => row.file)
  )

  const inputs = new Set([
    ...relationshipPolicy.repositoryScriptGroups.productProfiles.patterns,
    'docs/ai/workflows/local-affected-validation.md',
    '.gitignore',
    '.yarnrc.yml',
    'yarn.lock',
    ...sources.keys(),
    ...inventory.workflows.map((w) => w.file),
    ...inventory.packages.map((w) => path.join(w.directory, 'package.json'))
  ])
  const templates = readCreateAppManifests(process.cwd())
  const docs = readDocumentationDirectories(process.cwd())
  const mismatches = []

  for (const file of inputs) {
    const row = sources.get(file)
    const plan = classifyChanges(
      [file],
      workspaces,
      workspaces,
      templates,
      templates,
      docs,
      docs
    )
    const { executionPlan } = plan

    assert.deepEqual(plan.unknownPaths, [], file)
    assert.ok(validPullRequestPlan(executionPlan), file)
    validateExecutionPlan(executionPlan)
    const jobs = workflowScheduling(plan)

    assert.equal(
      jobs.sharedInstall !== 'none',
      plan.relationshipMap.sharedValidationRequired,
      file
    )
    const shared = executionPlan.checks.repositoryScripts.tests ?? []

    assert.ok(!shared.some((test) => excluded.has(test)), file)
    if (
      row?.roles.includes('test') &&
      coversEdit(row, plan) !== (row.pullRequest !== 'none')
    ) {
      mismatches.push(file)
    }
  }

  assert.deepEqual(mismatches, [])
  t.diagnostic(
    [
      inputs.size + ' isolated inputs',
      inventory.packages.length + ' manifests',
      inventory.commands.length + ' commands',
      inventory.workflows.length + ' workflows'
    ].join(', ')
  )
}
