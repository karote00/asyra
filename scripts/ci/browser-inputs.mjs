import path from 'node:path'
import { lockedPackages, protocol } from './planning/locks.mjs'
import { readImports } from './operations/module-imports.mjs'
import testCadence from './test-cadence.json' with { type: 'json' }
import ts from 'typescript'
const { browserCadence, browserChecks } = testCadence
export const browserConsumers = new Set(browserChecks.consumerWorkspaces)
export const browserTests = new Set(Object.keys(browserCadence.discovery))
export const { discoveryEntry, discoveryRunners } = browserCadence

export function discoveryRunner(file) {
  const matches = Object.values(discoveryRunners).filter((r) =>
    file.endsWith(r.suffix)
  )

  if (matches.length !== 1) {
    throw new Error('Missing or ambiguous browser runner - ' + file)
  }

  return matches[0]
}

export function relativeImports(file) {
  return readImports(ts, file, false)
    .specifiers.filter(([name, typeOnly]) => !typeOnly && name.startsWith('.'))
    .map(([name]) => name.split(/[?#]/)[0])
}

const patterns = new Map()

export function matchesPattern(file, pattern) {
  if (!patterns.has(pattern)) {
    const parts = pattern
      .split(/(\*\*|\*)/)
      .map(
        (token) => ({ '**': '.*', '*': '[^/]*' })[token] ?? RegExp.escape(token)
      )

    patterns.set(pattern, new RegExp('^' + parts.join('') + '$'))
  }

  return { matched: patterns.get(pattern).test(file) }
}

export function browserExternal(file, dir) {
  return (browserCadence.externalInputs[dir] ?? []).some(
    (pattern) => matchesPattern(file, pattern).matched
  )
}

export function browserLocal(file) {
  return (
    path.basename(file) === '.gitignore' ||
    /^(?:apps|experiments|packages|sdk)\/[^/]+\/(?:vitest|jest)(?:\.[\w-]+)*\.config\.[cm]?[jt]s$/.test(
      file
    ) ||
    /(?:^|\/)__tests__\/.*\.test\.[cm]?[jt]sx?$/.test(file) ||
    browserCadence.localInputs.some(
      (pattern) => matchesPattern(file, pattern).matched
    )
  )
}

export function browserLock(text, root) {
  const { project } = lockedPackages(text, root.resolutions ?? {})
  const tools = {}
  const all = { ...root.dependencies, ...root.devDependencies }

  for (const name of [
    'typescript',
    'turbo',
    '@playwright/test',
    'playwright'
  ]) {
    if (all[name]) {
      tools[name] = protocol(all[name])
    }
  }

  return ({ name, directory }) =>
    project({ ...tools, [name]: 'workspace:' + directory }, (peer) =>
      all[peer] ? protocol(all[peer]) : undefined
    )
}
