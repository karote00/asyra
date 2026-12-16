import { execFileSync } from 'node:child_process'
import { readFileSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  assertPlanSection,
  validateContext,
  requireValue,
  inheritContext,
  handoff
} from './task-contract.mjs'

export function preflight(contextInput, root = process.cwd()) {
  const context = validateContext(contextInput)

  const git = (...args) =>
    execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    }).trim()

  const branch = git('branch', '--show-current')

  requireValue(
    branch && !['main', 'master'].includes(branch),
    'A feature branch is required'
  )
  for (const sha of [context.base.sha, ...context.prerequisites]) {
    try {
      git('merge-base', '--is-ancestor', sha, 'HEAD')
      git('merge-base', '--is-ancestor', sha, context.base.sha)
    } catch {
      throw new Error(
        `Required base/prerequisite is not integrated in the selected base and HEAD: ${sha}`
      )
    }
  }

  if (context.plan) {
    let basePlan

    try {
      basePlan = git('show', `${context.base.sha}:${context.plan.path}`)
    } catch {
      throw new Error(
        'Plan must already exist in the selected base; do not import an unmerged plan'
      )
    }

    assertPlanSection(basePlan, context)
    const realRoot = realpathSync(root)
    const planFile = realpathSync(path.join(root, context.plan.path))

    requireValue(
      planFile.startsWith(`${realRoot}${path.sep}`),
      'Plan symlinks cannot escape the checkout'
    )
    assertPlanSection(readFileSync(planFile, 'utf8'), context)
  }

  return context
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const [command, contextFile, selectionFile] = process.argv.slice(2)
    const input = JSON.parse(readFileSync(contextFile, 'utf8'))

    if (command === 'check') {
      preflight(input)
      process.stdout.write(
        'Task context preflight passed. Read the selected contract before editing.\n'
      )
    } else if (command === 'handoff') {
      process.stdout.write(handoff(preflight(input)))
    } else if (command === 'child') {
      const child = inheritContext(
        input,
        JSON.parse(readFileSync(selectionFile, 'utf8'))
      )

      process.stdout.write(handoff(preflight(child)))
    } else {
      throw new Error(
        'Usage: node scripts/task-context.mjs check|handoff <context.json> OR child <parent.json> <selection.json>'
      )
    }
  } catch (error) {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  }
}
