import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

import { frameworkPackageInventory } from './framework-package-inventory.mjs'
export const FRAMEWORK_RELEASE_PREREQUISITES = Object.freeze([
  Object.freeze({
    gate: 1,
    planPath:
      'docs/ai/framework/plans/completed/props-manager-app-level-migration-plan.md',
    completedPattern:
      /Status: completed on July 19, 2026; Framework Release Gate 1 closeout/,
    decisionPattern:
      /## 2026-07-19 - Confirm app-level migration Gate 1 closeout/
  }),
  Object.freeze({
    gate: 2,
    planPath:
      'docs/ai/framework/plans/completed/network-collaboration-transport-plan.md',
    completedPattern: /Completed and approved for closeout on 2026-07-23/,
    decisionPattern:
      /## 2026-07-23 - Close network collaboration transport Release Gate 2/
  }),
  Object.freeze({
    gate: 3,
    planPath:
      'docs/ai/framework/plans/completed/group-component-and-hierarchy-behaviors-plan.md',
    completedPattern:
      /Framework Release Gate 3 completed and approved for closeout on 2026-07-24/,
    decisionPattern:
      /## 2026-07-24 - Close Group component and hierarchy Release Gate 3/
  }),
  Object.freeze({
    gate: 4,
    planPath: 'docs/ai/framework/plans/completed/ai-agent-runtime-plan.md',
    completedPattern: /Framework Release Gate 4 was completed on 2026-07-25/,
    decisionPattern:
      /## 2026-07-25 - Close optional AI Agent Runtime Release Gate 4/
  })
])

export const FRAMEWORK_RELEASE_UNSUPPORTED_CAPABILITIES = Object.freeze([
  'auto-layout',
  'unit-aware-aggregation',
  'production-3d',
  'production-hybrid'
])

const freeze = (value) => {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) {
    return value
  }

  Object.freeze(value)
  Object.values(value).forEach(freeze)

  return value
}

const readGitBaseline = (repositoryRoot) => {
  const runGit = (args) =>
    execFileSync('git', args, {
      cwd: repositoryRoot,
      encoding: 'utf8'
    }).trim()

  return {
    commit: runGit(['rev-parse', 'HEAD']),
    dirty: runGit(['status', '--porcelain']).length > 0
  }
}

const readFrameworkDecisionHistory = (repositoryRoot) => {
  const relativeRoot = 'docs/ai/framework/decisions/releases'
  const releasesRoot = path.join(repositoryRoot, relativeRoot)
  const archives = fs
    .readdirSync(releasesRoot, { withFileTypes: true })
    .filter(
      (entry) => entry.isFile() && /^v\d+\.\d+\.\d+\.md$/.test(entry.name)
    )
    .map((entry) => entry.name)
    .sort()

  return ['unreleased.md', ...archives].map((name) => ({
    path: `${relativeRoot}/${name}`,
    text: fs.readFileSync(path.join(releasesRoot, name), 'utf8')
  }))
}

const verifyPrerequisites = (repositoryRoot) => {
  const decisionHistory = readFrameworkDecisionHistory(repositoryRoot)

  return FRAMEWORK_RELEASE_PREREQUISITES.map((prerequisite) => {
    if (!fs.existsSync(path.join(repositoryRoot, prerequisite.planPath))) {
      throw new Error(
        `Framework Release Gate ${prerequisite.gate} is missing ${prerequisite.planPath}`
      )
    }

    const plan = fs.readFileSync(
      path.join(repositoryRoot, prerequisite.planPath),
      'utf8'
    )

    if (!prerequisite.completedPattern.test(plan)) {
      throw new Error(
        `Framework Release Gate ${prerequisite.gate} lacks completed-plan evidence`
      )
    }

    const decisionPaths = decisionHistory
      .filter((record) => prerequisite.decisionPattern.test(record.text))
      .map((record) => record.path)

    if (decisionPaths.length === 0) {
      throw new Error(
        `Framework Release Gate ${prerequisite.gate} lacks decision history`
      )
    }

    return {
      gate: prerequisite.gate,
      planPath: prerequisite.planPath,
      decisionPaths
    }
  })
}

export const readFrameworkReleaseSource = ({ repositoryRoot }) => {
  const resolvedRoot = path.resolve(repositoryRoot)
  const packages = frameworkPackageInventory({ repositoryRoot: resolvedRoot })
  const baseline = readGitBaseline(resolvedRoot)

  baseline.packageCount = packages.length

  return freeze({
    baseline,
    packages,
    prerequisites: verifyPrerequisites(resolvedRoot),
    unsupportedCapabilities: [...FRAMEWORK_RELEASE_UNSUPPORTED_CAPABILITIES]
  })
}
