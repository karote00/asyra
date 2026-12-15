import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { browserSource } from './source-test-policy.cjs'
import { reporterOptions } from './node-test-reporter.mjs'
import { testCadence } from '../ci-cadence.mjs'

// A pure partition of browser roots still needs the owner's real build.
// Unknown snapshots, compiler changes and lost ordinary roots retain all checks.
export function isolatedProjectInputs(
  paths,
  root,
  { baseRevision, inputChanges }
) {
  return new Set(
    paths.filter((file) => {
      if (!/^apps\/[^/]+\/tsconfig\.json$/.test(file)) {
        return false
      }

      let pair = inputChanges?.projects?.[file]

      if (!pair && /^[a-f0-9]{40}$/.test(baseRevision ?? '')) {
        try {
          pair = {
            base: JSON.parse(
              execFileSync('git', ['show', baseRevision + ':' + file], {
                cwd: root,
                encoding: 'utf8',
                stdio: ['ignore', 'pipe', 'pipe']
              })
            ),
            head: JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))
          }
        } catch {
          return false
        }
      }

      if (!pair?.base || !pair.head) {
        return false
      }

      const { include, exclude = [], ...before } = pair.base
      const { include: next, exclude: exclusions = [], ...after } = pair.head

      if (
        ![include, next, exclude, exclusions].every(
          (list) =>
            Array.isArray(list) && list.every((v) => typeof v === 'string')
        ) ||
        !next.length ||
        !isDeepStrictEqual(before, after)
      ) {
        return false
      }

      const removed = include.filter((f) => !next.includes(f))
      const added = exclusions.filter((f) => !exclude.includes(f))

      const browserRoot = (value) =>
        [
          'e2e',
          'e2e/**/*.ts',
          '__tests__/e2e',
          '**/*.browser.spec.ts',
          '**/*.browser-test.ts'
        ].includes(value) ||
        (/^[\w.-]+(?:\/[\w.-]+)*$/.test(value) &&
          !value.includes('..') &&
          browserSource(path.join(path.dirname(file), value)))

      return (
        (removed.length > 0 || added.length > 0) &&
        isDeepStrictEqual(
          next,
          include.filter((v) => !removed.includes(v))
        ) &&
        isDeepStrictEqual(
          exclude,
          exclusions.filter((v) => !added.includes(v))
        ) &&
        [...removed, ...added].every(browserRoot)
      )
    })
  )
}

// Let ESLint expand top-level globs after loading its ignore configuration.
export const lintSelectors = (command) =>
  command?.replace(/ '(\*\.m?ts|\*\.mjs)'(?= |$)/g, ' $1')

// Compare the actual runner and selectors across the two snapshots. Only a
// stronger reporter or the removal of a redundant file probe is metadata.
function sameTestInvocation(before, after, task) {
  const command = before?.[task]
  const next = after[task]

  const previous = { ...before }
  const reporter = reporterOptions('../..').join(' ')

  if (
    command.startsWith('node --test ') &&
    !command.includes('--test-reporter')
  ) {
    previous[task] = command.replace(
      'node --test ',
      'node --test ' + reporter + ' '
    )
  } else if (next.includes('vitest run')) {
    for (const [name, probe] of Object.entries(before)) {
      if (
        !/^[\w:-]+$/u.test(name) ||
        Object.hasOwn(after, name) ||
        !/^find \. -type f [()\\\w\s"*.-]+ \| grep -q \.$/u.test(probe)
      ) {
        continue
      }

      const invocation = 'yarn ' + name + ' && '

      if (
        !command.includes(invocation) ||
        !probe.includes('-name ') ||
        !probe.includes('.test.') ||
        Object.values(after).some((s) => s.includes(name))
      ) {
        continue
      }

      previous[task] = command.replace(invocation, '')
      Reflect.deleteProperty(previous, name)
    }
  }

  return isDeepStrictEqual(previous, after)
}

// A new development declaration for an existing dependency still needs
// matching lock evidence before consumer propagation can stop.
function declarationAdditions(before, after) {
  const additions = Object.entries(after.devDependencies ?? {}).filter(
    ([key]) => !Object.hasOwn(before.devDependencies ?? {}, key)
  )

  if (
    !additions.length ||
    !additions.every(
      ([key, range]) =>
        /^@types\/[\w.-]+$/.test(key) &&
        Object.hasOwn(before.dependencies ?? {}, key.slice('@types/'.length)) &&
        /^[~^]?\d+(?:\.\d+){0,2}$/.test(range)
    )
  ) {
    return
  }

  const devDependencies = {
    ...before.devDependencies,
    ...Object.fromEntries(additions)
  }

  if (isDeepStrictEqual(devDependencies, after.devDependencies)) {
    return additions
  }
}

// Changed test commands run on their owner. Build and dependency edits keep
// product propagation and the graph checks.
export function workspaceCommandInputs(paths, base, head) {
  const inputs = new Map()
  const declarations = new Map()
  const changedTestTasks = new Set()

  for (const { name, directory, manifest, testTask } of head.values()) {
    const file = directory + '/package.json'
    const previous = base.get(name)?.manifest

    if (!paths.includes(file) || !previous || !manifest?.scripts) {
      continue
    }

    const current = manifest.scripts
    const additions =
      directory.startsWith('packages/') &&
      declarationAdditions(previous, manifest)
    const fields = { ...previous, scripts: current }

    if (additions) {
      fields.devDependencies = manifest.devDependencies
    }

    if (
      !previous.scripts ||
      ['exports', 'imports', 'typesVersions'].some(
        (key) => JSON.stringify(previous[key]) !== JSON.stringify(manifest[key])
      ) ||
      !isDeepStrictEqual(fields, manifest)
    ) {
      continue
    }

    const normalized = { ...previous.scripts }
    const groups = new Set()

    // Retain graph, audit and owner checks for dependency changes even
    // when a test command changed in the same manifest.
    const register = () => {
      if (additions) {
        declarations.set(file, { name, directory, additions, groups })
      } else {
        inputs.set(file, groups)
      }
    }

    for (const key of Object.keys(normalized)) {
      if (
        (key.startsWith('verify:') || key === 'test:contracts') &&
        !Object.hasOwn(current, key) &&
        !Object.values(current).some((value) => value.includes(key))
      ) {
        Reflect.deleteProperty(normalized, key)
        groups.add('ownerVerification')
      }
    }

    // Removing browser-only lint arguments preserves every source target.
    // Never suppress a new executable, shell operator or lost source selector.
    const lint = lintSelectors(normalized.lint)

    if (
      lint &&
      current.lint &&
      current.lint !== normalized.lint &&
      /^(?:node \.\.\/\.\.\/node_modules\/eslint\/bin\/eslint\.js|eslint)(?: [\w*./-]+)+$/.test(
        lint
      )
    ) {
      const selectors = lint.split(' ').filter((arg) => !browserSource(arg))

      if (
        selectors.includes('src') &&
        selectors.join(' ') === lintSelectors(current.lint)
      ) {
        normalized.lint = current.lint
        groups.add('routingAcceptance')
      }
    }

    const { test, ...other } = current

    if (
      normalized.test &&
      normalized.test !== test &&
      /^vitest(?: run)?$/u.test(test) &&
      !Object.values(other).some((command) =>
        /\b(?:yarn|npm|pnpm)\s+(?:run\s+)?test(?:\s|$)/u.test(command)
      )
    ) {
      normalized.test = test
      groups.add('workspaceAutomation')
    }

    const browser = current['test:e2e:ci']

    if (
      browser &&
      browser !== normalized['test:e2e:ci'] &&
      testCadence.browser[directory]?.runner === 'workspace'
    ) {
      normalized['test:e2e:ci'] = browser
      groups.add('cadenceInventory')
    }

    const task = testTask ?? 'test:ci'
    const ci = current[task]
    let changed = false

    for (const [key, prior] of Object.entries(normalized)) {
      if (
        !key.startsWith('test:') ||
        key === task ||
        Object.entries(current).some(
          ([name, command]) => name !== key && command.includes(key)
        )
      ) {
        continue
      }

      // Renaming a registered consumer keeps its execution local. A changed
      // command or an additional field still needs independent classification.
      if (
        task === 'test:e2e:consumer' &&
        ci &&
        !normalized[task] &&
        !Object.hasOwn(current, key) &&
        prior === ci
      ) {
        Reflect.deleteProperty(normalized, key)
        normalized[task] = ci
        changed = true
        groups.add('workspaceAutomation')
        continue
      }

      if (
        current[key] &&
        current[key] !== prior &&
        prior.startsWith('node --test ')
      ) {
        const ordinary = prior
          .split(' ')
          .filter(
            (file) =>
              !testCadence.browserChecks.localTests.includes(
                directory + '/' + file
              )
          )
          .join(' ')

        if (ordinary === current[key] && ordinary.startsWith('node --test ')) {
          normalized[key] = ordinary
          groups.add('workspaceAutomation')
        }
      }
    }

    const suite = testCadence.workspaces.suites[directory]
    const contracts = testCadence.repository.commandGroups[directory] ?? {}
    const supervisor = contracts['test:supervisor']
    const leaves = new Set([
      ...(suite?.tasks ?? []),
      ...(supervisor ? ['test:affected'] : []),
      ...(supervisor || suite || testCadence.workspaces.direct[directory]
        ? ['test:local']
        : []),
      ...Object.keys(contracts)
    ])
    const ordinary = new Set([...leaves, task, 'test'])

    for (const key of leaves) {
      if (
        !current[key] ||
        current[key] === normalized[key] ||
        [current, previous.scripts].some((scripts) =>
          Object.entries(scripts).some(
            ([name, value]) => !ordinary.has(name) && value.includes(key)
          )
        )
      ) {
        continue
      }

      normalized[key] = current[key]
      groups.add('workspaceAutomation')
      const contract = contracts[key]

      if (contract) {
        groups.add(contract)
      } else {
        changed = true
      }
    }

    if (ci && normalized[task] && ci !== normalized[task]) {
      groups.add('workspaceAutomation')
      if (!changed && sameTestInvocation(normalized, current, task)) {
        register()
        continue
      }

      normalized[task] = ci
      changed = true
    }

    // Consume the manifest only when every changed field has a proven owner.
    if ((groups.size || additions) && isDeepStrictEqual(normalized, current)) {
      register()
      if (changed && !additions) {
        changedTestTasks.add(file)
      }
    }
  }

  return { commandInputs: inputs, changedTestTasks, declarations }
}
